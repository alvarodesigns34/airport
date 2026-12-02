import { monthOf } from '../world';
import { clamp } from '../../core/math';
import { AIRCRAFT } from '../data/aircraft';
import { AIRLINE_BY_ID } from '../data/airlines';
import { MODULES } from '../data/buildings';
import type { Ctx } from '../ctx';
import { buildSmoothPath, samplePath } from '../ground/path';
import { GAME_MIN_PER_TICK, TICK_DT, type Flight, type Vehicle } from '../types';
import { setState } from './flights';

const DT = GAME_MIN_PER_TICK;

/** Escala en rampa: desembarque → servicio ∥ combustible → embarque → listo. */
export function updateTurnaround(ctx: Ctx, f: Flight): void {
  const w = ctx.w; const type = AIRCRAFT[f.fam]; const T = type.turnaround;
  const stand = w.layout.stands.find((s) => s.id === f.stand);
  const contact = !!stand?.contact && !!w.infra.jet_bridges;
  const ramp = rampFactor(ctx);
  // Estacionamiento
  ctx.earn('parking', (w.fees.parking / 60) * type.standSize * DT);
  if (f.turn.deb < 1) {
    const rate = (f.paxIn > 0 ? f.paxIn / (T * 0.22) : 999) * (contact ? 1.6 : 1) * ramp;
    f.deboarded = Math.min(f.paxIn, f.deboarded + rate * DT);
    f.turn.deb = f.paxIn > 0 ? f.deboarded / f.paxIn : 1;
    if (f.turn.deb >= 1) { f.turn.deb = 1; onDeboarded(ctx, f); }
    return;
  }
  // Con nevada sin plataforma de deshielo, el servicio se alarga (deshielo en el puesto).
  const deice = w.weather.snow > 0.3 ? (w.layout.buildings.some((b) => b.kind === 'deicing_pad') || w.achievements.includes('perk_deicing') ? 1.1 : 1.7) : 1;
  if (f.turn.svc < 1) f.turn.svc = Math.min(1, f.turn.svc + DT / (T * 0.25 * deice) * ramp);
  if (f.turn.fuel < 1) {
    const depot = w.layout.buildings.some((b) => b.kind === 'fuel_depot');
    if (!depot) { f.turn.fuel = 1; f.tankered = true; }
    else {
      const truck = w.vehicles.find((v) => v.kind === 'fuel' && v.target === f.id);
      if (!truck) dispatchFuel(ctx, f);
      else if (truck.task === 'serve') {
        f.turn.fuel = Math.min(1, f.turn.fuel + DT / (T * 0.3 * Math.max(0.3, type.fuelNeed)) * ramp);
        if (f.turn.fuel >= 1) {
          const litres = type.mtow * 90 * type.fuelNeed;
          ctx.earn('fuel', litres * 0.09 * (w.infra.saf_supply ? 1.25 : 1));
          sendHome(ctx, truck);
        }
      }
    }
  }
  if (f.turn.svc < 1 || f.turn.fuel < 1) return;
  if (w.t < f.std - T * 0.55 && f.turn.brd === 0) { f.wait = 'w.boardingTime'; return; }
  f.wait = '';
  if (f.turn.brd < 1) {
    const rate = (f.paxOut > 0 ? f.paxOut / (T * 0.3) : 999) * (contact ? 1.5 : 1) * ramp;
    const can = Math.min(f.pAir, rate * DT);
    f.pAir -= can; f.boarded += can;
    const closing = w.t >= f.std - 3;
    if (f.paxOut === 0 || f.boarded >= f.paxOut - 0.01 || (closing && f.pAir < 0.5)) {
      // Pasajeros que no llegaron a tiempo pierden el vuelo.
      const missed = Math.max(0, f.paxOut - f.boarded);
      if (missed > 0.5) { f.sat -= Math.min(30, missed / Math.max(1, f.paxOut) * 60); w.terminal.landside += 0; }
      f.pArr = f.pChk = f.pAir = 0;
      f.turn.brd = 1;
    } else f.turn.brd = f.paxOut > 0 ? f.boarded / f.paxOut : 1;
  }
  if (f.turn.brd >= 1 && w.t >= f.std - 12) {
    f.boarded = Math.round(f.boarded);
    setState(ctx, f, 'ready');
    ctx.events.push({ k: 'ready', id: f.id, x: f.x, z: f.z });
  }
}

