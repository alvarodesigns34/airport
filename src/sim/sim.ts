import { Rng } from '../core/rng';
import { AIRCRAFT, FAMILY_INDEX } from './data/aircraft';
import { AIRLINES } from './data/airlines';
import { SCENARIOS, type ScenarioId } from './data/scenarios';
import { applyBuild, validateBuilding, validateStand, validateTaxiway, type BuildCmd, type UndoEntry, type Validation } from './build';
import { Reservations, type Ctx, type SimEvent } from './ctx';
import { buildGraph } from './ground/graph';
import { runwayLength } from './layout';
import { migrate } from './migrations';
import { A_STRIDE, P_STRIDE, V_STRIDE, type Command } from './protocol';
import { activeDir } from './runway';
import { Agents } from './systems/agents';
import { checkAchievements } from './systems/achievements';
import { assignStand, clearLanding, clearTakeoff, clearTaxi, opsCheck, landingOccupancy, runDelegation, runwayFreeIn, standAvailable, type Result } from './systems/atc';
import { closeDay, dailyUpkeep, repayLoan, takeLoan } from './systems/economy';
import { checkDiversions, chooseEvent, dailyEvents, divertFlight, tickEvents } from './systems/events';
import { FINAL_DIST, LOCK_DIST, distToThreshold, goAround, setState, spawnOnFinal, updateFlightKinematics } from './systems/flights';
import { phaseReady, refreshObjectives, rollDailyObjective, updateEndConnector } from './systems/objectives';
import { ensureFleet, updateTerminal, updateTurnaround, updateVehicles } from './systems/ramp';
import { acceptContract, declineContract, generateOffers, groundBlock, newFlight, scheduleDay, slotSeparation } from './systems/schedule';
import { planWeather, stormClosures, updateWeather, baseTemp } from './systems/weather';
import { GAME_MIN_PER_TICK, visToGameMin, type Flight, type StaffRole, type World } from './types';
import type { UiState } from './uistate';
import { createWorld, dayOf, isNight, minuteOfDay, sunTimes } from './world';

const STATE_CODE: Record<string, number> = { holdingStack: 0, approach: 1, goaround: 2, landing: 3, rollout: 4, vacated: 5, taxiIn: 6, turnaround: 7, ready: 8, pushback: 9, taxiOut: 10, holding: 11, lineup: 12, takeoff: 13, climb: 14 };
const VEH_CODE: Record<string, number> = { fuel: 0, tug: 1, stairs: 2, baggage: 3, catering: 4, bus: 5, fire: 6, snow: 7, followme: 8, deice: 9, car: 10 };
const STAFF_NAMES = ['Lucía Ferrer', 'Marco Ibarra', 'Inés Valcárcel', 'Tomás Rivera', 'Nora Sandvik', 'Hugo Benet', 'Alba Quiroga', 'Elias Brandt', 'Carmen Llorente', 'Iker Zabala', 'Sofía Arrieta', 'Pau Vidal'];

export class Sim {
  w: World;
  rng: Rng;
  res = new Reservations();
  g = buildGraph({ runways: [], taxiways: [], stands: [], buildings: [], nextId: 1 });
  events: SimEvent[] = [];
  undo: UndoEntry[] = [];
  redo: BuildCmd[] = [];
  agents = new Agents(300);
  ctx: Ctx;
  layoutDirty = true;
  private lastNotice = 0;

  constructor(w: World) {
    this.w = w;
    this.rng = new Rng(w.rng);
    const getSim = (): Sim => this;
    const self = { get w() { return getSim().w; }, get events() { return getSim().events; }, set events(v: SimEvent[]) { getSim().events = v; }, rebuildGraph: () => getSim().rebuildGraph() };
    this.ctx = {
      get w() { return getSim().w; }, get rng() { return getSim().rng; }, get g() { return getSim().g; }, get res() { return getSim().res; }, get events() { return getSim().events; },
      notice: (key, args = {}, level = 'info', focus) => {
        const n = { id: self.w.nextNoticeId++, t: self.w.t, key, args, level, focus };
        self.w.notices.push(n); if (self.w.notices.length > 40) self.w.notices.shift();
      },
      earn: (cat, amount, x, z) => {
        if (!(amount > 0)) return;
        self.w.money += amount; self.w.ledgerToday.income[cat] = (self.w.ledgerToday.income[cat] ?? 0) + amount;
        if (x !== undefined && z !== undefined && amount >= 50) self.events.push({ k: 'money', x, z, v: Math.round(amount) });
      },
      spend: (cat, amount, purchase) => {
        if (self.w.sandbox.infiniteMoney) return true;
        if (purchase && self.w.money < amount) return false;
        self.w.money -= amount; self.w.ledgerToday.expense[cat] = (self.w.ledgerToday.expense[cat] ?? 0) + amount; return true;
      },
      rebuildGraph: () => self.rebuildGraph(),
    };
    this.rebuildGraph();
  }

