import type { AircraftFamily } from './data/aircraft';
import type { InfraId, TerminalModule } from './data/buildings';
import type { ScenarioId } from './data/scenarios';
import type { PathData } from './ground/path';
import type { Layout } from './layout';

export const TICK_DT = 0.1;            // segundos "visuales" por tick
export const GAME_MIN_PER_TICK = 0.05; // a x1: 1 s real = 30 s de juego (día de 48 min)
/** Convierte segundos visuales (reales a x1) en minutos de juego. */
export const visToGameMin = (s: number): number => s * (GAME_MIN_PER_TICK / TICK_DT);
export const DAY_MIN = 1440;

export type FlightState =
  | 'scheduled' | 'holdingStack' | 'approach' | 'goaround' | 'landing' | 'rollout' | 'vacated' | 'taxiIn'
  | 'turnaround' | 'ready' | 'pushback' | 'taxiOut' | 'holding' | 'lineup' | 'takeoff' | 'climb'
  | 'done' | 'diverted' | 'cancelled';

export interface Turn { deb: number; svc: number; fuel: number; brd: number }

export interface Flight {
  id: number;
  cs: string;               // indicativo (p. ej. VT1204)
  airline: string;
  fam: AircraftFamily;
  contract: number;
  sta: number; std: number; // horas programadas (min absolutos de juego)
  ata: number; atd: number;
  state: FlightState;
  st: number;               // instante de entrada en el estado
  stand: number;
  paxIn: number; paxOut: number; deboarded: number; boarded: number;
  pArr: number; pChk: number; pAir: number; spend: number; // pax de salida: llegados, facturados, en zona aire; gasto acumulado
  turn: Turn;
  fuelVeh: number;
  cleared: { land: boolean; taxi: boolean; takeoff: boolean };
  runway: number; dir: 0 | 1; exitNode: number; holdNode: number;
  x: number; y: number; z: number; hdg: number; pitch: number; roll: number; spd: number;
  gear: number; flaps: number; rpm: number; rev: number; lights: number;
  path: PathData | null; s: number; seg: number; reverse: boolean; next: PathData | null;
  phaseS: number;           // s de referencia (toma de contacto, inicio de carrera...)
  owned: number[];
  ga: number;
  sat: number;              // satisfacción acumulada de sus pasajeros (0..100)
  wait: string;             // motivo de espera (clave i18n) para UI
  tankered: boolean;
  emergency: '' | 'medical' | 'engine' | 'bird';
  obDelay?: number;         // retraso en calzos fuera (min)
}

export interface Contract {
  id: number;
  airline: string;
  fam: AircraftFamily;
  perDay: number;
  feeMult: number;          // descuento/recargo pactado sobre tasas
  days: number;             // duración restante (días); -1 indefinido
  minStand: number;
  accepted: boolean;
  offerExpires: number;     // día en que caduca la oferta
  delivered: number;        // vuelos cumplidos en total
  dayFlights: number;       // vuelos programados hoy
  dayOnTime: number;
  reason: string;           // por qué ofrece el contrato (legible)
}

export interface AirlineState { id: string; sat: number; active: boolean; warned: number; flightsToday: number; leftDay: number }

export interface Weather {
  windFrom: number; windKt: number; gustKt: number;
  vis: number;              // visibilidad (m)
  rain: number;             // 0..1
  snow: number;             // 0..1
  storm: number;            // 0..1 (rayos)
  sand: number;             // 0..1
  cloud: number;            // 0..1
  temp: number;             // ºC
  snowCover: number;        // nieve acumulada en pista 0..1
  front: Front | null;
  forecast: Front[];
}
export interface Front { kind: 'rain' | 'fog' | 'snow' | 'storm' | 'sand' | 'wind' | 'clear'; start: number; end: number; intensity: number; windFrom: number }

