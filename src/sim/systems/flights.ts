import { angDiff, clamp } from '../../core/math';
import { AIRCRAFT } from '../data/aircraft';
import type { Ctx } from '../ctx';
import { findPath } from '../ground/astar';
import { opsCheck, pickExit, standTaken } from './atc';
import { buildSmoothPath, samplePath, type PathData } from '../ground/path';
import { activeDir, alongRunway, arrivalRunway, runwayGeo, type RunwayGeo } from '../runway';
import { TICK_DT, type Flight, type FlightState } from '../types';

export const FINAL_DIST = 3600;     // m desde el umbral donde aparecen las llegadas
export const DECISION_DIST = 1300;  // sin autorización aquí → motor y al aire
export const LOCK_DIST = 300;       // aquí se toma la pista; si está ocupada → motor y al aire
export const TDZ = 300;             // punto de toma de contacto tras el umbral
const GLIDE = Math.tan(3 * Math.PI / 180);
const PATTERN_ALT = FINAL_DIST * GLIDE;

export const L_NAV = 1, L_BEACON = 2, L_STROBE = 4, L_LANDING = 8, L_TAXI = 16, L_LOGO = 32;

const tmp = { x: 0, z: 0, heading: 0, seg: 0 };

export function setState(ctx: Ctx, f: Flight, s: FlightState): void { f.state = s; f.st = ctx.w.t; f.wait = ''; }

export function runwayOf(ctx: Ctx, f: Flight) { return ctx.w.layout.runways.find((r) => r.id === f.runway) ?? ctx.w.layout.runways[0]!; }
export function geoOf(ctx: Ctx, f: Flight): RunwayGeo { return runwayGeo(runwayOf(ctx, f), f.dir); }

const isRunwayNode = (ctx: Ctx) => (n: number) => ctx.g.nodes[n]?.kind === 'rwy';

export function releaseOwned(ctx: Ctx, f: Flight, keep: number[] = []): void {
  for (const n of f.owned) if (!keep.includes(n)) ctx.res.release(n, f.id);
  f.owned = f.owned.filter((n) => keep.includes(n));
}

export function reserve(ctx: Ctx, f: Flight, nodes: number[]): boolean {
  const ok = ctx.res.reserveAll(nodes, f.id, isRunwayNode(ctx));
  if (ok) for (const n of nodes) if (!isRunwayNode(ctx)(n) && !f.owned.includes(n)) f.owned.push(n);
  return ok;
}

/** Libera los nodos ya superados en la trayectoria actual. */
function releasePassed(ctx: Ctx, f: Flight): void {
  const p = f.path; if (!p) return;
  const half = AIRCRAFT[f.fam].length * 0.5 + 12;
  const keep = f.next?.nodes ?? [];
  for (let k = 0; k < p.nodes.length - 1; k++) {
    const n = p.nodes[k]!;
    if (n >= 0 && !keep.includes(n) && p.nodeS[k]! + half < f.s && f.owned.includes(n)) {
      ctx.res.release(n, f.id); f.owned = f.owned.filter((x) => x !== n);
    }
  }
}

/** Avanza a lo largo de la trayectoria. Devuelve true al llegar al final. */
function follow(f: Flight, target: number, accel: number, decel: number): boolean {
  const p = f.path!;
  const remaining = p.length - f.s;
  const brake = Math.sqrt(Math.max(0, 2 * decel * remaining)) + 0.2;
  const want = Math.min(target, brake);
  if (f.spd < want) f.spd = Math.min(want, f.spd + accel * TICK_DT); else f.spd = Math.max(want, f.spd - decel * TICK_DT * 1.5);
  f.s = Math.min(p.length, f.s + f.spd * TICK_DT);
  const prevH = f.hdg;
  samplePath(p, f.s, tmp, f.seg);
  f.seg = tmp.seg; f.x = tmp.x; f.z = tmp.z;
  f.hdg = f.reverse ? tmp.heading + Math.PI : tmp.heading;
  f.roll = 0;
  void prevH;
  return f.s >= p.length - 0.05;
}

