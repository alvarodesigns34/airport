/** Captador de errores globales y degradación de rendimiento, legible desde el propio iPad. */
export interface ErrEntry { t: number; kind: string; msg: string }
const KEY = 'holdline.errors.v1';
export const errors: ErrEntry[] = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as ErrEntry[]; } catch { return []; } })();
const subs = new Set<() => void>();
export function onErrors(fn: () => void): () => void { subs.add(fn); return () => subs.delete(fn); }

export function logError(kind: string, msg: string): void {
  errors.push({ t: Date.now(), kind, msg: msg.slice(0, 1200) });
  while (errors.length > 30) errors.shift();
  try { localStorage.setItem(KEY, JSON.stringify(errors)); } catch { /* sin almacenamiento */ }
  for (const s of subs) s();
}
export function clearErrors(): void { errors.length = 0; try { localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ } for (const s of subs) s(); }

export function installErrorCapture(): void {
  window.addEventListener('error', (e) => logError('error', `${e.message} @ ${e.filename}:${e.lineno}:${e.colno}\n${(e.error as Error | undefined)?.stack ?? ''}`));
  window.addEventListener('unhandledrejection', (e) => { const r = e.reason as Error | string; logError('promise', typeof r === 'string' ? r : `${r?.message}\n${r?.stack ?? ''}`); });
}

/** Detector de degradación progresiva (fugas de recursos en el proceso GPU). */
export class SoakMonitor {
  private minutes: number[] = []; private acc = 0; private n = 0; private start = performance.now(); private lastMin = performance.now();
  degraded = false;
  frame(dtMs: number): void {
    this.acc += dtMs; this.n++;
    const now = performance.now();
    if (now - this.lastMin >= 60000) { this.minutes.push(this.acc / Math.max(1, this.n)); this.acc = 0; this.n = 0; this.lastMin = now; if (this.minutes.length > 120) this.minutes.shift(); this.check(); }
  }
  private check(): void {
    if (this.minutes.length < 20) return;
    const base = (this.minutes[1]! + this.minutes[2]! + this.minutes[3]!) / 3;
    const recent = this.minutes.slice(-3).reduce((a, b) => a + b, 0) / 3;
    this.degraded = recent > base * 1.35 && recent > 20;
  }
  get series(): number[] { return this.minutes; }
  get uptimeMin(): number { return (performance.now() - this.start) / 60000; }
}
export const soak = new SoakMonitor();
