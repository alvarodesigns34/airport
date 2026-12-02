/// <reference lib="webworker" />
import { Sim } from './sim';
import type { FromWorker, ToWorker } from './protocol';
import { TICK_DT } from './types';

/**
 * Bucle de simulación en Web Worker: tick fijo con acumulador, snapshots binarios
 * transferibles con doble buffer (el principal los devuelve con 'recycle').
 */
const ctx = self as unknown as DedicatedWorkerGlobalScope;
let sim: Sim | null = null;
let speed = 1;
let paused = false;
let acc = 0;
let last = 0;
const pool: ArrayBuffer[] = [];
let lastUi = 0, lastSnap = 0;
let perfAcc = 0, perfTicks = 0, lastPerf = 0;
const MAX_TICKS_PER_STEP = 120;

function post(msg: FromWorker, transfer: Transferable[] = []): void { ctx.postMessage(msg, transfer); }

function takeBuffer(bytes: number): ArrayBuffer {
  for (let i = 0; i < pool.length; i++) if (pool[i]!.byteLength >= bytes) return pool.splice(i, 1)[0]!;
  // Tamaño con margen para no reasignar en cada crecimiento.
  return new ArrayBuffer(Math.max(bytes, 64 * 1024) * 2);
}

function sendSnapshot(): void {
  if (!sim) return;
  const bytes = sim.snapshotSize() * 4;
  const buf = takeBuffer(bytes);
  const f32 = new Float32Array(buf);
  const { nA, nV, nP } = sim.packSnapshot(f32);
  post({ type: 'snapshot', buf, nA, nV, nP, t: sim.w.t, tick: sim.w.tick }, [buf]);
}

function step(): void {
  const now = performance.now();
  const dt = Math.min(250, now - last); last = now;
  if (sim && !paused && speed > 0) {
    acc += dt / 1000 * speed;
    let n = 0;
    const t0 = performance.now();
    while (acc >= TICK_DT && n < MAX_TICKS_PER_STEP) { sim.tick(); acc -= TICK_DT; n++; }
    if (n === MAX_TICKS_PER_STEP) acc = 0;
    perfAcc += performance.now() - t0; perfTicks += n;
    const ev = sim.drainEvents();
    if (ev.length) post({ type: 'events', events: ev });
    if (sim.layoutDirty) { sim.layoutDirty = false; post({ type: 'layout', layout: sim.w.layout }); }
  }
  if (sim && now - lastSnap >= 30) { lastSnap = now; sendSnapshot(); }
  if (sim && now - lastUi >= 250) { lastUi = now; post({ type: 'ui', ui: sim.ui() }); }
  if (now - lastPerf >= 2000) { if (perfTicks) post({ type: 'perf', simMs: perfAcc / perfTicks, ticks: perfTicks }); perfAcc = 0; perfTicks = 0; lastPerf = now; }
  setTimeout(step, 8);
}

ctx.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  try {
    switch (m.type) {
      case 'new': sim = Sim.create(m.scenario, m.seed, m.mode, m.perks ?? []); acc = 0; post({ type: 'ready', layout: sim.w.layout, scenario: sim.w.scenario }); sim.layoutDirty = false; sendSnapshot(); post({ type: 'ui', ui: sim.ui() }); break;
      case 'load': {
        // Un guardado ilegible o de una versión futura no debe dejar la interfaz esperando para siempre.
        let loaded: Sim;
        try { loaded = Sim.load(m.data); } catch (err) { post({ type: 'loadFailed', message: err instanceof Error ? err.message : String(err) }); break; }
        sim = loaded; acc = 0; post({ type: 'ready', layout: sim.w.layout, scenario: sim.w.scenario }); sim.layoutDirty = false; sendSnapshot(); post({ type: 'ui', ui: sim.ui() }); break;
      }
      case 'speed': speed = m.speed; break;
      case 'pause': paused = m.paused; break;
      case 'recycle': if (pool.length < 3) pool.push(m.buf); break;
      case 'cmd': {
        if (!sim) break;
        const r = sim.command(m.cmd);
        post({ type: 'result', req: m.req, ok: r.ok, reason: r.reason, warn: r.warn, cost: r.cost });
        post({ type: 'ui', ui: sim.ui() }); lastUi = performance.now();
        if (sim.layoutDirty) { sim.layoutDirty = false; post({ type: 'layout', layout: sim.w.layout }); }
        break;
      }
      case 'validate': {
        if (!sim) break;
        const v = sim.validate(m.cmd);
        post({ type: 'result', req: m.req, ok: v.ok, reason: v.reason, cost: v.cost, segs: v.segs, stand: v.stand });
        break;
      }
      case 'save': {
        if (!sim) { post({ type: 'saveFailed', req: m.req, message: 'no-sim' }); break; }
        const w = sim.w;
        post({ type: 'saved', req: m.req, data: sim.serialize(), summary: { scenario: w.scenario, day: Math.floor(w.t / 1440), money: Math.round(w.money), phase: w.phase, reputation: Math.round(w.reputation), mode: w.mode } });
        break;
      }
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err) });
    // Nunca dejar una petición sin respuesta: el hilo principal la espera.
    if (m.type === 'cmd' || m.type === 'validate') post({ type: 'result', req: m.req, ok: false, reason: 'internal' });
    if (m.type === 'save') post({ type: 'saveFailed', req: m.req, message: 'internal' });
  }
};

last = performance.now();
step();
