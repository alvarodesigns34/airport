import { AIRCRAFT } from '../data/aircraft';
import type { Ctx } from '../ctx';
import { buildSmoothPath } from '../ground/path';
import { activeDir, alongRunway, arrivalRunway, departureRunway, requiredRunway, runwayExits, runwayGeo, windComponents } from '../runway';
import type { Flight } from '../types';
import { isNight } from '../world';
import { DECISION_DIST, FINAL_DIST, LOCK_DIST, L_BEACON, L_LOGO, L_NAV, distToThreshold, findPathFor, reserve, setState, startTaxiIn, TDZ } from './flights';

export interface Result { ok: boolean; reason?: string; warn?: string }
const fail = (reason: string): Result => ({ ok: false, reason });

function crosswindLimit(ctx: Ctx): number { return ctx.w.achievements.includes('perk_crosswind') ? 34 : 28; }

/** Condiciones meteorológicas y de balizamiento para operar. */
export function opsCheck(ctx: Ctx, landing: boolean, graceMin = 0): Result {
  const w = ctx.w;
  if (w.t < w.runwayClosedUntil) return fail('rwyClosed');
  if (isNight(w, w.t - graceMin) && !w.infra.runway_lights) return fail('noLights');
  if ((w.flags.curfew ?? 0) > 0) { const m = ((w.t % 1440) + 1440) % 1440; if (m >= 23 * 60 || m < 6 * 60) return fail('curfew'); }
  const vis = w.weather.vis;
  if (landing) {
    if (vis < 1500 && !w.infra.ils_cat1 && !w.infra.ils_cat3) return fail('belowMinima');
    if (vis < 550 && !w.infra.ils_cat3) return fail('belowMinima');
  } else if (vis < 200) return fail('belowMinima');
  if (w.weather.snowCover > 0.6) return fail('snowRunway');
  return { ok: true };
}

export function clearLanding(ctx: Ctx, f: Flight): Result {
  if (f.cleared.land) return fail('already');
  if (f.state !== 'approach' && f.state !== 'holdingStack') return fail('badState');
  if (f.state === 'approach' && distToThreshold(f) <= DECISION_DIST - 50) return fail('tooLate');
  const r = arrivalRunway(ctx.w);
  const dir = f.state === 'approach' ? f.dir : activeDir(ctx.w, r);
  const geo = runwayGeo(r, dir);
  if (requiredRunway(f.fam, ctx.w.weather.temp, ctx.w.achievements.includes('perk_heat')) > geo.len) return fail('rwyShort');
  const ops = opsCheck(ctx, true); if (!ops.ok) return ops;
  const { cross } = windComponents(geo.hdg, ctx.w.weather.windFrom, ctx.w.weather.windKt + ctx.w.weather.gustKt * 0.5);
  if (cross > crosswindLimit(ctx)) return fail('crosswind');
  if (f.stand < 0 && !standAvailable(ctx, f)) return fail('noStandFree');
  if (pickExit(ctx, f, geo) < 0) return fail('noExit');
  f.cleared.land = true;
  if (f.state === 'holdingStack') { f.runway = r.id; f.dir = dir; }
  ctx.events.push({ k: 'clear', id: f.id, s: 'land' });
  return { ok: true };
}

/** Salida de pista libre más conveniente según la distancia de frenado. */
export function pickExit(ctx: Ctx, f: Flight, geo: ReturnType<typeof runwayGeo>): number {
  const type = AIRCRAFT[f.fam];
  const stop = TDZ + (type.approachSpeed ** 2 - type.taxiSpeed ** 2) / (2 * 2.6);
  let best = -1, bestScore = Infinity;
  for (const ex of runwayExits(ctx.g, geo.r.id)) {
    if (!ctx.res.isFree(ex.hold, f.id)) continue;
    const n = ctx.g.nodes[ex.rwy]!;
    const d = alongRunway(geo, n.x, n.z);
    // Seguir rodando hasta una salida por delante es casi siempre más rápido que un giro de 180º en pista.
    const score = d >= stop ? (d - stop) * 0.6 : (stop - d) * 3 + 900;
    if (score < bestScore) { bestScore = score; best = ex.hold; }
  }
  return best;
}