  static create(scenario: ScenarioId, seed: number, mode: 'campaign' | 'sandbox' = 'campaign', perks: string[] = []): Sim {
    const w = createWorld(scenario, seed, mode);
    // Las ventajas de campaña solo existen en campaña (el modo libre empieza limpio).
    if (mode === 'campaign') w.achievements.push(...perks.map((p) => `perk_${p.split('_')[0]}`));
    if (mode === 'sandbox') { w.money *= 3; }
    const s = new Sim(w);
    s.bootstrap();
    return s;
  }

  static load(json: string): Sim {
    const w = migrate(JSON.parse(json));
    const s = new Sim(w);
    // Restaurar reservas a partir de los nodos que posee cada vuelo.
    for (const f of w.flights) for (const n of f.owned) s.res.owner.set(n, f.id);
    return s;
  }

  serialize(): string { this.w.rng = this.rng.s; return JSON.stringify(this.w); }

  private bootstrap(): void {
    const w = this.w; const c = this.ctx;
    // Contratos iniciales: aeroclub (avionetas) y Ventolera (turbohélice).
    w.contracts.push({ id: 1, airline: 'aeroclub', fam: 'piston', perDay: 3, feeMult: 0.9, days: -1, minStand: 1, accepted: true, offerExpires: 0, delivered: 0, dayFlights: 0, dayOnTime: 0, reason: 'r.local' });
    w.contracts.push({ id: 2, airline: 'ventolera', fam: 'turboprop', perDay: 3, feeMult: 1, days: -1, minStand: 2, accepted: true, offerExpires: 0, delivered: 0, dayFlights: 0, dayOnTime: 0, reason: 'r.growth' });
    w.flags.nextContract = 2;
    for (const a of w.airlines) if (a.id === 'aeroclub' || a.id === 'ventolera') a.active = true;
    w.weather.temp = baseTemp(w.scenario, w.t);
    planWeather(c);
    // Primer día: un vuelo de tutorial casi inmediato + el resto del horario.
    const day = dayOf(w.t);
    this.newTutorialArrival();
    scheduleDay(c, day, minuteOfDay(w.t) + 50);
    generateOffers(c, true);
    rollDailyObjective(c);
    refreshObjectives(c);
  }

  private newTutorialArrival(): Flight {
    const w = this.w; const type = AIRCRAFT.turboprop;
    const lead = visToGameMin(FINAL_DIST / type.approachSpeed) + 1;
    const sta = w.t + lead + 2;
    return newFlight(this.ctx, 'ventolera', 'turboprop', sta, sta + groundBlock(this.ctx, 'turboprop'), 2);
  }

  rebuildGraph(): void {
    this.g = buildGraph(this.w.layout);
    // Las reservas son por id de nodo: tras reconstruir, se re-mapean por posición.
    const byPos = new Map<string, number>();
    for (const n of this.g.nodes) byPos.set(`${n.x},${n.z}`, n.id);
    if (this.prevNodes) {
    this.res.owner = new Map();
    for (const f of this.w.flights) {
      f.owned = f.owned.map((nid) => { const pos = this.prevNodes?.[nid]; return pos ? byPos.get(`${pos[0]},${pos[1]}`) ?? -1 : -1; }).filter((n) => n >= 0);
      for (const n of f.owned) this.res.owner.set(n, f.id);
      if (f.exitNode >= 0) { const pos = this.prevNodes?.[f.exitNode]; f.exitNode = pos ? byPos.get(`${pos[0]},${pos[1]}`) ?? f.exitNode : f.exitNode; }
      if (f.holdNode >= 0) { const pos = this.prevNodes?.[f.holdNode]; f.holdNode = pos ? byPos.get(`${pos[0]},${pos[1]}`) ?? f.holdNode : f.holdNode; }
      for (const p of [f.path, f.next]) if (p) p.nodes = p.nodes.map((nid) => { if (nid < 0) return nid; const pos = this.prevNodes?.[nid]; return pos ? byPos.get(`${pos[0]},${pos[1]}`) ?? -1 : -1; });
    }
    }
    this.prevNodes = this.g.nodes.map((n) => [n.x, n.z]);
    this.layoutDirty = true;
    updateEndConnector(this.ctx);
  }
  private prevNodes: Array<[number, number]> | null = null;