/** Velocidad máxima en tierra según el giro que viene por delante. */
function taxiTarget(f: Flight, base: number, runway = false): number {
  const p = f.path!; const a = { ...tmp }, b = { ...tmp };
  samplePath(p, f.s, a, f.seg); samplePath(p, f.s + (runway ? 60 : 30), b, f.seg);
  const turn = Math.abs(angDiff(a.heading, b.heading));
  return base * (runway ? 1.7 : 1) * clamp(1 - turn * 0.5, runway ? 0.3 : 0.38, 1);
}

function setPath(f: Flight, p: PathData, reverse = false): void { f.path = p; f.s = 0; f.seg = 0; f.reverse = reverse; }

// ─── Aire ────────────────────────────────────────────────────────────────────

export function spawnOnFinal(ctx: Ctx, f: Flight): void {
  const r = arrivalRunway(ctx.w);
  f.runway = r.id; f.dir = activeDir(ctx.w, r);
  const geo = runwayGeo(r, f.dir);
  const p = buildSmoothPath([[geo.tx - geo.ux * FINAL_DIST, geo.tz - geo.uz * FINAL_DIST], [geo.tx, geo.tz], [geo.ex, geo.ez]], [-1, -1, -1], 0);
  setPath(f, p);
  f.phaseS = FINAL_DIST + TDZ;
  f.spd = AIRCRAFT[f.fam].approachSpeed * 1.05;
  f.x = p.xs[0]!; f.z = p.zs[0]!; f.y = PATTERN_ALT + TDZ * GLIDE; f.hdg = geo.hdg;
  f.gear = 1; f.flaps = 1; f.rpm = 0.55; f.lights = L_NAV | L_BEACON | L_STROBE | L_LANDING | L_LOGO;
  setState(ctx, f, 'approach');
}

/** Distancia al umbral (m) de una aeronave en aproximación. */
export function distToThreshold(f: Flight): number { return Math.max(0, FINAL_DIST - f.s); }

export function goAround(ctx: Ctx, f: Flight, reason: string): void {
  const geo = geoOf(ctx, f);
  releaseOwned(ctx, f);
  if (ctx.w.runwayLock[f.runway] === f.id) ctx.w.runwayLock[f.runway] = 0;
  f.cleared.land = false; f.exitNode = -1; f.ga++;
  ctx.w.stats.goAroundsDay++;
  const side = -1; // circuito por la izquierda
  const ox = geo.nx * side * 950, oz = geo.nz * side * 950;
  const pts: Array<[number, number]> = [
    [f.x, f.z],
    [geo.ex + geo.ux * 700, geo.ez + geo.uz * 700],
    [geo.ex + geo.ux * 700 + ox, geo.ez + geo.uz * 700 + oz],
    [geo.tx - geo.ux * (FINAL_DIST + 700) + ox, geo.tz - geo.uz * (FINAL_DIST + 700) + oz],
    [geo.tx - geo.ux * (FINAL_DIST + 700), geo.tz - geo.uz * (FINAL_DIST + 700)],
    [geo.tx - geo.ux * FINAL_DIST, geo.tz - geo.uz * FINAL_DIST],
  ];
  setPath(f, buildSmoothPath(pts, pts.map(() => -1), 420));
  setState(ctx, f, 'goaround');
  f.gear = 1; f.rpm = 1;
  ctx.events.push({ k: 'goaround', id: f.id, x: f.x, z: f.z, s: reason });
  ctx.notice('n.goaround', { cs: f.cs, reason: `why.${reason}` }, 'warn', [f.x, f.z]);
  const al = ctx.w.airlines.find((a) => a.id === f.airline); if (al) al.sat = Math.max(0, al.sat - 1.5);
}

