import { clamp } from '../../core/math';
import { AIRCRAFT, type AircraftFamily } from '../data/aircraft';
import { AIRLINES, AIRLINE_BY_ID } from '../data/airlines';
import { SCENARIOS } from '../data/scenarios';
import type { Ctx } from '../ctx';
import { requiredRunway } from '../runway';
import { visToGameMin, type Contract, type Flight } from '../types';
import { dayOf, monthOf, sunTimes } from '../world';
import { runwayLength } from '../layout';

export function newFlight(ctx: Ctx, airline: string, fam: AircraftFamily, sta: number, std: number, contract: number): Flight {
  const w = ctx.w; const al = AIRLINE_BY_ID[airline]!;
  const id = w.nextFlightId++;
  const num = 100 + ((id * 37 + al.code.charCodeAt(0)) % 8900);
  const type = AIRCRAFT[fam];
  const lf = loadFactor(ctx, airline);
  const f: Flight = {
    id, cs: `${al.code}${num}`, airline, fam, contract, sta, std, ata: -1, atd: -1, state: 'scheduled', st: w.t, stand: -1,
    paxIn: Math.round(type.seats * clamp(lf + ctx.rng.gauss(0, 0.05), 0.15, 1)), paxOut: Math.round(type.seats * clamp(lf + ctx.rng.gauss(0, 0.05), 0.15, 1)),
    deboarded: 0, boarded: 0, pArr: 0, pChk: 0, pAir: 0, spend: 0,
    turn: { deb: 0, svc: 0, fuel: 0, brd: 0 }, fuelVeh: -1,
    cleared: { land: false, taxi: false, takeoff: false }, runway: -1, dir: 0, exitNode: -1, holdNode: -1,
    x: 0, y: 0, z: 0, hdg: 0, pitch: 0, roll: 0, spd: 0, gear: 1, flaps: 0, rpm: 0, rev: 0, lights: 0,
    path: null, s: 0, seg: 0, reverse: false, next: null, phaseS: 0, owned: [], ga: 0, sat: 82, wait: '', tankered: false, emergency: '',
  };
  w.flights.push(f);
  return f;
}

/** Factor de ocupación: reputación, tasas, rival, estación y eventos. */
export function loadFactor(ctx: Ctx, airline: string): number {
  const w = ctx.w; const sc = SCENARIOS[w.scenario];
  const al = AIRLINE_BY_ID[airline]!;
  const season = sc.season[monthOf(w.t)] ?? 1;
  const feeIndex = (w.fees.pax / 32 + w.fees.landing / 25) / 2;
  const feePen = Math.max(0, feeIndex - 1) * al.priceSensitivity * 0.25;
  const rival = (w.rival.share - 0.5) * 0.2;
  const festival = w.events.some((e) => e.kind === 'festival' && e.start <= w.t + 1440 && e.end > w.t) ? 0.15 : 0;
  const rail = w.layout.buildings.some((b) => b.kind === 'rail_station') ? 0.06 : 0;
  return clamp(0.42 + w.reputation * 0.0045 + (season - 1) * 0.35 - feePen - rival + festival + rail, 0.25, 0.98);
}

/** Ventana operativa del día (min del día). Sin balizamiento: solo de día. */
export function opsWindow(ctx: Ctx, day: number): [number, number] {
  const w = ctx.w;
  if (w.infra.runway_lights) return (w.flags.curfew ?? 0) > 0 ? [6 * 60, 22 * 60 + 30] : [5 * 60 + 30, 23 * 60 + 30];
  const { rise, set } = sunTimes(SCENARIOS[w.scenario].climate.latitude, day * 1440 + 720);
  return [Math.max(rise + 15, 6 * 60), Math.min(set - 30, 22 * 60)];
}