  /** Un paso fijo de simulación (0,1 min de juego). */
  tick(): void {
    const w = this.w; const c = this.ctx;
    w.t += GAME_MIN_PER_TICK; w.tick++;
    w.t = Math.round(w.t * 100) / 100;
    if (dayOf(w.t) > w.stats.day) this.newDay();
    w.flags.night = isNight(w) ? 1 : 0;
    updateWeather(c); stormClosures(c);
    if (w.tick % 300 === 0) planWeather(c);
    // Llegadas: de la pila a final.
    for (const f of w.flights) {
      if (f.state === 'scheduled') {
        const lead = visToGameMin(FINAL_DIST / AIRCRAFT[f.fam].approachSpeed) + 1;
        if (w.t >= f.sta - lead) setState(c, f, 'holdingStack');
      }
    }
    this.releaseFromStack();
    if (w.tick % 5 === 0) runDelegation(c);
    // Medición de ocupación de pista (para la capacidad de slots).
    for (const r of w.layout.runways) {
      const lock = w.runwayLock[r.id] ?? 0; const key = `lk_${r.id}`, since = `lks_${r.id}`;
      if ((w.flags[key] ?? 0) !== lock) {
        if (w.flags[key]) { const d = w.t - (w.flags[since] ?? w.t); const k = `occ_${r.id}`; w.flags[k] = w.flags[k] === undefined ? d : w.flags[k]! * 0.9 + d * 0.1; }
        w.flags[key] = lock; w.flags[since] = w.t;
      }
    }
    for (const f of w.flights) {
      if (f.state === 'turnaround') updateTurnaround(c, f);
      else if (f.state !== 'scheduled' && f.state !== 'holdingStack' && f.state !== 'done' && f.state !== 'diverted' && f.state !== 'cancelled') updateFlightKinematics(c, f);
    }
    updateTerminal(c);
    updateVehicles(c);
    if (w.tick % 50 === 0) ensureFleet(c);
    tickEvents(c);
    if (w.tick % 10 === 0) { checkDiversions(c); refreshObjectives(c); }
    if (w.tick % 40 === 0) checkAchievements(c);
    this.agents.update(c);
    // Limpieza de vuelos terminados
    if (w.tick % 20 === 0) w.flights = w.flights.filter((f) => !(f.state === 'done' || ((f.state === 'diverted' || f.state === 'cancelled') && w.t - f.st > 30)));
    if (w.sandbox.infiniteMoney) w.money = Math.max(w.money, 1e9);
  }

  private releaseFromStack(): void {
    const w = this.w;
    const stack = w.flights.filter((f) => f.state === 'holdingStack').sort((a, b) => (a.emergency ? -1 : 0) - (b.emergency ? -1 : 0) || a.sta - b.sta);
    const noOps = !opsCheck(this.ctx, true).ok;
    // Hueco de salida: si un despegue lleva rato esperando, se retiene la siguiente llegada.
    const waitingDep = w.flights.some((o) => o.state === 'holding' && w.t - o.st > 6);
    for (const f of stack) {
      if (waitingDep && !f.emergency) break;
      if (noOps && !f.cleared.land) { if (w.t - f.st > 40) divertFlight(this.ctx, f, opsCheck(this.ctx, true).reason ?? 'ops'); continue; }
      const busy = w.flights.some((o) => (o.state === 'approach' && o.s < 2400) || (o.state === 'goaround' && o.path && o.path.length - o.s < 1400));
      if (busy) break;
      // La aproximación anterior debe haber liberado la pista cuando esta llegue a 1.000 m.
      const travel = (FINAL_DIST - LOCK_DIST) / AIRCRAFT[f.fam].approachSpeed;
      const rwy = w.layout.runways[0]!.id;
      let busyUntil = runwayFreeIn(this.ctx, rwy);
      for (const o of w.flights) if (o.state === 'approach' || o.state === 'landing') busyUntil = Math.max(busyUntil, distToThreshold(o) / AIRCRAFT[o.fam].approachSpeed + landingOccupancy(this.ctx, o));
      if (busyUntil > travel + 4) break;
      // No se libera de la espera si no habrá puesto (evita motores y al aire en cadena).
      if (!f.emergency && !standAvailable(this.ctx, f)) continue;
      spawnOnFinal(this.ctx, f);
      break;
    }
  }

