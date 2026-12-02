import type { AircraftFamily } from './data/aircraft';
import type { InfraId, TerminalModule } from './data/buildings';
import type { ScenarioId } from './data/scenarios';
import type { Contract, DayReport, Fees, FlightState, Front, GameEvent, Notice, Objective, Policy, Rival, Spec, Staff } from './types';

export interface UiFlight {
  id: number; cs: string; airline: string; fam: AircraftFamily; state: FlightState;
  sta: number; std: number; dist: number; cleared: { land: boolean; taxi: boolean; takeoff: boolean };
  stand: number; standName: string; wait: string; turn: [number, number, number, number];
  paxIn: number; paxOut: number; boarded: number; ga: number; emergency: string; x: number; z: number; tankered: boolean;
}

export interface UiStand { id: number; name: string; size: number; x: number; z: number; heading: number; busy: number; contact: boolean; revenue: number }

export interface UiState {
  t: number; day: number; money: number; reputation: number; phase: number; phaseReady: boolean; scenario: ScenarioId; mode: string;
  night: boolean; sun: { rise: number; set: number };
  weather: { windFrom: number; windKt: number; gustKt: number; vis: number; rain: number; snow: number; storm: number; sand: number; temp: number; cloud: number; snowCover: number; front: string; forecast: Front[] };
  runway: { name: string; dir: 0 | 1; lockCs: string; closedUntil: number; len: number };
  flights: UiFlight[];
  stands: UiStand[];
  contracts: Contract[];
  objectives: Objective[];
  notices: Notice[];
  terminal: { modules: Record<TerminalModule, number>; checkinQ: number; securityQ: number; lounge: number; seats: number; landside: number; cleanliness: number };
  staff: Staff[]; policy: Policy; fees: Fees;
  loans: Array<{ id: number; amount: number; rate: number; daysLeft: number }>;
  ledger: { income: Record<string, number>; expense: Record<string, number> };
  history: DayReport[];
  rival: Rival;
  events: GameEvent[];
  spec: Spec;
  infra: Partial<Record<InfraId, boolean>>;
  stats: { paxDay: number; paxYesterday: number; movementsDay: number; onTimeDay: number; lateDay: number; goAroundsDay: number; paxTotal: number; sat: number };
  airlines: Array<{ id: string; sat: number; active: boolean; warned: number }>;
  canUndo: boolean; canRedo: boolean;
  upkeep: number;
  achievements: string[];
  sandbox: { infiniteMoney: boolean; events: boolean };
  curfew: boolean;
  capacity: { slots: number; used: number; sep: number };
  streak: number; bestStreak: number;
}