function updateAir(ctx: Ctx, f: Flight): void {
  const type = AIRCRAFT[f.fam];
  if (f.state === 'approach') {
    const d = distToThreshold(f);
    if (d <= DECISION_DIST && !f.cleared.land) { goAround(ctx, f, 'noClearance'); return; }
    if (d <= LOCK_DIST && f.cleared.land) {
      const lock = ctx.w.runwayLock[f.runway] ?? 0;
      if (lock && lock !== f.id) { goAround(ctx, f, 'rwyOccupied'); return; }
      if (ctx.w.t < ctx.w.runwayClosedUntil) { goAround(ctx, f, 'rwyClosed'); return; }
      if (f.exitNode < 0) {
        const ex = pickExit(ctx, f, geoOf(ctx, f));
        if (ex < 0 || !reserve(ctx, f, [ex])) { goAround(ctx, f, 'noExit'); return; }
        f.exitNode = ex;
      }
      ctx.w.runwayLock[f.runway] = f.id;
    }
    const target = type.approachSpeed * (d > 1500 ? 1.05 : 1);
    follow(f, target, 1.5, 1.5);
    const dTD = f.phaseS - f.s;
    let alt = dTD * GLIDE;
    if (alt < 14) alt = 14 * Math.pow(Math.max(0, alt) / 14, 1.6); // enderezamiento (flare)
    f.y = Math.max(0, alt);
    f.pitch = alt < 14 ? 0.09 : 0.045;
    f.gear = Math.min(1, f.gear + TICK_DT * 0.2);
    f.rpm = 0.5;
    if (dTD <= 0) {
      setState(ctx, f, 'landing'); f.ata = ctx.w.t; f.y = 0;
      ctx.events.push({ k: 'touchdown', id: f.id, x: f.x, z: f.z, v: type.mtow });
      ctx.w.stats.movementsDay++; ctx.w.stats.movementsTotal++;
      ctx.earn('landing', ctx.w.fees.landing * type.mtow * feeMult(ctx, f), f.x, f.z);
    }
  } else if (f.state === 'goaround') {
    const done = follow(f, type.approachSpeed * 1.25, 2, 2);
    const climb = Math.min(PATTERN_ALT + 120, 30 + f.s * 0.11);
    const remaining = f.path!.length - f.s;
    f.y = remaining < 2000 ? Math.max(PATTERN_ALT, Math.min(climb, PATTERN_ALT + remaining * 0.06)) : climb;
    f.pitch = f.s < 1200 ? 0.14 : 0.03;
    f.gear = Math.max(0, f.gear - TICK_DT * 0.25);
    if (f.s > 1500 && remaining > 2500) f.gear = 0;
    if (remaining < 2200) f.gear = Math.min(1, f.gear + TICK_DT * 0.25);
    bank(f);
    if (done) { const keepGa = f.ga; spawnOnFinal(ctx, f); f.ga = keepGa; }
  } else if (f.state === 'climb') {
    follow(f, type.approachSpeed * 1.5, 2.5, 1);
    const above = f.s - f.phaseS;
    f.y = Math.max(f.y, above * 0.12 + above * above * 0.000012);
    f.pitch = clamp(0.05 + above * 0.0004, 0, 0.2);
    if (f.y > 20) f.gear = Math.max(0, f.gear - TICK_DT * 0.3);
    if (f.y > 60) f.flaps = Math.max(0, f.flaps - TICK_DT * 0.15);
    if (f.y > 12 && ctx.w.runwayLock[f.runway] === f.id) ctx.w.runwayLock[f.runway] = 0;
    if (f.y > 250) f.lights &= ~L_LANDING;
    if (f.s - f.phaseS > 4800) { setState(ctx, f, 'done'); }
  }
}

function bank(f: Flight): void {
  const p = f.path!; const a = { ...tmp }, b = { ...tmp };
  samplePath(p, f.s, a, f.seg); samplePath(p, f.s + 120, b, f.seg);
  f.roll = clamp(angDiff(a.heading, b.heading) * 0.9, -0.45, 0.45);
}

export function feeMult(ctx: Ctx, f: Flight): number {
  const c = ctx.w.contracts.find((k) => k.id === f.contract);
  return c ? c.feeMult : 1;
}