/** Hay un puesto compatible libre que no esté comprometido con otra llegada autorizada. */
export function standAvailable(ctx: Ctx, f: Flight): boolean {
  const need = AIRCRAFT[f.fam].standSize;
  const free = ctx.w.layout.stands.filter((s) => s.size >= need && !standTaken(ctx, s.id, f.id)).length;
  const committed = ctx.w.flights.filter((o) => o.id !== f.id && o.cleared.land && o.stand < 0 && ['holdingStack', 'approach', 'landing', 'rollout', 'vacated'].includes(o.state) && AIRCRAFT[o.fam].standSize <= need).length;
  return free - committed >= 1;
}

export function standTaken(ctx: Ctx, standId: number, except = -1): boolean {
  return ctx.w.flights.some((o) => o.id !== except && o.stand === standId &&
    ['scheduled', 'holdingStack', 'approach', 'goaround', 'landing', 'rollout', 'vacated', 'taxiIn', 'turnaround', 'ready'].includes(o.state) &&
    (o.state !== 'scheduled'));
}

export function assignStand(ctx: Ctx, f: Flight, standId: number): Result {
  if (!['holdingStack', 'approach', 'goaround', 'landing', 'rollout', 'vacated'].includes(f.state)) return fail('badState');
  const st = ctx.w.layout.stands.find((s) => s.id === standId);
  if (!st) return fail('noStand');
  if (st.size < AIRCRAFT[f.fam].standSize) return fail('standSmall');
  if (standTaken(ctx, standId, f.id)) return fail('standBusy');
  f.stand = standId;
  ctx.events.push({ k: 'clear', id: f.id, s: 'stand' });
  if (f.state === 'vacated') startTaxiIn(ctx, f);
  return { ok: true };
}

/** Elige el punto de espera de salida y la ruta desde el puesto. */
export function clearTaxi(ctx: Ctx, f: Flight): Result {
  if (f.state !== 'ready') return fail('badState');
  const ops = opsCheck(ctx, false);
  if (!ops.ok && ops.reason === 'noLights') return ops;
  if (isNight(ctx.w, ctx.w.t + 25) && !ctx.w.infra.runway_lights) return fail('noLights');
  const sn = ctx.g.standNode.get(f.stand);
  if (sn === undefined) return fail('noStand');
  const S = ctx.g.nodes[sn]!;
  const lead = S.edges[0]?.to; if (lead === undefined) return fail('noPath');
  const r = departureRunway(ctx.w);
  const dir = activeDir(ctx.w, r);
  const geo = runwayGeo(r, dir);
  const need = requiredRunway(f.fam, ctx.w.weather.temp, ctx.w.achievements.includes('perk_heat'));
  if (need > geo.len) return fail('rwyShort');
  let best: number[] | null = null, bestScore = Infinity, bestHold = -1;
  for (const ex of runwayExits(ctx.g, r.id)) {
    const p = findPathFor(ctx, f, lead, ex.hold);
    if (!p) continue;
    let len = 0; for (let i = 1; i < p.length; i++) { const a = ctx.g.nodes[p[i - 1]!]!, b = ctx.g.nodes[p[i]!]!; len += Math.hypot(a.x - b.x, a.z - b.z); }
    const rn = ctx.g.nodes[ex.rwy]!;
    const avail = geo.len - alongRunway(geo, rn.x, rn.z);
    // Retroceder por la pista la bloquea minutos a velocidad de rodaje: casi siempre compensa rodar más por calle.
    const score = len + (avail >= need ? 0 : 4000 + alongRunway(geo, rn.x, rn.z) * 4);
    if (score < bestScore) { bestScore = score; best = p; bestHold = ex.hold; }
  }
  if (!best) return fail('noPath');
  // Si el único punto libre obliga a retroceder por pista pero hay uno en cabecera (ocupado ahora), mejor esperar en el puesto.
  {
    const hn = ctx.g.nodes[bestHold]!; const rn = hn.edges.map((e) => ctx.g.nodes[e.to]!).find((n) => n.kind === 'rwy')!;
    const backtrack = geo.len - alongRunway(geo, rn.x, rn.z) < need;
    const headExists = runwayExits(ctx.g, r.id).some((ex) => { const q = ctx.g.nodes[ex.rwy]!; return geo.len - alongRunway(geo, q.x, q.z) >= need; });
    if (backtrack && headExists && ctx.w.t - f.st < 15) return fail('holdBusy'); // tras 15 min de espera, se acepta el retroceso
  }
  // Retroceso (pushback): cola hacia el lado contrario a la ruta.
  const L = ctx.g.nodes[lead]!;
  const nextN = best.length > 1 ? ctx.g.nodes[best[1]!]! : null;
  let opp: number = -1, bx = L.x + (L.x - S.x) * 0.6, bz = L.z + (L.z - S.z) * 0.6;
  if (nextN) {
    const vx = nextN.x - L.x, vz = nextN.z - L.z; const vl = Math.hypot(vx, vz) || 1;
    let bestDot = 0.3;
    for (const e of L.edges) {
      if (e.to === sn || e.to === nextN.id || e.runway >= 0) continue;
      const o = ctx.g.nodes[e.to]!; const ox = o.x - L.x, oz = o.z - L.z; const ol = Math.hypot(ox, oz) || 1;
      const dot = -(ox * vx + oz * vz) / (ol * vl);
      if (dot > bestDot) { bestDot = dot; opp = o.id; }
    }
    if (opp >= 0) {
      const o = ctx.g.nodes[opp]!; const ol = Math.hypot(o.x - L.x, o.z - L.z);
      const d = Math.min(AIRCRAFT[f.fam].length * 0.9 + 6, ol * 0.7);
      bx = L.x + (o.x - L.x) / ol * d; bz = L.z + (o.z - L.z) / ol * d;
    } else {
      bx = L.x - vx / vl * 25; bz = L.z - vz / vl * 25;
    }
  }
  const nodes = [sn, ...best]; if (opp >= 0) nodes.push(opp);
  if (!reserve(ctx, f, nodes)) return fail('noPath');
  f.path = buildSmoothPath([[S.x, S.z], [L.x, L.z], [bx, bz]], [sn, lead, opp >= 0 ? opp : -1], 16);
  f.s = 0; f.seg = 0; f.reverse = true; f.spd = 0;
  const fwd: Array<[number, number]> = [[bx, bz], ...best.map((n) => [ctx.g.nodes[n]!.x, ctx.g.nodes[n]!.z] as [number, number])];
  f.next = buildSmoothPath(fwd, [opp >= 0 ? opp : -1, ...best], 22);
  f.holdNode = bestHold; f.runway = r.id; f.dir = dir; f.cleared.taxi = true;
  offBlock(ctx, f);
  f.lights = L_NAV | L_BEACON | L_LOGO;
  setState(ctx, f, 'pushback');
  ctx.events.push({ k: 'clear', id: f.id, s: 'taxi' });
  return { ok: true };
}