/** Genera los vuelos de un día a partir de los contratos aceptados. */
export function scheduleDay(ctx: Ctx, day: number, fromMinute = 0): void {
  for (const c of ctx.w.contracts) if (c.accepted) scheduleContract(ctx, c, day, fromMinute);
}

export function scheduleContract(ctx: Ctx, c: Contract, day: number, fromMinute: number): void {
  const w = ctx.w;
  const [open, close] = opsWindow(ctx, day);
  const al = w.airlines.find((a) => a.id === c.airline); if (!al?.active) return;
  const start = Math.max(open, fromMinute);
  const block = groundBlock(ctx, c.fam);
  const span = close - start - block - 60;
  c.dayFlights = 0; c.dayOnTime = 0;
  if (span <= 0) return;
  // Movimientos ya programados ese día (llegadas y salidas) para respetar la separación de slots.
  const taken: number[] = [];
  for (const f of w.flights) { if (Math.floor(f.sta / 1440) === day) taken.push(f.sta); if (Math.floor(f.std / 1440) === day) taken.push(f.std); }
  const sep = slotSeparation(ctx);
  const free = (t: number) => taken.every((x) => Math.abs(x - t) >= sep);
  for (let i = 0; i < c.perDay; i++) {
    const slot = (i + 0.5) / c.perDay;
    const jitter = ctx.rng.range(-0.3, 0.3) / c.perDay;
    const m = start + 15 + span * clamp(slot + jitter, 0, 1);
    const want = day * 1440 + Math.round(m / 5) * 5;
    // Busca el slot libre más cercano para la llegada y su salida asociada.
    let sta = -1, std = -1;
    for (let k = 0; k < 60 && sta < 0; k++) for (const sgn of [1, -1]) {
      const a = want + sgn * k * 5; const d = a + block + Math.round(ctx.rng.range(0, 3)) * 5;
      if (a < day * 1440 + start || d > day * 1440 + close) continue;
      if (free(a) && free(d)) { sta = a; std = d; break; }
    }
    if (sta < 0) continue; // día completo: la aerolínea vuela menos (sin capacidad)
    taken.push(sta, std);
    newFlight(ctx, c.airline, c.fam, sta, std, c.id);
    c.dayFlights++;
  }
}

/** Separación mínima entre movimientos programados (min de juego) según pistas y salidas rápidas. */
export function slotSeparation(ctx: Ctx): number {
  const w = ctx.w;
  // Ocupación media observada de pista (min de juego, media móvil); estimación inicial conservadora.
  const occ = w.layout.runways.map((r) => w.flags[`occ_${r.id}`] ?? 30);
  const sep = w.layout.runways.length > 1 ? Math.max(...occ) / 2 : occ[0]!;
  // Margen del ~20 %: con la pista al límite, cualquier perturbación (clima, motor y al aire) forma colas de horas.
  return Math.max(5, Math.round(sep * 1.2));
}

/** Tiempo programado en tierra (llegada a calzos fuera): carrera, rodaje estimado, escala y margen. */
export function groundBlock(ctx: Ctx, fam: AircraftFamily): number {
  const type = AIRCRAFT[fam]; const w = ctx.w;
  const r = w.layout.runways[0]!;
  let d = 0, n = 0;
  for (const s of w.layout.stands) { d += Math.hypot(s.x - (r.ax + r.bx) / 2, s.z - (r.az + r.bz) / 2); n++; }
  const est = visToGameMin((n ? d / n : 300) * 1.3 / type.taxiSpeed + 70);
  // Las aerolíneas ajustan el horario al tiempo real observado (media móvil por familia).
  // Acotado: el horario nunca puede dejar de caber en el día por una media anómala.
  const observed = Math.min(w.flags[`tin_${fam}`] ?? est, est * 2.5, 180);
  return Math.round((Math.max(est, observed) + type.turnaround + 20) / 5) * 5;
}