// ─── Tierra ──────────────────────────────────────────────────────────────────

/** Construye la trayectoria de deceleración y salida de pista hacia el punto de espera reservado. */
function buildRollout(ctx: Ctx, f: Flight): void {
  const geo = geoOf(ctx, f);
  const hold = ctx.g.nodes[f.exitNode]!;
  const rwyNode = hold.edges.map((e) => ctx.g.nodes[e.to]!).find((n) => n.kind === 'rwy')!;
  const dR = alongRunway(geo, rwyNode.x, rwyNode.z);
  const dP = alongRunway(geo, f.x, f.z);
  let pts: Array<[number, number]>;
  if (dR >= dP + 12) pts = [[f.x, f.z], [rwyNode.x, rwyNode.z], [hold.x, hold.z]];
  else {
    // Cambio de sentido en pista (backtrack): giro de 180º sobre el ancho de pista.
    const bx = f.x + geo.ux * 18, bz = f.z + geo.uz * 18;
    const r = 8;
    const cx = bx + geo.nx * 1, cz = bz + geo.nz * 1;
    pts = [[f.x, f.z], [f.x + geo.ux * 10 - geo.nx * 7, f.z + geo.uz * 10 - geo.nz * 7]];
    for (let k = 0; k <= 6; k++) {
      const a = -Math.PI / 2 + (k / 6) * Math.PI;
      const lx = Math.cos(a) * r, lu = Math.sin(a) * r;
      pts.push([cx + geo.nx * lx + geo.ux * (lu + 4), cz + geo.nz * lx + geo.uz * (lu + 4)]);
    }
    pts.push([rwyNode.x, rwyNode.z], [hold.x, hold.z]);
  }
  const ids = pts.map(() => -1); ids[ids.length - 1] = hold.id;
  setPath(f, buildSmoothPath(pts, ids, 14));
}