/** Calzos fuera: puntualidad (como en la aviación real, se mide en el puesto). */
function offBlock(ctx: Ctx, f: Flight): void {
  const w = ctx.w;
  const delay = Math.max(0, w.t - f.std);
  f.obDelay = delay;
  const onTime = delay <= 15;
  if (onTime) w.stats.onTimeDay++; else w.stats.lateDay++;
  const c = w.contracts.find((k) => k.id === f.contract);
  if (c && onTime) c.dayOnTime++;
  f.sat = Math.max(0, f.sat - Math.min(25, delay / 8));
  const al = w.airlines.find((a) => a.id === f.airline);
  if (al) al.sat = Math.max(0, Math.min(100, al.sat + (onTime ? 0.8 : -Math.min(2.5, delay / 40))));
}

/** Puntos de un giro de 180º en pista a partir de (px,pz) viajando en (dx,dz). */
function uturn(px: number, pz: number, dx: number, dz: number): Array<[number, number]> {
  const nx = dz, nz = -dx; const r = 8; const pts: Array<[number, number]> = [];
  pts.push([px + dx * 8 - nx * 7, pz + dz * 8 - nz * 7]);
  const cx = px + dx * 16 + nx * 1, cz = pz + dz * 16 + nz * 1;
  for (let k = 0; k <= 6; k++) {
    const a = -Math.PI / 2 + (k / 6) * Math.PI;
    const lx = Math.cos(a) * r, lu = Math.sin(a) * r;
    pts.push([cx + nx * lx + dx * lu, cz + nz * lx + dz * lu]);
  }
  return pts;
}