/** Factor de eficiencia de rampa: jefe de rampa y moral. */
function rampFactor(ctx: Ctx): number {
  const ramp = ctx.w.staff.filter((s) => s.role === 'ramp');
  const best = ramp.reduce((m, s) => Math.max(m, s.skill * (0.6 + 0.4 * s.morale)), 0);
  const strike = ctx.w.events.some((e) => e.kind === 'strike' && e.start <= ctx.w.t && e.end > ctx.w.t && e.choice !== 'negotiate');
  // Ventaja de campaña «plantilla estacional»: refuerzo de rampa de junio a septiembre.
  const m = monthOf(ctx.w.t); const seasonal = ctx.w.achievements.includes('perk_seasonal') && m >= 5 && m <= 8 ? 0.12 : 0;
  return (1 + best * 0.06 + seasonal + (ctx.w.achievements.includes('perk_ramp') ? 0.08 : 0)) * (strike ? 0.45 : 1) * (ctx.w.weather.snow > 0.3 ? 0.85 : 1);
}

function onDeboarded(ctx: Ctx, f: Flight): void {
  const w = ctx.w; const n = Math.round(f.paxIn);
  const type = AIRCRAFT[f.fam];
  // Carga: ingresos por tonelada manipulada en la terminal de carga.
  if (type.cargo) { const cargoT = type.mtow * 0.35; const term = w.layout.buildings.some((b) => b.kind === 'cargo_terminal'); ctx.earn('cargo', cargoT * (term ? 160 : 40) * (w.spec.primary === 'cargo' ? 1.5 : 1)); }
  // Internacional (fuselaje ancho / bandera): aduana y equipajes condicionan la satisfacción.
  const international = type.standSize >= 4 || AIRLINE_BY_ID[f.airline]?.kind === 'flag';
  if (international && w.phase >= 4) {
    const cap = w.terminal.modules.customs * MODULES.customs.capacity * 60;
    if (cap < n) { w.stats.satDay += Math.max(0, 70 - (n - cap) / Math.max(1, n) * 60) * n * 0.2; w.stats.satCount += n * 0.2; }
  }
  if (w.phase >= 2 && w.terminal.modules.baggage === 0 && n > 40) { w.stats.satDay += 45 * n * 0.2; w.stats.satCount += n * 0.2; }
  // Conexiones (hub): parte de los pasajeros no sale del aeropuerto y gasta en zona aire.
  const transfer = w.spec.primary === 'hub' || w.spec.secondary === 'hub' ? 0.35 : w.phase >= 5 ? 0.15 : 0;
  if (transfer > 0) ctx.earn('transfer', n * transfer * (6 + w.terminal.modules.dutyfree * 1.5));
  w.stats.paxDay += n; w.stats.paxTotal += n;
  w.terminal.landside += n;
  const al = AIRLINE_BY_ID[f.airline];
  // Gasto en llegadas: restauración breve, alquiler de coches y parking.
  const spend = n * (0.8 + (w.terminal.modules.cafe > 0 ? 1.2 : 0)) * (al?.paxSpend ?? 1);
  ctx.earn('retail', spend);
  ctx.earn('carRental', n * 0.12 * 9);
  ctx.earn('pax', n * w.fees.pax * 0.5); // tasa de seguridad y servicios en llegadas
  ctx.events.push({ k: 'deboarded', id: f.id, x: f.x, z: f.z, v: n });
}

// ─── Terminal ────────────────────────────────────────────────────────────────

