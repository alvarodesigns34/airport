import type { BuildCmd } from '../sim/build';
import type { SimEvent } from '../sim/ctx';
import type { Layout } from '../sim/layout';
import { A_STRIDE, P_STRIDE, V_STRIDE, type Command, type FromWorker, type SaveSummary, type ToWorker } from '../sim/protocol';
import type { ScenarioId } from '../sim/data/scenarios';
import type { UiState } from '../sim/uistate';

export interface CmdResult { ok: boolean; reason?: string; warn?: string; cost?: number; segs?: Array<{ ok: boolean }>; stand?: unknown }

export interface Snapshot { f32: Float32Array; buf: ArrayBuffer; nA: number; nV: number; nP: number; at: number; t: number; aIndex: Map<number, number>; vIndex: Map<number, number>; pIndex: Map<number, number> }

/** Puente con el worker de simulación: comandos, estado de UI, snapshots e interpolación. */
export class GameClient {
  worker: Worker;
  ui: UiState | null = null;
  layout: Layout | null = null;
  scenario: ScenarioId | null = null;
  prev: Snapshot | null = null;
  curr: Snapshot | null = null;
  speed = 1;
  simMs = 0;
  private req = 1;
  private pending = new Map<number, (r: CmdResult) => void>();
  private saves = new Map<number, { res: (d: { data: string; summary: SaveSummary }) => void; rej: (e: Error) => void }>();
  /** Error al cargar una partida (la simulación anterior sigue activa). */
  onLoadFailed: ((msg: string) => void) | null = null;
  private uiSubs = new Set<(u: UiState) => void>();
  layoutSubs = new Set<(l: Layout) => void>();
  eventSubs = new Set<(e: SimEvent[]) => void>();
  onReady: (() => void) | null = null;
  onError: ((msg: string) => void) | null = null;

  constructor() {
    this.worker = new Worker(new URL('../sim/worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => this.handle(e.data);
    this.worker.onerror = (e) => this.onError?.(`worker: ${e.message}`);
  }

  private send(m: ToWorker, transfer: Transferable[] = []): void { this.worker.postMessage(m, transfer); }

  private handle(m: FromWorker): void {
    switch (m.type) {
      case 'ready': this.layout = m.layout as Layout; this.scenario = m.scenario; for (const s of this.layoutSubs) s(this.layout); this.onReady?.(); break;
      case 'layout': this.layout = m.layout as Layout; for (const s of this.layoutSubs) s(this.layout); break;
      case 'ui': this.ui = m.ui; for (const s of this.uiSubs) s(m.ui); break;
      case 'events': for (const s of this.eventSubs) s(m.events); break;
      case 'snapshot': this.onSnapshot(m.buf, m.nA, m.nV, m.nP, m.t); break;
      case 'result': { const cb = this.pending.get(m.req); if (cb) { this.pending.delete(m.req); cb(m); } break; }
      case 'saved': { const cb = this.saves.get(m.req); if (cb) { this.saves.delete(m.req); cb.res(m); } break; }
      case 'saveFailed': { const cb = this.saves.get(m.req); if (cb) { this.saves.delete(m.req); cb.rej(new Error(m.message)); } break; }
      case 'loadFailed': this.onLoadFailed?.(m.message); break;
      case 'perf': this.simMs = m.simMs; break;
      case 'error': this.onError?.(m.message); break;
    }
  }

  private onSnapshot(buf: ArrayBuffer, nA: number, nV: number, nP: number, t: number): void {
    const f32 = new Float32Array(buf);
    const aIndex = new Map<number, number>(), vIndex = new Map<number, number>(), pIndex = new Map<number, number>();
    let o = 0;
    for (let i = 0; i < nA; i++) { aIndex.set(f32[o]!, o); o += A_STRIDE; }
    for (let i = 0; i < nV; i++) { vIndex.set(f32[o]!, o); o += V_STRIDE; }
    for (let i = 0; i < nP; i++) { pIndex.set(f32[o]!, o); o += P_STRIDE; }
    const snap: Snapshot = { f32, buf, nA, nV, nP, at: performance.now(), t, aIndex, vIndex, pIndex };
    if (this.prev) this.send({ type: 'recycle', buf: this.prev.buf }, [this.prev.buf]);
    this.prev = this.curr; this.curr = snap;
  }

  /** Factor de interpolación entre los dos últimos snapshots. */
  alpha(now: number): number {
    if (!this.prev || !this.curr) return 1;
    const span = Math.max(1, this.curr.at - this.prev.at);
    return Math.min(1.25, Math.max(0, (now - this.curr.at) / span));
  }

  subscribe(fn: (u: UiState) => void): () => void { this.uiSubs.add(fn); if (this.ui) fn(this.ui); return () => this.uiSubs.delete(fn); }

  newGame(scenario: ScenarioId, seed: number, mode: 'campaign' | 'sandbox', perks: string[] = []): void { this.send({ type: 'new', scenario, seed, mode, perks }); }
  load(data: string): void { this.send({ type: 'load', data }); }
  setSpeed(s: number): void { this.speed = s; this.send({ type: 'speed', speed: s }); }
  pause(p: boolean): void { this.send({ type: 'pause', paused: p }); }
  command(cmd: Command): Promise<CmdResult> {
    const req = this.req++;
    return new Promise((res) => { this.pending.set(req, res); this.send({ type: 'cmd', cmd, req }); });
  }
  validate(cmd: BuildCmd): Promise<CmdResult> {
    const req = this.req++;
    return new Promise((res) => { this.pending.set(req, res); this.send({ type: 'validate', cmd, req }); });
  }
  save(): Promise<{ data: string; summary: SaveSummary }> {
    const req = this.req++;
    return new Promise((res, rej) => { this.saves.set(req, { res, rej }); this.send({ type: 'save', req }); });
  }
  terminate(): void { this.worker.terminate(); }
}