export function clearTakeoff(ctx: Ctx, f: Flight): Result {
  if (f.state !== 'holding') return fail('badState');
  const lock = ctx.w.runwayLock[f.runway] ?? 0;
  if (lock && lock !== f.id) return fail('rwyBusy');
  // Quien ya está en el punto de espera puede salir con la última luz (hasta 45 min).
  const ops = opsCheck(ctx, false, 45); if (!ops.ok) return ops;
  const r = ctx.w.layout.runways.find((x) => x.id === f.runway)!;
  const geo = runwayGeo(r, f.dir);
  const H = ctx.g.nodes[f.holdNode]!;
  const R = H.edges.map((e) => ctx.g.nodes[e.to]!).find((n) => n.kind === 'rwy')!;
  const dR = alongRunway(geo, R.x, R.z);
  const need = requiredRunway(f.fam, ctx.w.weather.temp, ctx.w.achievements.includes('perk_heat'));
  let pts: Array<[number, number]>;
  if (geo.len - dR >= need) pts = [[H.x, H.z], [R.x, R.z], [R.x + geo.ux * 30, R.z + geo.uz * 30]];
  else {
    const start = Math.min(dR - 30, 40);
    const px = geo.tx + geo.ux * (start + 20), pz = geo.tz + geo.uz * (start + 20);
    pts = [[H.x, H.z], [R.x, R.z], ...uturn(px, pz, -geo.ux, -geo.uz), [geo.tx + geo.ux * (start + 30), geo.tz + geo.uz * (start + 30)]];
  }
  const ids = pts.map(() => -1); ids[0] = H.id;
  ctx.w.runwayLock[f.runway] = f.id;
  f.path = buildSmoothPath(pts, ids, 16); f.s = 0; f.seg = 0; f.reverse = false; f.spd = 0;
  f.cleared.takeoff = true;
  setState(ctx, f, 'lineup');
  ctx.events.push({ k: 'clear', id: f.id, s: 'takeoff' });
  const traffic = ctx.w.flights.some((o) => o.state === 'approach' && o.cleared.land && distToThreshold(o) < 2600);
  return traffic ? { ok: true, warn: 'trafficFinal' } : { ok: true };
}

/** Cuánto falta para que una llegada autorizada tome la pista (m). */
export function nearestLandingDist(ctx: Ctx): number {
  let d = Infinity;
  for (const o of ctx.w.flights) if (o.state === 'approach' && o.cleared.land) d = Math.min(d, distToThreshold(o));
  return d;
}

/**
 * Delegación: el personal contratado toma decisiones según su habilidad y las políticas.
 * Habilidad 1..5: retardo de reacción y probabilidad de decisiones subóptimas.
 */
export function runDelegation(ctx: Ctx): void {
  const w = ctx.w;
  const best = (role: string) => w.staff.filter((s) => s.role === role).reduce((m, s) => Math.max(m, s.skill * (0.6 + s.morale * 0.4)), 0);
  const auto = (w.flags.autopilot ?? 0) > 0 ? 5 : 0;
  const tower = Math.max(auto, best('tower')), ground = Math.max(auto, best('ground'));
  const sepMargin = w.policy.separation === 'safe' ? 2800 : w.policy.separation === 'balanced' ? 2100 : 1600;
  const react = (skill: number) => Math.max(1, (6 - skill) * 2.2);
  for (const f of w.flights) {
    const key = `ai${f.id}`;
    if ((w.flags[key] ?? 0) > w.t) continue;
    let acted = false;
    if (tower > 0) {
      if ((f.state === 'approach' && !f.cleared.land && distToThreshold(f) < FINAL_DIST - 200) || (f.state === 'holdingStack' && !f.cleared.land)) {
        acted = clearLanding(ctx, f).ok || acted;
      } else if (f.state === 'holding' && !f.cleared.takeoff) {
        const quiet = w.policy.priority === 'noise' && isNight(w);
        const margin = sepMargin / 120 - (tower - 3) * 2; // segundos de colchón según política y habilidad
        if (!quiet && canDepart(ctx, f, margin) && !ctx.rng.chance(Math.max(0, 0.25 - tower * 0.05))) acted = clearTakeoff(ctx, f).ok;
      }
    }
    if (ground > 0) {
      if (f.stand < 0 && ['approach', 'landing', 'rollout', 'vacated'].includes(f.state) && (f.cleared.land || f.state !== 'approach')) {
        const sid = pickStand(ctx, f, ground);
        if (sid >= 0) acted = assignStand(ctx, f, sid).ok || acted;
      } else if (f.state === 'ready') acted = clearTaxi(ctx, f).ok || acted;
    }
    w.flags[key] = w.t + (acted ? react(Math.max(tower, ground)) : 1.5);
  }
}

