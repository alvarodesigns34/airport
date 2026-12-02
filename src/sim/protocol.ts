import type { BuildCmd } from './build';
import type { SimEvent } from './ctx';
import type { StaffRole, Policy, Fees, SpecId } from './types';
import type { ScenarioId } from './data/scenarios';
import type { UiState } from './uistate';

export type Command =
  | { t: 'clearLanding'; id: number }
  | { t: 'assignStand'; id: number; stand: number }
  | { t: 'clearTaxi'; id: number }
  | { t: 'clearTakeoff'; id: number }
  | { t: 'goAround'; id: number }
  | { t: 'divert'; id: number }
  | { t: 'priority'; id: number }
  | { t: 'build'; cmd: BuildCmd }
  | { t: 'undo' } | { t: 'redo' }
  | { t: 'acceptContract'; id: number } | { t: 'declineContract'; id: number } | { t: 'cancelContract'; id: number }
  | { t: 'hire'; role: StaffRole; skill: number } | { t: 'fire'; id: number }
  | { t: 'policy'; policy: Partial<Policy> }
  | { t: 'fees'; fees: Partial<Fees> }
  | { t: 'loan'; size: 0 | 1 | 2 } | { t: 'repay'; id: number }
  | { t: 'advancePhase' }
  | { t: 'spec'; spec: SpecId; slot: 'primary' | 'secondary' }
  | { t: 'eventChoice'; id: number; choice: string }
  | { t: 'sandbox'; infiniteMoney?: boolean; events?: boolean; phase?: number }
  | { t: 'autopilot'; on: boolean };

/** Mensajes principal → worker */
export type ToWorker =
  | { type: 'new'; scenario: ScenarioId; seed: number; mode: 'campaign' | 'sandbox'; perks?: string[] }
  | { type: 'load'; data: string }
  | { type: 'speed'; speed: number }
  | { type: 'cmd'; cmd: Command; req: number }
  | { type: 'validate'; cmd: BuildCmd; req: number }
  | { type: 'save'; req: number }
  | { type: 'recycle'; buf: ArrayBuffer }
  | { type: 'pause'; paused: boolean };

/** Mensajes worker → principal */
export type FromWorker =
  | { type: 'ready'; layout: unknown; scenario: ScenarioId }
  | { type: 'snapshot'; buf: ArrayBuffer; nA: number; nV: number; nP: number; t: number; tick: number }
  | { type: 'ui'; ui: UiState }
  | { type: 'layout'; layout: unknown }
  | { type: 'events'; events: SimEvent[] }
  | { type: 'result'; req: number; ok: boolean; reason?: string; warn?: string; cost?: number; segs?: Array<{ ok: boolean }>; stand?: unknown }
  | { type: 'saved'; req: number; data: string; summary: SaveSummary }
  | { type: 'perf'; simMs: number; ticks: number }
  | { type: 'saveFailed'; req: number; message: string }
  | { type: 'loadFailed'; message: string }
  | { type: 'error'; message: string };

export interface SaveSummary { scenario: ScenarioId; day: number; money: number; phase: number; reputation: number; mode: string }

/** Disposición del snapshot binario. */
export const A_STRIDE = 17; // id, fam, airline, x, y, z, hdg, pitch, roll, gear, flaps, rpm, rev, lights, state, spd, reverse
export const V_STRIDE = 8;  // id, kind, x, z, hdg, lights, spd, attached
export const P_STRIDE = 5;  // id, x, z, hdg, kind
