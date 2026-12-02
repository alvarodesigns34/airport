import { useEffect, useState } from 'preact/hooks';

/** Almacén reactivo mínimo para estado de UI. */
export class Store<T extends object> {
  private subs = new Set<(v: T) => void>();
  constructor(public v: T) {}
  get(): T { return this.v; }
  set(patch: Partial<T>): void { this.v = { ...this.v, ...patch }; for (const s of this.subs) s(this.v); }
  subscribe(fn: (v: T) => void): () => void { this.subs.add(fn); return () => this.subs.delete(fn); }
}

export function useStore<T extends object>(s: Store<T>): T {
  const [v, setV] = useState(s.get());
  useEffect(() => s.subscribe(setV), [s]);
  return v;
}

export function useExternal<T>(subscribe: (fn: (v: T) => void) => () => void, initial: T): T {
  const [v, setV] = useState<T>(initial);
  useEffect(() => subscribe(setV), [subscribe]);
  return v;
}

export type Mode = 'play' | 'build';
export type BuildTool = { kind: 'taxiway' } | { kind: 'stand'; size: 1 | 2 | 3 | 4 } | { kind: 'building'; building: string } | { kind: 'demolish' } | null;
export type Panel = null | 'build' | 'terminal' | 'airlines' | 'staff' | 'finance' | 'layers' | 'settings' | 'spec' | 'achievements';
export type Screen = 'loading' | 'menu' | 'game';

export interface UiLocal {
  screen: Screen; mode: Mode; panel: Panel; selected: number; tool: BuildTool; rot: number;
  dragging: { id: number; x: number; y: number; target: string; ok: boolean } | null;
  layer: 'none' | 'congestion' | 'flow' | 'satisfaction' | 'noise' | 'profit';
  diag: boolean; report: number | null; toast: Array<{ id: number; text: string; level: string; focus?: [number, number] }>;
  preview: { ok: boolean; cost: number; reason?: string } | null; loading: string; loadPct: number;
  update: (() => void) | null; followId: number;
}

export const ui = new Store<UiLocal>({
  screen: 'loading', mode: 'play', panel: null, selected: -1, tool: null, rot: 0, dragging: null, layer: 'none', diag: false, report: null, toast: [],
  preview: null, loading: 'load.engine', loadPct: 0, update: null, followId: -1,
});