export function pickStand(ctx: Ctx, f: Flight, skill: number): number {
  const w = ctx.w; const need = AIRCRAFT[f.fam].standSize;
  let best = -1, bestScore = Infinity;
  for (const s of w.layout.stands) {
    if (s.size < need || standTaken(ctx, s.id, f.id)) continue;
    let score = Math.hypot(s.x - f.x, s.z - f.z);
    if (w.policy.standPref === 'exact') score += (s.size - need) * 400;
    if (w.policy.standPref === 'airline') score -= (w.flags[`pref_${f.airline}_${s.id}`] ?? 0) * 500;
    if (s.contact) score -= 150;
    score += ctx.rng.next() * (6 - skill) * 80;
    if (score < bestScore) { bestScore = score; best = s.id; }
  }
  return best;
}


// ─── Secuenciación de pista (predicciones) ───────────────────────────────────

/** Segundos visuales hasta que la pista quede libre según quién la ocupa. */
export function runwayFreeIn(ctx: Ctx, runwayId: number): number {
  const lock = ctx.w.runwayLock[runwayId] ?? 0; if (!lock) return 0;
  const f = ctx.w.flights.find((x) => x.id === lock); if (!f) return 0;
  const type = AIRCRAFT[f.fam];
  const rem = f.path ? Math.max(0, f.path.length - f.s) : 0;
  switch (f.state) {
    case 'approach': return distToThreshold(f) / type.approachSpeed + 30;
    case 'landing': return landingOccupancy(ctx, f) * 0.8;
    case 'rollout': return rem / type.taxiSpeed + 6;
    case 'lineup': return rem / type.taxiSpeed + (type.approachSpeed * 1.08) / 2.4 + 8;
    case 'takeoff': return Math.max(2, (type.approachSpeed * 1.08 - f.spd) / 2.6) + 3;
    default: return 6;
  }
}

/** Tiempo estimado (s) que un despegue ocupará la pista desde el punto de espera. */
export function departureOccupancy(ctx: Ctx, f: Flight): number {
  const type = AIRCRAFT[f.fam];
  const H = ctx.g.nodes[f.holdNode]; if (!H) return 60;
  const r = ctx.w.layout.runways.find((x) => x.id === f.runway)!; const geo = runwayGeo(r, f.dir);
  const R = H.edges.map((e) => ctx.g.nodes[e.to]!).find((n) => n.kind === 'rwy');
  const dR = R ? alongRunway(geo, R.x, R.z) : 0;
  const need = requiredRunway(f.fam, ctx.w.weather.temp);
  const backtrack = geo.len - dR >= need ? 0 : dR;
  return 90 / type.taxiSpeed + backtrack / type.taxiSpeed + (backtrack ? 25 : 0) + (type.approachSpeed * 1.08) / 2.4 + 10;
}

/** Segundos hasta que la siguiente llegada autorizada tome la pista (o Infinity). */
export function nextArrivalLockIn(ctx: Ctx, runwayId: number): number {
  let t = Infinity;
  for (const o of ctx.w.flights) if (o.state === 'approach' && o.runway === runwayId) t = Math.min(t, Math.max(0, distToThreshold(o) - LOCK_DIST) / AIRCRAFT[o.fam].approachSpeed);
  return t;
}

/** ¿Cabe un despegue antes de la siguiente llegada con el margen de la política? */
export function canDepart(ctx: Ctx, f: Flight, margin = 10): boolean {
  if (runwayFreeIn(ctx, f.runway) > 0) return false;
  return nextArrivalLockIn(ctx, f.runway) > departureOccupancy(ctx, f) + margin;
}

/** Tiempo (s) que una llegada ocupará la pista desde el umbral hasta abandonarla. */
export function landingOccupancy(ctx: Ctx, f: Flight): number {
  const type = AIRCRAFT[f.fam]; const r = arrivalRunway(ctx.w);
  const geo = runwayGeo(r, f.state === 'approach' ? f.dir : activeDir(ctx.w, r));
  const va = type.approachSpeed, vt = type.taxiSpeed;
  const stop = TDZ + (va * va - vt * vt) / (2 * 3.2);
  const ex = f.exitNode >= 0 ? f.exitNode : pickExit(ctx, f, geo);
  const hold = ctx.g.nodes[ex]; const R = hold?.edges.map((e) => ctx.g.nodes[e.to]!).find((n) => n.kind === 'rwy');
  const d = R ? alongRunway(geo, R.x, R.z) : stop;
  const roll = (stop - TDZ) / ((va + vt) / 2) + TDZ / va;
  return d >= stop ? roll + (d - stop) / vt + 22 : roll + (stop - d) / vt + 40;
}
