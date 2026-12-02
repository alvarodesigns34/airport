import { Rng } from '../core/rng';
import { AIRLINES } from './data/airlines';
import { BUILDINGS, MODULES, type TerminalModule } from './data/buildings';
import { SCENARIOS, type ScenarioId } from './data/scenarios';
import type { Layout } from './layout';
import type { World } from './types';

export const SAVE_VERSION = 1;

/** Layout inicial de fase 1, común a todos los escenarios (el relieve los diferencia). */
export function initialLayout(): Layout {
  const L: Layout = { runways: [], taxiways: [], stands: [], buildings: [], nextId: 1 };
  const id = () => L.nextId++;
  L.runways.push({ id: id(), ax: -650, az: 0, bx: 650, bz: 0, width: 23, name: ['09', '27'] });
  // Conector central a plataforma y calle de plataforma.
  L.taxiways.push({ id: id(), ax: 0, az: 0, bx: 0, bz: 120 });
  L.taxiways.push({ id: id(), ax: -90, az: 120, bx: 90, bz: 120 });
  L.stands.push({ id: id(), name: '1', x: -40, z: 160, heading: 0, size: 2, contact: false, lx: -40, lz: 120 });
  L.stands.push({ id: id(), name: '2', x: 40, z: 160, heading: 0, size: 2, contact: false, lx: 40, lz: 120 });
  const tw = BUILDINGS.terminal;
  L.buildings.push({ id: id(), kind: 'terminal', x: 0, z: 215, rot: 0, w: tw.w, d: tw.d, modules: { checkin: 2, seats: 3, cafe: 1, wc: 1, gate: 2 } });
  L.buildings.push({ id: id(), kind: 'tower', x: -160, z: 215, rot: 0, w: BUILDINGS.tower.w, d: BUILDINGS.tower.d });
  L.buildings.push({ id: id(), kind: 'hangar', x: -200, z: 150, rot: 0, w: BUILDINGS.hangar.w, d: BUILDINGS.hangar.d });
  L.buildings.push({ id: id(), kind: 'car_park', x: 0, z: 290, rot: 0, w: BUILDINGS.car_park.w, d: BUILDINGS.car_park.d });
  return L;
}

export function emptyModules(): Record<TerminalModule, number> {
  return Object.fromEntries(Object.keys(MODULES).map((k) => [k, 0])) as Record<TerminalModule, number>;
}

export function createWorld(scenario: ScenarioId, seed: number, mode: 'campaign' | 'sandbox' = 'campaign'): World {
  const sc = SCENARIOS[scenario];
  const rng = new Rng(seed);
  const layout = initialLayout();
  const modules = emptyModules();
  for (const b of layout.buildings) if (b.kind === 'terminal' && b.modules) for (const [k, v] of Object.entries(b.modules)) modules[k as TerminalModule] += v ?? 0;
  const startDay = Math.round(sc.startMonth * 30.4);
  const w: World = {
    version: SAVE_VERSION,
    seed,
    rng: rng.s,
    scenario,
    mode,
    t: startDay * 1440 + 6 * 60 + 30,
    tick: 0,
    money: sc.startMoney,
    reputation: 50,
    phase: 1,
    layout,
    infra: {},
    flights: [],
    nextFlightId: 1,
    contracts: [],
    airlines: AIRLINES.map((a) => ({ id: a.id, sat: 60, active: a.phase <= 1, warned: 0, flightsToday: 0, leftDay: -1 })),
    vehicles: [],
    staff: [],
    policy: { separation: 'balanced', priority: 'punctuality', standPref: 'nearest', rampPriority: 'punctuality' },
    fees: { landing: 25, pax: 32, parking: 40 },
    weather: { windFrom: sc.climate.windFrom, windKt: sc.climate.windKt, gustKt: 0, vis: 9999, rain: 0, snow: 0, storm: 0, sand: 0, cloud: 0.3, temp: 15, snowCover: 0, front: null, forecast: [] },
    terminal: { modules, checkinQ: 0, securityQ: 0, customsQ: 0, lounge: 0, landside: 0, cleanliness: 1 },
    ledgerToday: { income: {}, expense: {} },
    stats: { day: startDay, paxDay: 0, paxYesterday: 0, movementsDay: 0, onTimeDay: 0, lateDay: 0, goAroundsDay: 0, paxTotal: 0, movementsTotal: 0, satDay: 0, satCount: 0, history: [], noiseDay: 0, incidentsDay: 0 },
    objectives: [],
    notices: [],
    nextNoticeId: 1,
    events: [],
    nextEventId: 1,
    rival: { name: sc.rival.name, share: 0.5, fees: 1, quality: 50 * sc.rival.strength, cash: 1e6, lastMove: '' },
    spec: { primary: null, secondary: null },
    runwayLock: {},
    runwayClosedUntil: 0,
    loans: [],
    achievements: [],
    flags: {},
    sandbox: { infiniteMoney: false, events: true },
  };
  for (const r of layout.runways) w.runwayLock[r.id] = 0;
  return w;
}

export const dayOf = (t: number): number => Math.floor(t / 1440);
export const minuteOfDay = (t: number): number => ((t % 1440) + 1440) % 1440;
export const monthOf = (t: number): number => Math.floor((dayOf(t) % 365) / 30.42) % 12;

/** Salida y puesta de sol (min del día) según latitud y día del año. */
export function sunTimes(latitude: number, t: number): { rise: number; set: number } {
  const doy = dayOf(t) % 365;
  const decl = -23.44 * Math.cos((2 * Math.PI / 365) * (doy + 10)) * Math.PI / 180;
  const lat = latitude * Math.PI / 180;
  const cosH = Math.max(-1, Math.min(1, -Math.tan(lat) * Math.tan(decl)));
  const H = Math.acos(cosH) * 180 / Math.PI; // grados
  const half = H * 4; // minutos
  return { rise: 720 - half, set: 720 + half };
}

export function isNight(w: World, t = w.t): boolean {
  const sc = SCENARIOS[w.scenario];
  const { rise, set } = sunTimes(sc.climate.latitude, t);
  const m = minuteOfDay(t);
  return m < rise - 20 || m > set + 20;
}