function updateGround(ctx: Ctx, f: Flight): void {
  const type = AIRCRAFT[f.fam];
  switch (f.state) {
    case 'landing': {
      // Carrera de aterrizaje sobre la trayectoria de aproximación (que continúa por la pista).
      const decel = 2.8 + f.rev * 1.0;
      f.rev = f.spd > type.taxiSpeed * 2.2 ? 1 : Math.max(0, f.rev - TICK_DT);
      f.spd = Math.max(type.taxiSpeed, f.spd - decel * TICK_DT);
      f.s += f.spd * TICK_DT;
      samplePath(f.path!, f.s, tmp, f.seg); f.seg = tmp.seg; f.x = tmp.x; f.z = tmp.z;
      f.pitch = Math.max(0, f.pitch - TICK_DT * 0.08);
      f.rpm = f.rev > 0 ? 0.8 : 0.25;
      const geo = geoOf(ctx, f);
      const hold = ctx.g.nodes[f.exitNode]!;
      const rwyNode = hold.edges.map((e) => ctx.g.nodes[e.to]!).find((n) => n.kind === 'rwy')!;
      const dR = alongRunway(geo, rwyNode.x, rwyNode.z), dP = alongRunway(geo, f.x, f.z);
      const nearEnd = dP > geo.len - 60;
      // Si la salida está lejos por delante, se abandona la frenada a velocidad de rodaje rápido.
      const expedite = dR - dP > 180 ? type.taxiSpeed * 2.2 : type.taxiSpeed;
      if (f.spd <= expedite + 0.01 || nearEnd || (dR > dP && dR - dP < 40 && f.spd < type.taxiSpeed * 1.8)) {
        f.lights = (f.lights & ~L_LANDING & ~L_STROBE) | L_TAXI;
        f.flaps = 0.4; f.rev = 0;
        buildRollout(ctx, f);
        setState(ctx, f, 'rollout');
      }
      break;
    }
    case 'rollout': {
      const done = follow(f, taxiTarget(f, type.taxiSpeed * 1.6, true), 1.8, 2.8);
      f.rpm = 0.25;
      // La pista queda libre en cuanto el avión (con su envergadura) sale de la franja, no al llegar al punto de espera.
      if (ctx.w.runwayLock[f.runway] === f.id) {
        const g = geoOf(ctx, f); const side = Math.abs((f.x - g.tx) * g.nx + (f.z - g.tz) * g.nz);
        if (side > g.r.width / 2 + type.span / 2 + 8) ctx.w.runwayLock[f.runway] = 0;
      }
      if (done) {
        if (ctx.w.runwayLock[f.runway] === f.id) ctx.w.runwayLock[f.runway] = 0;
        f.path = null; f.spd = 0; f.flaps = 0;
        setState(ctx, f, 'vacated');
      }
      break;
    }
    case 'vacated': {
      f.rpm = 0.2;
      // Sin puesto (90 min) o sin ruta posible hasta él (60 min, p. ej. espera circular de reservas):
      // remolque a parking remoto (pasajeros en autobús, salida cancelada). Nunca bloquea una salida de pista.
      if ((f.stand < 0 && ctx.w.t - f.st > 90) || (f.wait === 'w.path' && ctx.w.t - f.st > 60)) {
        releaseOwned(ctx, f); f.state = 'cancelled'; f.st = ctx.w.t;
        ctx.w.stats.paxDay += f.paxIn; ctx.earn('pax', ctx.w.fees.pax * f.paxIn * 0.3);
        const al = ctx.w.airlines.find((a) => a.id === f.airline); if (al) al.sat = clamp(al.sat - 4, 0, 100);
        ctx.notice(f.stand < 0 ? 'n.remote' : 'n.towed', { cs: f.cs }, 'bad', [f.x, f.z]);
        break;
      }
      if (f.stand < 0) { f.wait = 'w.stand'; break; }
      if (!startTaxiIn(ctx, f)) f.wait = 'w.path';
      break;
    }
    case 'taxiIn': {
      const done = follow(f, taxiTarget(f, type.taxiSpeed), 1, 1.6);
      releasePassed(ctx, f);
      f.rpm = 0.22;
      if (done) {
        const sn = ctx.g.standNode.get(f.stand)!;
        releaseOwned(ctx, f, [sn]);
        f.path = null; f.spd = 0; f.rpm = 0; f.lights = L_NAV | L_LOGO;
        if (f.turn.brd < 1) f.turn = { deb: 0, svc: 0, fuel: type.fuelNeed > 0 ? 0 : 1, brd: 0 };
        if (f.ata > 0) { const k = `tin_${f.fam}`; const v = Math.min(ctx.w.t - f.ata, 180); /* muestra acotada: un remolque o una espera nocturna no deben envenenar la media */ ctx.w.flags[k] = ctx.w.flags[k] === undefined ? v : ctx.w.flags[k]! * 0.8 + v * 0.2; }
        setState(ctx, f, 'turnaround');
        ctx.events.push({ k: 'onstand', id: f.id, x: f.x, z: f.z });
      }
      break;
    }
    case 'pushback': {
      const done = follow(f, 2.2, 0.6, 0.8);
      releasePassed(ctx, f);
      f.rpm = Math.min(0.25, f.rpm + TICK_DT * 0.05);
      f.lights = L_NAV | L_BEACON | L_LOGO;
      if (done) {
        setPath(f, f.next!); f.next = null; f.spd = 0;
        f.lights = L_NAV | L_BEACON | L_TAXI | L_LOGO;
        setState(ctx, f, 'taxiOut');
      }
      break;
    }
    case 'taxiOut': {
      const done = follow(f, taxiTarget(f, type.taxiSpeed), 1, 1.6);
      releasePassed(ctx, f);
      f.rpm = 0.25;
      if (done) {
        releaseOwned(ctx, f, [f.holdNode]);
        f.path = null; f.spd = 0;
        setState(ctx, f, 'holding');
      }
      break;
    }
    case 'holding': {
      f.rpm = 0.2; f.wait = f.cleared.takeoff ? '' : 'w.takeoff';
      // Si la operación se cierra (noche sin balizamiento, toque de queda) vuelve a un puesto a pernoctar.
      if (ctx.w.t - f.st > 50 && !opsCheck(ctx, false, 45).ok) returnToStand(ctx, f);
      // Bloqueado demasiado tiempo por cualquier motivo (viento, niebla, cola): libera el punto de espera.
      else if (!f.cleared.takeoff && ctx.w.t - f.st > 90) returnToStand(ctx, f);
      if (f.state === 'holding' && !f.cleared.takeoff && ctx.w.t - f.st > 150) {
        releaseOwned(ctx, f); f.state = 'cancelled'; f.st = ctx.w.t;
        const al = ctx.w.airlines.find((a) => a.id === f.airline); if (al) al.sat = clamp(al.sat - 4, 0, 100);
        ctx.notice('n.towed', { cs: f.cs }, 'bad', [f.x, f.z]);
      }
      break;
    }
    case 'lineup': {
      const done = follow(f, taxiTarget(f, type.taxiSpeed, true), 1.2, 1.8);
      releasePassed(ctx, f);
      f.lights = L_NAV | L_BEACON | L_STROBE | L_LANDING | L_LOGO;
      if (done) {
        releaseOwned(ctx, f);
        const geo = geoOf(ctx, f);
        const p = buildSmoothPath([[f.x, f.z], [geo.ex, geo.ez], [geo.ex + geo.ux * 6000, geo.ez + geo.uz * 6000]], [-1, -1, -1], 0);
        setPath(f, p); f.spd = 0;
        f.flaps = 0.6;
        setState(ctx, f, 'takeoff');
        ctx.events.push({ k: 'takeoffroll', id: f.id, x: f.x, z: f.z, v: type.mtow });
      }
      break;
    }
    case 'takeoff': {
      const vr = type.approachSpeed * 1.08;
      f.spd = Math.min(vr * 1.3, f.spd + (type.engineKind === 'jet' ? 3.0 : 2.6) * TICK_DT);
      f.rpm = 1;
      f.s += f.spd * TICK_DT;
      samplePath(f.path!, f.s, tmp, f.seg); f.seg = tmp.seg; f.x = tmp.x; f.z = tmp.z;
      if (f.spd >= vr) {
        f.phaseS = f.s; f.atd = ctx.w.t;
        setState(ctx, f, 'climb');
        ctx.events.push({ k: 'liftoff', id: f.id, x: f.x, z: f.z, v: type.mtow });
        onDeparted(ctx, f);
      }
      break;
    }
    default: break;
  }
}

