import { clamp } from '../../core/math';
import { AIRLINE_BY_ID } from '../data/airlines';
import { AIRCRAFT } from '../data/aircraft';
import { requiredRunway } from '../runway';
import { BUILDINGS, INFRA, MODULES, STAND_COST, type InfraId, type TerminalModule } from '../data/buildings';
import { SCENARIOS } from '../data/scenarios';
import type { Ctx } from '../ctx';
import type { DayReport } from '../types';

export const BASE_CREW: Record<number, number> = { 1: 1100, 2: 2600, 3: 5500, 4: 14000, 5: 30000 };

/** Coste diario de mantenimiento de todo lo construido. */
export function dailyUpkeep(ctx: Ctx): number {
  const w = ctx.w;
  let u = 0;
  for (const b of w.layout.buildings) u += BUILDINGS[b.kind].upkeep;
  for (const [k, v] of Object.entries(w.terminal.modules)) u += MODULES[k as TerminalModule].upkeep * v;
  for (const s of w.layout.stands) u += STAND_COST[s.size] * 0.002;
  for (const k of Object.keys(w.infra)) if (w.infra[k as InfraId]) u += INFRA[k as InfraId].upkeep;
  let twyLen = 0; for (const t of w.layout.taxiways) twyLen += Math.hypot(t.bx - t.ax, t.bz - t.az);
  u += twyLen * 0.25;
  const green = w.spec.primary === 'green';
  const energy = (w.infra.runway_lights ? 180 : 0) + w.layout.buildings.length * 25;
  const solar = w.layout.buildings.filter((b) => b.kind === 'solar_farm').length;
  u += energy * (green ? 0.6 : 1) * (SCENARIOS[w.scenario].climate.tempJan < 0 ? 1.3 : 1) * Math.max(0.2, 1 - solar * 0.3);
  return Math.round(u);
}

/** Cierre de día: costes, informe, aerolíneas, rival, reputación. */
export function closeDay(ctx: Ctx): DayReport {
  const w = ctx.w;
  const staffCost = w.staff.reduce((s, x) => s + x.salary, 0) + (BASE_CREW[w.phase] ?? 1400);
  ctx.spend('staff', staffCost);
  ctx.spend('upkeep', dailyUpkeep(ctx));
  for (const l of w.loans) { ctx.spend('interest', l.amount * l.rate / 365); l.daysLeft--; }
  const due = w.loans.filter((l) => l.daysLeft <= 0);
  for (const l of due) ctx.spend('loanRepay', l.amount);
  w.loans = w.loans.filter((l) => l.daysLeft > 0);

  const st = w.stats;
  const sat = st.satCount > 0 ? st.satDay / st.satCount : 70;
  const dep = st.onTimeDay + st.lateDay;
  const otp = dep > 0 ? st.onTimeDay / dep : 1;
  // Reputación: media móvil de satisfacción, puntualidad, incidentes y ruido.
  const noisePen = Math.max(0, st.noiseDay - 120) * 0.02 * SCENARIOS[w.scenario].noiseSensitivity;
  const target = clamp(sat * 0.55 + otp * 100 * 0.35 + 10 - st.goAroundsDay * 0.8 - st.incidentsDay * 3 - noisePen, 0, 100);
  w.reputation = clamp(w.reputation + (target + (w.achievements.includes('perk_rep') ? 3 : 0) - w.reputation) * 0.25, 0, 100);

  // Aerolíneas que se fueron: a los 10 días vuelven si la reputación lo merece (nunca un aeropuerto sin salida).
  for (const a of w.airlines) {
    if (a.leftDay < 0 || st.day - a.leftDay < 10 || w.reputation < 45) continue;
    const def = AIRLINE_BY_ID[a.id]!;
    a.leftDay = -1; a.sat = 50; a.warned = 0; a.active = def.phase <= w.phase;
    ctx.notice('n.airlineBack', { airline: def.name }, 'good');
  }
  // Aerolíneas descontentas avisan y se van.
  for (const a of w.airlines) {
    if (!a.active || a.leftDay >= 0) continue;
    const def = AIRLINE_BY_ID[a.id]!;
    const feeIdx = (w.fees.pax / 32 + w.fees.landing / 25) / 2;
    // Tendencia diaria hacia un valor que refleja puntualidad, servicio y tasas (cambios graduales y legibles).
    const target = clamp(35 + otp * 45 * def.punctuality / 0.6 + (sat - 60) * 0.5 * def.service - Math.max(0, feeIdx - 1) * 40 * def.priceSensitivity, 0, 100);
    a.sat = clamp(a.sat + (target - a.sat) * 0.25, 0, 100);
    const hasContract = w.contracts.some((c) => c.accepted && c.airline === a.id);
    if (!hasContract) continue;
    if (a.sat < 28) {
      a.warned++;
      if (a.warned === 1) ctx.notice('n.airlineWarn', { airline: def.name, days: def.patience }, 'bad');
      if (a.warned > def.patience) {
        a.leftDay = st.day; a.active = false;
        w.contracts = w.contracts.filter((c) => c.airline !== a.id);
        w.flights = w.flights.filter((f) => f.airline !== a.id || f.state !== 'scheduled');
        ctx.notice('n.airlineLeft', { airline: def.name }, 'bad');
      }
    } else if (a.sat > 40) a.warned = 0;
  }
  // Contratos con duración
  for (const c of w.contracts) if (c.accepted && c.days > 0) c.days--;
  const ended = w.contracts.filter((c) => c.accepted && c.days === 0);
  for (const c of ended) ctx.notice('n.contractEnded', { airline: AIRLINE_BY_ID[c.airline]!.name }, 'info');
  w.contracts = w.contracts.filter((c) => !(c.accepted && c.days === 0) && (c.accepted || c.offerExpires >= st.day + 1));

  upgauge(ctx);
  updateRival(ctx);
  const inc = Object.values(w.ledgerToday.income).reduce((s, v) => s + v, 0);
  const exp = Object.values(w.ledgerToday.expense).reduce((s, v) => s + v, 0);
  const dayStars = st.ratedDay ? Math.max(1, Math.min(3, Math.round((st.starsDay ?? 0) / st.ratedDay))) : 0;
  const report: DayReport = { day: st.day, pax: Math.round(st.paxDay), movements: st.movementsDay, onTime: otp, income: Math.round(inc), expense: Math.round(exp), sat: Math.round(sat), rep: Math.round(w.reputation), goArounds: st.goAroundsDay, stars: dayStars };
  st.history.push(report); if (st.history.length > 60) st.history.shift();
  st.paxYesterday = st.paxDay;
  st.day++; st.paxDay = 0; st.movementsDay = 0; st.onTimeDay = 0; st.lateDay = 0; st.goAroundsDay = 0; st.satDay = 0; st.satCount = 0; st.noiseDay = 0; st.incidentsDay = 0; st.starsDay = 0; st.ratedDay = 0;
  w.ledgerToday = { income: {}, expense: {} };
  return report;
}