  private newDay(): void {
    const c = this.ctx; const w = this.w;
    const report = closeDay(c);
    this.events.push({ k: 'dayReport', v: report.day });
    w.notices.push({ id: w.nextNoticeId++, t: w.t, key: 'n.dayReport', args: { day: report.day, pax: report.pax, income: report.income, expense: report.expense }, level: report.income >= report.expense ? 'good' : 'warn' });
    scheduleDay(c, dayOf(w.t));
    generateOffers(c);
    dailyEvents(c);
    rollDailyObjective(c);
    for (const s of w.staff) s.morale = Math.max(0, Math.min(1, s.morale + (s.salary >= this.marketSalary(s.role, s.skill) ? 0.02 : -0.04) - (w.stats.history.at(-1)?.movements ?? 0) / 4000));
    if (w.money < -200000 && w.loans.length >= 3) c.notice('n.bankrupt', {}, 'bad');
  }

  marketSalary(role: StaffRole, skill: number): number {
    const base: Record<StaffRole, number> = { tower: 900, ground: 700, ramp: 600, commercial: 1100 };
    return Math.round(base[role] * (0.6 + skill * 0.35));
  }

  // ─── Comandos ─────────────────────────────────────────────────────────────
  command(cmd: Command): Result & { cost?: number } {
    const w = this.w; const c = this.ctx;
    const flight = (id: number) => w.flights.find((f) => f.id === id);
    switch (cmd.t) {
      case 'clearLanding': { const f = flight(cmd.id); if (!f) return { ok: false, reason: 'notFound' }; const r = clearLanding(c, f); if (r.ok) w.flags.tLand = 1; return r; }
      case 'assignStand': { const f = flight(cmd.id); if (!f) return { ok: false, reason: 'notFound' }; const r = assignStand(c, f, cmd.stand); if (r.ok) w.flags.tStand = 1; return r; }
      case 'clearTaxi': { const f = flight(cmd.id); if (!f) return { ok: false, reason: 'notFound' }; const r = clearTaxi(c, f); if (r.ok) w.flags.tTaxi = 1; return r; }
      case 'clearTakeoff': { const f = flight(cmd.id); if (!f) return { ok: false, reason: 'notFound' }; const r = clearTakeoff(c, f); if (r.ok) w.flags.tTakeoff = 1; return r; }
      case 'goAround': { const f = flight(cmd.id); if (!f || f.state !== 'approach') return { ok: false, reason: 'badState' }; goAround(c, f, 'controller'); return { ok: true }; }
      case 'divert': {
        const f = flight(cmd.id); if (!f || !['approach', 'holdingStack', 'goaround'].includes(f.state)) return { ok: false, reason: 'badState' };
        this.res.releaseAll(f.id); f.owned = []; divertFlight(c, f, 'controller');
        return { ok: true };
      }
      case 'priority': { const f = flight(cmd.id); if (!f) return { ok: false, reason: 'notFound' }; f.sta = Math.min(f.sta, w.t - 999); return { ok: true }; }
      case 'build': {
        const r = applyBuild(c, cmd.cmd);
        if (!r.ok) return { ok: false, reason: r.reason };
        this.undo.push(r.entry); if (this.undo.length > 50) this.undo.shift(); this.redo = [];
        this.events.push({ k: 'build', s: cmd.cmd.t, v: r.entry.cost });
        this.layoutDirty = true;
        return { ok: true, cost: r.entry.cost };
      }
      case 'undo': { const e = this.undo.pop(); if (!e) return { ok: false, reason: 'empty' }; e.undo(); this.redo.push(e.redo); this.layoutDirty = true; return { ok: true }; }
      case 'redo': {
        const cm = this.redo.pop(); if (!cm) return { ok: false, reason: 'empty' };
        const r = applyBuild(c, cm); if (!r.ok) return { ok: false, reason: r.reason };
        this.undo.push(r.entry); this.layoutDirty = true; return { ok: true };
      }
      case 'acceptContract': return acceptContract(c, cmd.id) ? { ok: true } : { ok: false, reason: 'notFound' };
      case 'declineContract': declineContract(c, cmd.id); return { ok: true };
      case 'cancelContract': {
        const k = w.contracts.find((x) => x.id === cmd.id && x.accepted); if (!k) return { ok: false, reason: 'notFound' };
        w.contracts = w.contracts.filter((x) => x !== k);
        w.flights = w.flights.filter((f) => !(f.contract === k.id && f.state === 'scheduled'));
        const al = w.airlines.find((a) => a.id === k.airline); if (al) al.sat = Math.max(0, al.sat - 20);
        return { ok: true };
      }
      case 'hire': {
        const minPhase: Record<StaffRole, number> = { ramp: 2, tower: 2, ground: 2, commercial: 3 };
        if (w.phase < minPhase[cmd.role]) return { ok: false, reason: 'locked' };
        const salary = this.marketSalary(cmd.role, cmd.skill);
        const fee = salary * 5;
        if (!c.spend('hiring', fee, true)) return { ok: false, reason: 'money' };
        const id = (w.flags.nextStaff = (w.flags.nextStaff ?? 0) + 1);
        w.staff.push({ id, role: cmd.role, name: STAFF_NAMES[(id * 7 + cmd.skill) % STAFF_NAMES.length]!, skill: cmd.skill, salary, morale: 0.75, hiredDay: w.stats.day });
        return { ok: true, cost: fee };
      }
      case 'fire': w.staff = w.staff.filter((s) => s.id !== cmd.id); for (const s of w.staff) s.morale = Math.max(0, s.morale - 0.05); return { ok: true };
      case 'policy': Object.assign(w.policy, cmd.policy); return { ok: true };
      case 'fees': {
        for (const [k, v] of Object.entries(cmd.fees)) if (typeof v === 'number' && v >= 0 && v <= 200) (w.fees as unknown as Record<string, number>)[k] = v;
        return { ok: true };
      }
      case 'loan': return takeLoan(c, cmd.size) ? { ok: true } : { ok: false, reason: 'maxLoans' };
      case 'repay': return repayLoan(c, cmd.id) ? { ok: true } : { ok: false, reason: 'money' };
      case 'advancePhase': {
        if (!phaseReady(w) && !(w.mode === 'sandbox')) return { ok: false, reason: 'notReady' };
        if (w.phase >= 5) return { ok: false, reason: 'max' };
        w.phase++;
        for (const a of w.airlines) { const def = AIRLINES.find((x) => x.id === a.id)!; if (def.phase <= w.phase && a.leftDay < 0 && def.kind !== 'cargo') a.active = true; }
        generateOffers(c, true); generateOffers(c, true);
        c.notice('n.phase', { phase: w.phase }, 'good');
        this.events.push({ k: 'phase', v: w.phase });
        return { ok: true };
      }
      case 'spec': {
        if (w.phase < 3) return { ok: false, reason: 'locked' };
        if (cmd.slot === 'primary') { if (w.spec.primary) return { ok: false, reason: 'already' }; w.spec.primary = cmd.spec; }
        else { if (w.phase < 5 || !w.spec.primary || w.spec.secondary || cmd.spec === w.spec.primary) return { ok: false, reason: 'locked' }; w.spec.secondary = cmd.spec; }
        applySpec(c, cmd.spec);
        return { ok: true };
      }
      case 'eventChoice': return chooseEvent(c, cmd.id, cmd.choice) ? { ok: true } : { ok: false, reason: 'badState' };
      case 'autopilot': w.flags.autopilot = cmd.on ? 1 : 0; return { ok: true };
      case 'sandbox': {
        if (w.mode !== 'sandbox') return { ok: false, reason: 'locked' };
        if (cmd.infiniteMoney !== undefined) w.sandbox.infiniteMoney = cmd.infiniteMoney;
        if (cmd.events !== undefined) w.sandbox.events = cmd.events;
        if (cmd.phase !== undefined) w.phase = Math.max(1, Math.min(5, cmd.phase));
        return { ok: true };
      }
    }
  }