/** Ofertas de contrato nuevas según fase, reputación y pista disponible. */
export function generateOffers(ctx: Ctx, force = false): void {
  const w = ctx.w;
  const pending = w.contracts.filter((c) => !c.accepted && c.offerExpires >= dayOf(w.t));
  if (pending.length >= 3 && !force) return;
  const rwyLen = Math.max(...w.layout.runways.map(runwayLength));
  const candidates = AIRLINES.filter((a) => a.phase <= w.phase && a.kind !== 'cargo' && w.airlines.find((s) => s.id === a.id && s.leftDay < 0));
  const cargoOk = w.layout.buildings.some((b) => b.kind === 'cargo_terminal');
  const pool = cargoOk ? [...candidates, ...AIRLINES.filter((a) => a.kind === 'cargo' && a.phase <= w.phase)] : candidates;
  if (!pool.length) return;
  // Capacidad: movimientos diarios disponibles según la ocupación medida de pista.
  const [open, close] = opsWindow(ctx, dayOf(w.t));
  const capacity = Math.floor((close - open) / slotSeparation(ctx)) * Math.max(1, w.layout.runways.length > 1 ? 1 : 1);
  const used = w.contracts.filter((c) => c.accepted).reduce((a, c) => a + c.perDay * 2, 0);
  w.flags.capacity = capacity; w.flags.capUsed = used;
  if (used >= capacity * 0.95 && !force) return;
  const n = force ? 1 : ctx.rng.int(0, 2);
  for (let i = 0; i < n; i++) {
    const al = pool[Math.floor(ctx.rng.next() * pool.length)]!;
    if (w.spec.primary === 'premium' && al.kind === 'lowcost') continue;
    if (w.spec.primary === 'lowcost' && al.kind === 'premium') continue;
    const fams = al.fleet.filter((f) => AIRCRAFT[f].phase <= w.phase && requiredRunway(f, 15) <= rwyLen);
    if (!fams.length) continue;
    const fam = fams[Math.floor(ctx.rng.next() * fams.length)]!;
    const scale = clamp(w.reputation / 50, 0.6, 2) * SCENARIOS[w.scenario].demand;
    const perDay = Math.max(1, Math.round(ctx.rng.range(1, 3) * scale * (fam === 'piston' ? 1.5 : 1) * (w.spec.primary === 'lowcost' && al.kind === 'lowcost' ? 1.6 : 1)));
    const feeMult = Math.round((1.05 - al.priceSensitivity * 0.2 + ctx.rng.range(-0.05, 0.05)) * 100) / 100;
    const id = (w.flags.nextContract = (w.flags.nextContract ?? 1) + 1);
    const reason = w.reputation > 65 ? 'r.reputation' : al.kind === 'lowcost' ? 'r.cheap' : w.rival.share > 0.55 ? 'r.rivalUnhappy' : 'r.growth';
    const c: Contract = { id, airline: al.id, fam, perDay, feeMult, days: ctx.rng.chance(0.3) ? -1 : ctx.rng.int(10, 30), minStand: AIRCRAFT[fam].standSize, accepted: false, offerExpires: dayOf(w.t) + 2, delivered: 0, dayFlights: 0, dayOnTime: 0, reason };
    w.contracts.push(c);
    ctx.notice('n.offer', { airline: al.name }, 'info');
  }
}

export function acceptContract(ctx: Ctx, id: number): boolean {
  const c = ctx.w.contracts.find((k) => k.id === id);
  if (!c || c.accepted) return false;
  c.accepted = true;
  const st = ctx.w.airlines.find((a) => a.id === c.airline); if (st) st.active = true;
  // Programa ya los vuelos que quepan en lo que queda de día.
  const day = dayOf(ctx.w.t); const m = ctx.w.t - day * 1440;
  scheduleContract(ctx, c, day, m + 30);
  return true;
}

export function declineContract(ctx: Ctx, id: number): void {
  ctx.w.contracts = ctx.w.contracts.filter((k) => k.id !== id || k.accepted);
}