/** El aeropuerto rival reacciona: ajusta tasas, invierte y capta cuota. */
export function updateRival(ctx: Ctx): void {
  const w = ctx.w; const r = w.rival; const sc = SCENARIOS[w.scenario];
  const feeIdx = (w.fees.pax / 32 + w.fees.landing / 25) / 2;
  const myScore = w.reputation * 1.0 - (feeIdx - 1) * 25 + w.layout.stands.length * 1.5;
  const rivalScore = r.quality - (r.fees - 1) * 25 + 10 * sc.rival.strength;
  const target = clamp(0.5 + (rivalScore - myScore) / 120, 0.1, 0.9);
  r.share = clamp(r.share + (target - r.share) * 0.2, 0.05, 0.95);
  // Estrategia: si pierde cuota, baja tasas o invierte en calidad; si gana, sube tasas.
  if (r.share < 0.45) {
    if (ctx.rng.chance(0.5)) { r.fees = clamp(r.fees - 0.05, 0.7, 1.3); r.lastMove = 'rv.cutFees'; }
    else { r.quality = clamp(r.quality + 2 * sc.rival.strength, 20, 95); r.cash -= 2e5; r.lastMove = 'rv.invest'; }
  } else if (r.share > 0.6) { r.fees = clamp(r.fees + 0.03, 0.7, 1.3); r.lastMove = 'rv.raiseFees'; }
  else r.lastMove = 'rv.hold';
  // Dificultad adaptativa: si dominas, el rival se vuelve más agresivo.
  if (w.reputation > 75 && r.share < 0.35) { r.quality = clamp(r.quality + 3, 20, 98); r.lastMove = 'rv.aggressive'; }
  r.cash += 1e5 * sc.rival.strength;
}

export function takeLoan(ctx: Ctx, size: 0 | 1 | 2): boolean {
  const w = ctx.w;
  const amount = [250000, 1000000, 4000000][size]!;
  if (w.loans.length >= 3) return false;
  const rate = ([0.06, 0.08, 0.1][size]! + Math.max(0, 50 - w.reputation) * 0.001) * (w.achievements.includes('perk_loan') ? 0.6 : 1);
  w.loans.push({ id: (w.flags.nextLoan = (w.flags.nextLoan ?? 0) + 1), amount, rate, daysLeft: [20, 45, 90][size]! });
  w.money += amount;
  return true;
}

export function repayLoan(ctx: Ctx, id: number): boolean {
  const l = ctx.w.loans.find((x) => x.id === id); if (!l) return false;
  if (!ctx.spend('loanRepay', l.amount, true)) return false;
  ctx.w.loans = ctx.w.loans.filter((x) => x.id !== id);
  return true;
}

/** Las aerolíneas pasan a aviones mayores cuando la pista y los puestos lo permiten (más pax por slot). */
export function upgauge(ctx: Ctx): void {
  const w = ctx.w;
  const rwy = Math.max(...w.layout.runways.map((r) => Math.hypot(r.bx - r.ax, r.bz - r.az)));
  const maxStand = Math.max(0, ...w.layout.stands.map((s) => s.size));
  for (const c of w.contracts) {
    if (!c.accepted) continue;
    const def = AIRLINE_BY_ID[c.airline]!; const a = w.airlines.find((x) => x.id === c.airline);
    if (!a || a.sat < 55) continue;
    const cur = AIRCRAFT[c.fam];
    const next = def.fleet.map((f) => AIRCRAFT[f]).filter((t) => t.seats > cur.seats && t.phase <= w.phase && requiredRunway(t.id, w.weather.temp) <= rwy && t.standSize <= maxStand).sort((x, y) => x.seats - y.seats)[0];
    if (next && ctx.rng.chance(0.2)) {
      c.fam = next.id; c.minStand = next.standSize;
      ctx.notice('n.upgauge', { airline: def.name, fam: `fam.${next.id}` }, 'good');
    }
  }
}