/** Intenta iniciar el rodaje al puesto asignado. */
export function startTaxiIn(ctx: Ctx, f: Flight): boolean {
  const sn = ctx.g.standNode.get(f.stand);
  if (sn === undefined) return false;
  const from = f.exitNode;
  const path = findPathFor(ctx, f, from, sn);
  if (!path) return false;
  if (!reserve(ctx, f, path)) return false;
  const pts = path.map((n) => [ctx.g.nodes[n]!.x, ctx.g.nodes[n]!.z] as [number, number]);
  setPath(f, buildSmoothPath(pts, path, 22));
  f.spd = 0;
  f.lights = L_NAV | L_BEACON | L_TAXI | L_LOGO;
  setState(ctx, f, 'taxiIn');
  return true;
}

export function findPathFor(ctx: Ctx, f: Flight, from: number, to: number, allowRunway = false): number[] | null {
  return findPath(ctx.g, from, to, { blocked: (n) => !ctx.res.isFree(n, f.id), allowRunway, runwayCost: 3 });
}

/** Al despegar: ingresos de pasajeros, puntualidad y satisfacción de aerolínea. */
function onDeparted(ctx: Ctx, f: Flight): void {
  const w = ctx.w;
  w.stats.movementsDay++; w.stats.movementsTotal++;
  const c = w.contracts.find((k) => k.id === f.contract);
  if (c) c.delivered++;
  const paxRev = w.fees.pax * f.boarded * feeMult(ctx, f);
  ctx.earn('pax', paxRev);
  if (f.stand >= 0) w.flags[`rev${f.stand}`] = (w.flags[`rev${f.stand}`] ?? 0) * 0.9 + paxRev + f.spend + w.fees.landing * AIRCRAFT[f.fam].mtow;
  const al = w.airlines.find((a) => a.id === f.airline);
  if (al) al.sat = clamp(al.sat - (f.tankered ? 0.5 : 0) + 0.3, 0, 100);
  w.stats.paxDay += f.boarded; w.stats.paxTotal += f.boarded;
  w.stats.satDay += f.sat * f.boarded; w.stats.satCount += f.boarded;
  w.stats.noiseDay += AIRCRAFT[f.fam].noise * (isNightFlag(ctx) ? 3 : 1);
  rateRotation(ctx, f);
}