/** Flujo de pasajeros de salida (agregado, exacto) y su gasto/satisfacción. */
export function updateTerminal(ctx: Ctx): void {
  const w = ctx.w; const m = w.terminal.modules;
  const active = w.flights.filter((f) => f.paxOut > 0 && f.turn.brd < 1 && f.state !== 'done' && f.state !== 'cancelled' && f.state !== 'diverted' && w.t > f.std - 160)
    .sort((a, b) => a.std - b.std);
  // Llegada al aeropuerto
  for (const f of active) {
    const frac = clamp((w.t - (f.std - 150)) / 105, 0, 1);
    const target = f.paxOut * frac;
    if (target > f.pArr) { const n = target - f.pArr; f.pArr = target; ctx.earn('parking_car', n * 0.45 * 6); }
  }
  // Facturación
  const strikeF = w.events.some((e) => e.kind === 'strike' && e.start <= w.t && e.end > w.t && e.choice !== 'negotiate') ? 0.5 : 1;
  let chkCap = m.checkin * MODULES.checkin.capacity * DT * strikeF;
  let queue = 0;
  for (const f of active) {
    const waiting = f.pArr - f.pChk;
    const n = Math.min(waiting, chkCap); f.pChk += n; chkCap -= n; queue += waiting - n;
  }
  w.terminal.checkinQ = queue;
  // Seguridad (fase 2+)
  const hasSec = m.security > 0;
  let secCap = m.security * MODULES.security.capacity * DT * strikeF;
  let secQ = 0;
  for (const f of active) {
    const pendingAir = f.pChk - (f.pAir + f.boarded);
    if (pendingAir <= 0) continue;
    const n = hasSec ? Math.min(pendingAir, secCap) : pendingAir;
    if (hasSec) secCap -= n;
    f.pAir += n; secQ += pendingAir - n;
  }
  w.terminal.securityQ = secQ;
  // Zona aire: ocupación, comercio y satisfacción
  let lounge = 0; for (const f of active) lounge += f.pAir;
  w.terminal.lounge = lounge;
  const seats = m.seats * MODULES.seats.capacity + m.lounge * MODULES.lounge.capacity;
  const crowd = lounge > seats ? (lounge - seats) / Math.max(1, lounge) : 0;
  const cafeCap = m.cafe * 45, shopCap = m.shop * 60, dfCap = m.dutyfree * 90, wcCap = m.wc * 60;
  const cafeShare = lounge > 0 ? Math.min(1, cafeCap / lounge) : 1;
  const shopShare = lounge > 0 ? Math.min(1, shopCap / lounge) : 1;
  const dfShare = lounge > 0 ? Math.min(1, dfCap / lounge) : 1;
  const wcShare = lounge > 0 ? Math.min(1, wcCap / lounge) : 1;
  const specMult = w.spec.primary === 'premium' ? 1.5 : w.spec.primary === 'lowcost' ? 0.75 : 1;
  w.terminal.cleanliness = clamp(w.terminal.cleanliness - DT * lounge * 0.00002 + DT * 0.01 * (1 + m.wc * 0.1), 0.2, 1);
  for (const f of active) {
    const al = AIRLINE_BY_ID[f.airline]; const spendMult = (al?.paxSpend ?? 1) * specMult;
    const waitPen = (f.pArr - f.pChk) / Math.max(1, f.paxOut) * 0.25 + (f.pChk - f.pAir - f.boarded) / Math.max(1, f.paxOut) * 0.2;
    const amenities = (1 - cafeShare) * 0.03 + (1 - wcShare) * 0.05 + crowd * 0.06 + (1 - w.terminal.cleanliness) * 0.03;
    f.sat = clamp(f.sat - (waitPen + amenities) * DT * 3 + (f.pAir > 0 ? (cafeShare * 0.5 + shopShare * 0.5) * 0.012 * DT * 3 : 0), 0, 100);
    if (f.pAir > 0) {
      const perPaxMin = (0.09 * cafeShare + 0.12 * shopShare * (m.shop > 0 ? 1 : 0) + 0.12 * dfShare * (m.dutyfree > 0 ? 1 : 0)) * spendMult;
      const v = f.pAir * perPaxMin * DT * (0.6 + f.sat / 200);
      f.spend += v; ctx.earn('retail', v);
    }
  }
  // Salida de pasajeros de llegadas (zona tierra) a ritmo constante
  w.terminal.landside = Math.max(0, w.terminal.landside - DT * Math.max(4, w.terminal.landside * 0.08));
}

// ─── Vehículos ───────────────────────────────────────────────────────────────

function depotOf(ctx: Ctx): [number, number, number] | null {
  const b = ctx.w.layout.buildings.find((x) => x.kind === 'fuel_depot');
  return b ? [b.x, b.z - b.d / 2 - 6, Math.PI] : null;
}

export function ensureFleet(ctx: Ctx): void {
  ensurePlows(ctx);
  const w = ctx.w; const home = depotOf(ctx);
  const trucks = w.vehicles.filter((v) => v.kind === 'fuel');
  if (!home) { w.vehicles = w.vehicles.filter((v) => v.kind !== 'fuel'); return; }
  const want = 2 + Math.max(0, w.phase - 1);
  for (let i = trucks.length; i < want; i++) {
    const id = (w.flags.nextVeh = (w.flags.nextVeh ?? 1000) + 1);
    w.vehicles.push({ id, kind: 'fuel', x: home[0] + i * 7 - 7, z: home[1], hdg: home[2], spd: 0, path: null, s: 0, seg: 0, task: 'idle', target: -1, home: [home[0] + i * 7 - 7, home[1], home[2]], attached: -1, lights: 0 });
  }
}