export interface Vehicle {
  id: number; kind: VehicleKind; x: number; z: number; hdg: number; spd: number;
  path: PathData | null; s: number; seg: number; task: string; target: number; home: [number, number, number]; attached: number; lights: number;
}
export type VehicleKind = 'fuel' | 'tug' | 'stairs' | 'baggage' | 'catering' | 'bus' | 'fire' | 'snow' | 'followme' | 'deice' | 'car';

export interface Staff { id: number; role: StaffRole; name: string; skill: number; salary: number; morale: number; hiredDay: number }
export type StaffRole = 'tower' | 'ground' | 'ramp' | 'commercial';

export interface Policy {
  separation: 'safe' | 'balanced' | 'tight';
  priority: 'punctuality' | 'fuel' | 'noise';
  standPref: 'nearest' | 'airline' | 'exact';
  rampPriority: 'punctuality' | 'cost';
}

export interface Fees { landing: number; pax: number; parking: number }

export interface Ledger { income: Record<string, number>; expense: Record<string, number> }

export interface Objective { id: string; kind: 'tutorial' | 'phase' | 'scenario' | 'daily'; done: boolean; progress: number; target: number; reward: number }

export interface Notice { id: number; t: number; key: string; args: Record<string, string | number>; level: 'info' | 'good' | 'warn' | 'bad'; focus?: [number, number] }

export interface GameEvent {
  id: number; kind: EventKind; start: number; end: number; cause: string; causeArgs: Record<string, string | number>;
  choice: string | null; options: string[]; data: Record<string, number | string>;
}
export type EventKind = 'medical' | 'birdstrike' | 'engine' | 'strike' | 'inspection' | 'festival' | 'fuelcrisis' | 'bankruptcy' | 'blackout' | 'noise' | 'vip';

export interface Rival { name: string; share: number; fees: number; quality: number; cash: number; lastMove: string }

export interface Spec { primary: SpecId | null; secondary: SpecId | null }
export type SpecId = 'hub' | 'cargo' | 'lowcost' | 'premium' | 'green';

export interface TerminalState { modules: Record<TerminalModule, number>; checkinQ: number; securityQ: number; customsQ: number; lounge: number; landside: number; cleanliness: number }

export interface Stats {
  day: number; paxDay: number; paxYesterday: number; movementsDay: number; onTimeDay: number; lateDay: number; goAroundsDay: number;
  paxTotal: number; movementsTotal: number; satDay: number; satCount: number; history: DayReport[]; noiseDay: number; incidentsDay: number;
  starsDay?: number; ratedDay?: number; bestStreak?: number;
}
export interface DayReport { day: number; pax: number; movements: number; onTime: number; income: number; expense: number; sat: number; rep: number; goArounds: number; stars?: number }

export interface World {
  version: number;
  seed: number;
  rng: [number, number, number, number];
  scenario: ScenarioId;
  mode: 'campaign' | 'sandbox';
  t: number;                     // minutos de juego absolutos
  tick: number;
  money: number;
  reputation: number;
  phase: number;
  layout: Layout;
  infra: Partial<Record<InfraId, boolean>>;
  flights: Flight[];
  nextFlightId: number;
  contracts: Contract[];
  airlines: AirlineState[];
  vehicles: Vehicle[];
  staff: Staff[];
  policy: Policy;
  fees: Fees;
  weather: Weather;
  terminal: TerminalState;
  ledgerToday: Ledger;
  stats: Stats;
  objectives: Objective[];
  notices: Notice[];
  nextNoticeId: number;
  events: GameEvent[];
  nextEventId: number;
  rival: Rival;
  spec: Spec;
  runwayLock: Record<number, number>; // id pista → id vuelo (0 libre)
  runwayClosedUntil: number;
  loans: Array<{ id: number; amount: number; rate: number; daysLeft: number }>;
  achievements: string[];
  flags: Record<string, number>;
  sandbox: { infiniteMoney: boolean; events: boolean };
}