/** Valoración arcade de la rotación (1–3 estrellas) y rachas de rotaciones perfectas con bonus. */
function rateRotation(ctx: Ctx, f: Flight): void {
  const w = ctx.w;
  const stars = 1 + (f.ga === 0 ? 1 : 0) + ((f.obDelay ?? 99) <= 15 && f.sat >= 60 ? 1 : 0);
  w.stats.starsDay = (w.stats.starsDay ?? 0) + stars; w.stats.ratedDay = (w.stats.ratedDay ?? 0) + 1;
  let streak = w.flags.streak ?? 0;
  if (stars === 3) streak++; else streak = 0;
  w.flags.streak = streak;
  w.stats.bestStreak = Math.max(w.stats.bestStreak ?? 0, streak);
  let bonus = 0;
  if (stars === 3 && streak >= 2) { bonus = Math.min(streak, 10) * 250 * w.phase; ctx.earn('streak', bonus); }
  ctx.events.push({ k: 'rating', id: f.id, x: f.x, z: f.z, v: stars, s: `${streak}:${Math.round(bonus)}` });
}
function isNightFlag(ctx: Ctx): boolean { return (ctx.w.flags.night ?? 0) > 0; }

export function updateFlightKinematics(ctx: Ctx, f: Flight): void {
  if (f.state === 'approach' || f.state === 'goaround' || f.state === 'climb') updateAir(ctx, f);
  else updateGround(ctx, f);
}

/** Vuelve del punto de espera a un puesto libre; sale al día siguiente (pasajeros reacomodados). */
function returnToStand(ctx: Ctx, f: Flight): void {
  const need = AIRCRAFT[f.fam].standSize;
  const stands = [...ctx.w.layout.stands].sort((a, b) => (a.id === f.stand ? -1 : 0) - (b.id === f.stand ? -1 : 0));
  for (const st of stands) {
    if (st.size < need || standTaken(ctx, st.id, f.id)) continue;
    const sn = ctx.g.standNode.get(st.id); if (sn === undefined) continue;
    const path = findPathFor(ctx, f, f.holdNode, sn); if (!path || !reserve(ctx, f, path)) continue;
    f.stand = st.id; f.exitNode = f.holdNode;
    const pts = path.map((n) => [ctx.g.nodes[n]!.x, ctx.g.nodes[n]!.z] as [number, number]);
    setPath(f, buildSmoothPath(pts, path, 22)); f.spd = 0;
    setState(ctx, f, 'taxiIn');
    f.paxIn = 0; f.deboarded = 0; f.turn = { deb: 1, svc: 1, fuel: 1, brd: 1 };
    const next = (Math.floor(ctx.w.t / 1440) + 1) * 1440 + 7 * 60; f.std = next; f.sat = Math.max(0, f.sat - 25);
    f.cleared.taxi = false; f.cleared.takeoff = false;
    ctx.notice('n.overnight', { cs: f.cs }, 'warn', [f.x, f.z]);
    return;
  }
}