function servicePoint(_ctx: Ctx, f: Flight): [number, number] {
  const type = AIRCRAFT[f.fam];
  const sx = Math.sin(f.hdg), sz = Math.cos(f.hdg);
  // Lado derecho del avión, a la altura del ala.
  const rx = -sz, rz = sx;
  return [f.x + rx * (type.span * 0.32 + 4) - sx * type.length * 0.05, f.z + rz * (type.span * 0.32 + 4) - sz * type.length * 0.05];
}

function routeVehicle(v: Vehicle, tx: number, tz: number, via?: [number, number]): void {
  const pts: Array<[number, number]> = [[v.x, v.z]];
  if (via) pts.push(via);
  pts.push([tx, tz]);
  v.path = buildSmoothPath(pts, pts.map(() => -1), 12); v.s = 0; v.seg = 0;
}

function dispatchFuel(ctx: Ctx, f: Flight): void {
  const v = ctx.w.vehicles.find((x) => x.kind === 'fuel' && x.task === 'idle');
  if (!v) { f.wait = 'w.fuelTruck'; return; }
  const [tx, tz] = servicePoint(ctx, f);
  v.task = 'go'; v.target = f.id; v.lights = 1;
  routeVehicle(v, tx, tz, [(v.x + tx) / 2, Math.max(v.z, tz) + 0]);
}

function sendHome(_ctx: Ctx, v: Vehicle): void {
  v.task = 'return'; v.target = -1; routeVehicle(v, v.home[0], v.home[1]);
}

const vtmp = { x: 0, z: 0, heading: 0, seg: 0 };
export function updateVehicles(ctx: Ctx): void {
  for (const v of ctx.w.vehicles) {
    if (!v.path) continue;
    const remaining = v.path.length - v.s;
    const want = Math.min(9, Math.sqrt(2 * 2.5 * remaining) + 0.3);
    v.spd = v.spd < want ? Math.min(want, v.spd + 2.5 * TICK_DT) : want;
    v.s = Math.min(v.path.length, v.s + v.spd * TICK_DT);
    samplePath(v.path, v.s, vtmp, v.seg); v.seg = vtmp.seg; v.x = vtmp.x; v.z = vtmp.z; v.hdg = vtmp.heading;
    if (v.s >= v.path.length - 0.05) {
      v.path = null; v.spd = 0;
      if (v.task === 'go') {
        const f = ctx.w.flights.find((x) => x.id === v.target);
        if (f && f.state === 'turnaround') { v.task = 'serve'; v.hdg = f.hdg; }
        else sendHome(ctx, v);
      } else if (v.task === 'return') { v.task = 'idle'; v.lights = 0; v.hdg = v.home[2]; }
      else if (v.task === 'plow') { ctx.w.weather.snowCover = Math.max(0, ctx.w.weather.snowCover - 0.35); sendHome(ctx, v); }
    }
  }
  // Camiones asignados a vuelos que ya no están en escala vuelven a casa.
  for (const v of ctx.w.vehicles) {
    if (v.kind === 'fuel' && (v.task === 'serve' || v.task === 'go') && v.target >= 0) {
      const f = ctx.w.flights.find((x) => x.id === v.target);
      if (!f || f.state !== 'turnaround') sendHome(ctx, v);
    }
  }
}

/** Quitanieves: la base de vehículos de tierra aporta 2; limpian la pista cuando hay nieve. */
function ensurePlows(ctx: Ctx): void {
  const w = ctx.w; const base = w.layout.buildings.find((b) => b.kind === 'ground_depot');
  const plows = w.vehicles.filter((v) => v.kind === 'snow');
  if (!base) { if (plows.length) w.vehicles = w.vehicles.filter((v) => v.kind !== 'snow'); return; }
  for (let i = plows.length; i < 2; i++) {
    const id = (w.flags.nextVeh = (w.flags.nextVeh ?? 1000) + 1);
    const hx = base.x + i * 8 - 4, hz = base.z - base.d / 2 - 6;
    w.vehicles.push({ id, kind: 'snow', x: hx, z: hz, hdg: Math.PI, spd: 0, path: null, s: 0, seg: 0, task: 'idle', target: -1, home: [hx, hz, Math.PI], attached: -1, lights: 0 });
  }
  // Salida a limpiar cuando la pista está libre y acumula nieve
  const r = w.layout.runways[0]!;
  for (const v of w.vehicles) {
    if (v.kind !== 'snow' || v.task !== 'idle' || w.weather.snowCover < 0.2) continue;
    if (w.runwayLock[r.id]) continue;
    v.task = 'plow'; v.lights = 1;
    const side = v.id % 2 ? 6 : -6;
    routeVehicle(v, r.bx, r.bz + side, [r.ax, r.az + side]);
  }
}