  validate(cmd: BuildCmd): Validation {
    switch (cmd.t) {
      case 'taxiway': return validateTaxiway(this.ctx, cmd.pts);
      case 'stand': return validateStand(this.ctx, cmd.x, cmd.z, cmd.size);
      case 'building': return validateBuilding(this.ctx, cmd.kind, cmd.x, cmd.z, cmd.rot);
      default: return { ok: true, cost: 0 };
    }
  }

  // ─── Snapshot binario ─────────────────────────────────────────────────────
  snapshotSize(): number {
    return this.w.flights.length * A_STRIDE + this.w.vehicles.length * V_STRIDE + this.agents.n * P_STRIDE + 64;
  }
  packSnapshot(out: Float32Array): { nA: number; nV: number; nP: number } {
    let o = 0, nA = 0, nV = 0, nP = 0;
    const airlineIdx = (id: string) => AIRLINES.findIndex((a) => a.id === id);
    for (const f of this.w.flights) {
      const code = STATE_CODE[f.state]; if (code === undefined || code === 0) continue;
      out[o++] = f.id; out[o++] = FAMILY_INDEX[f.fam]; out[o++] = airlineIdx(f.airline);
      out[o++] = f.x; out[o++] = f.y; out[o++] = f.z; out[o++] = f.hdg; out[o++] = f.pitch; out[o++] = f.roll;
      out[o++] = f.gear; out[o++] = f.flaps; out[o++] = f.rpm; out[o++] = f.rev; out[o++] = f.lights; out[o++] = code; out[o++] = f.spd; out[o++] = f.reverse ? 1 : 0;
      nA++;
    }
    for (const v of this.w.vehicles) {
      out[o++] = v.id; out[o++] = VEH_CODE[v.kind] ?? 0; out[o++] = v.x; out[o++] = v.z; out[o++] = v.hdg; out[o++] = v.lights; out[o++] = v.spd; out[o++] = v.attached; nV++;
    }
    const a = this.agents;
    for (let i = 0; i < a.n; i++) { out[o++] = a.id[i]!; out[o++] = a.x[i]!; out[o++] = a.z[i]!; out[o++] = a.hdg[i]!; out[o++] = a.kind[i]!; nP++; }
    return { nA, nV, nP };
  }

  // ─── Estado para UI ───────────────────────────────────────────────────────
  ui(): UiState {
    const w = this.w;
    const r = w.layout.runways[0]!;
    const dir = activeDir(w, r);
    const lockF = w.flights.find((f) => f.id === w.runwayLock[r.id]);
    const standName = (id: number) => w.layout.stands.find((s) => s.id === id)?.name ?? '';
    const flights = w.flights
      .filter((f) => !['done', 'cancelled'].includes(f.state) && !(f.state === 'scheduled' && f.sta - w.t > 240))
      .map((f) => ({
        id: f.id, cs: f.cs, airline: f.airline, fam: f.fam, state: f.state, sta: f.sta, std: f.std,
        dist: f.state === 'approach' ? distToThreshold(f) : -1, cleared: { ...f.cleared }, stand: f.stand, standName: standName(f.stand), wait: f.wait,
        turn: [f.turn.deb, f.turn.svc, f.turn.fuel, f.turn.brd] as [number, number, number, number],
        paxIn: f.paxIn, paxOut: f.paxOut, boarded: Math.round(f.boarded), ga: f.ga, emergency: f.emergency, x: f.x, z: f.z, tankered: f.tankered,
      }));
    const busy = (sid: number) => { const f = w.flights.find((x) => x.stand === sid && ['approach', 'holdingStack', 'goaround', 'landing', 'rollout', 'vacated', 'taxiIn', 'turnaround', 'ready'].includes(x.state)); return f ? f.id : 0; };
    const notices = w.notices.filter((n) => n.id > this.lastNotice);
    if (notices.length) this.lastNotice = notices[notices.length - 1]!.id;
    const m = w.terminal.modules;
    return {
      t: w.t, day: dayOf(w.t), money: Math.round(w.money), reputation: w.reputation, phase: w.phase, phaseReady: phaseReady(w), scenario: w.scenario, mode: w.mode,
      night: isNight(w), sun: sunTimes(SCENARIOS[w.scenario].climate.latitude, w.t),
      weather: { windFrom: w.weather.windFrom, windKt: w.weather.windKt, gustKt: w.weather.gustKt, vis: w.weather.vis, rain: w.weather.rain, snow: w.weather.snow, storm: w.weather.storm, sand: w.weather.sand, temp: w.weather.temp, cloud: w.weather.cloud, snowCover: w.weather.snowCover, front: w.weather.front?.kind ?? 'clear', forecast: w.weather.forecast.slice(0, 6) },
      runway: { name: r.name[dir], dir, lockCs: lockF?.cs ?? '', closedUntil: w.runwayClosedUntil, len: Math.round(runwayLength(r)) },
      flights,
      stands: w.layout.stands.map((s) => ({ id: s.id, name: s.name, size: s.size, x: s.x, z: s.z, heading: s.heading, busy: busy(s.id), contact: s.contact, revenue: Math.round(w.flags[`rev${s.id}`] ?? 0) })),
      contracts: w.contracts.map((k) => ({ ...k })),
      objectives: w.objectives,
      notices,
      terminal: { modules: { ...m }, checkinQ: Math.round(w.terminal.checkinQ), securityQ: Math.round(w.terminal.securityQ), lounge: Math.round(w.terminal.lounge), seats: m.seats * 20 + m.lounge * 40, landside: Math.round(w.terminal.landside), cleanliness: w.terminal.cleanliness },
      staff: w.staff.map((s) => ({ ...s })), policy: { ...w.policy }, fees: { ...w.fees }, loans: w.loans.map((l) => ({ ...l })),
      ledger: { income: { ...w.ledgerToday.income }, expense: { ...w.ledgerToday.expense } },
      history: w.stats.history.slice(-14),
      rival: { ...w.rival },
      events: w.events.filter((e) => e.end > w.t - 60).map((e) => ({ ...e })),
      spec: { ...w.spec }, infra: { ...w.infra },
      stats: { paxDay: Math.round(w.stats.paxDay), paxYesterday: Math.round(w.stats.paxYesterday), movementsDay: w.stats.movementsDay, onTimeDay: w.stats.onTimeDay, lateDay: w.stats.lateDay, goAroundsDay: w.stats.goAroundsDay, paxTotal: Math.round(w.stats.paxTotal), sat: w.stats.satCount > 0 ? Math.round(w.stats.satDay / w.stats.satCount) : 0 },
      airlines: w.airlines.map((a) => ({ id: a.id, sat: Math.round(a.sat), active: a.active, warned: a.warned })),
      canUndo: this.undo.length > 0, canRedo: this.redo.length > 0,
      upkeep: dailyUpkeep(this.ctx),
      achievements: [...w.achievements],
      sandbox: { ...w.sandbox },
      curfew: (w.flags.curfew ?? 0) > 0,
      streak: w.flags.streak ?? 0, bestStreak: w.stats.bestStreak ?? 0,
      capacity: { slots: w.flags.capacity ?? 0, used: w.flags.capUsed ?? 0, sep: slotSeparation(this.ctx) },
    };
  }

  drainEvents(): SimEvent[] { const e = this.events; this.events = []; return e; }
}

/** Efectos de elegir especialización. */
function applySpec(ctx: Ctx, spec: string): void {
  const w = ctx.w;
  for (const a of w.airlines) {
    const def = AIRLINES.find((x) => x.id === a.id)!;
    if (spec === 'premium' && def.kind === 'lowcost') a.sat -= 20;
    if (spec === 'lowcost' && def.kind === 'premium') a.sat -= 20;
    if (spec === 'hub' && def.kind === 'lowcost') a.sat -= 10;
    if (spec === 'lowcost' && def.kind === 'lowcost') a.sat += 20;
    if (spec === 'premium' && def.kind === 'premium') a.sat += 20;
    if (spec === 'hub' && def.kind === 'flag') a.sat += 15;
    if (spec === 'cargo' && def.kind === 'cargo') a.sat += 25;
  }
  ctx.notice('n.spec', { spec: `spec.${spec}` }, 'good');
}
