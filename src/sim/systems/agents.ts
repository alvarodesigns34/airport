import { Rng } from '../../core/rng';
import { AIRCRAFT } from '../data/aircraft';
import type { Ctx } from '../ctx';
import type { BuildingL } from '../layout';
import { TICK_DT } from '../types';

/**
 * Agentes visuales de pasajeros (SoA). No afectan a la economía (que es agregada y exacta),
 * pero se simulan de forma determinista en el worker y se mueven con flow fields dentro
 * de la terminal y en línea recta por la plataforma.
 */
export const AGENT_KIND = { walkIn: 0, walkOut: 1, lounge: 2, queue: 3 } as const;

const CELL = 2.5;

interface Field { b: BuildingL; cols: number; rows: number; dist: Map<string, Int16Array>; blocked: Uint8Array }

export class Agents {
  cap: number; n = 0;
  x: Float32Array; z: Float32Array; tx: Float32Array; tz: Float32Array; hdg: Float32Array; kind: Uint8Array; ttl: Float32Array; target: Uint8Array; id: Uint32Array;
  nextId = 1;
  /** RNG propio: los agentes son visuales y no deben alterar la secuencia del mundo. */
  rng = new Rng(0xa6e7);
  private fields = new Map<number, Field>();
  private fieldKey = '';
  constructor(cap: number) {
    this.cap = cap;
    this.x = new Float32Array(cap); this.z = new Float32Array(cap); this.tx = new Float32Array(cap); this.tz = new Float32Array(cap);
    this.hdg = new Float32Array(cap); this.kind = new Uint8Array(cap); this.ttl = new Float32Array(cap); this.target = new Uint8Array(cap); this.id = new Uint32Array(cap);
  }
  setCap(cap: number): void {
    if (cap === this.cap) return;
    const a = new Agents(cap);
    const n = Math.min(this.n, cap);
    for (const k of ['x', 'z', 'tx', 'tz', 'hdg', 'kind', 'ttl', 'target', 'id'] as const) (a[k] as Float32Array).set((this[k] as Float32Array).subarray(0, n));
    this.cap = cap; this.n = n;
    this.x = a.x; this.z = a.z; this.tx = a.tx; this.tz = a.tz; this.hdg = a.hdg; this.kind = a.kind; this.ttl = a.ttl; this.target = a.target; this.id = a.id;
  }
  private spawn(x: number, z: number, tx: number, tz: number, kind: number, ttl: number, target = 0): void {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.x[i] = x; this.z[i] = z; this.tx[i] = tx; this.tz[i] = tz; this.kind[i] = kind; this.ttl[i] = ttl; this.target[i] = target; this.id[i] = this.nextId++;
    this.hdg[i] = Math.atan2(tx - x, tz - z);
  }
  private kill(i: number): void {
    const j = --this.n;
    if (i !== j) { this.x[i] = this.x[j]!; this.z[i] = this.z[j]!; this.tx[i] = this.tx[j]!; this.tz[i] = this.tz[j]!; this.hdg[i] = this.hdg[j]!; this.kind[i] = this.kind[j]!; this.ttl[i] = this.ttl[j]!; this.target[i] = this.target[j]!; this.id[i] = this.id[j]!; }
  }

  /** Flow field por terminal y destino (0 puertas, 1 asientos, 2 cafetería, 3 mostradores). */
  private ensureFields(ctx: Ctx): void {
    const terms = ctx.w.layout.buildings.filter((b) => b.kind === 'terminal');
    const key = terms.map((b) => `${b.id}:${b.x}:${b.z}:${b.rot}`).join('|');
    if (key === this.fieldKey) return;
    this.fieldKey = key; this.fields.clear();
    for (const b of terms) {
      const cols = Math.max(4, Math.floor(b.w / CELL)), rows = Math.max(4, Math.floor(b.d / CELL));
      const blocked = new Uint8Array(cols * rows);
      // Obstáculos: fila de mostradores y núcleo de servicios.
      const deskRow = Math.floor(rows * 0.72);
      for (let c = 2; c < cols - 2; c++) if (c % 6 !== 0) blocked[deskRow * cols + c] = 1;
      const coreC = Math.floor(cols * 0.82);
      for (let r = Math.floor(rows * 0.3); r < Math.floor(rows * 0.55); r++) for (let c = coreC; c < Math.min(cols, coreC + 3); c++) blocked[r * cols + c] = 1;
      const dist = new Map<string, Int16Array>();
      const targets: Record<string, Array<[number, number]>> = {
        gate: Array.from({ length: Math.max(1, Math.floor(cols / 7)) }, (_, k) => [Math.floor((k + 0.5) * cols / Math.max(1, Math.floor(cols / 7))), 0] as [number, number]),
        seats: [[Math.floor(cols * 0.3), Math.floor(rows * 0.35)], [Math.floor(cols * 0.55), Math.floor(rows * 0.35)]],
        cafe: [[Math.floor(cols * 0.1), Math.floor(rows * 0.3)]],
        desk: [[Math.floor(cols * 0.5), deskRow + 1]],
      };
      for (const [name, ts] of Object.entries(targets)) {
        const d = new Int16Array(cols * rows).fill(32000);
        const q: number[] = [];
        for (const [c, r] of ts) { const i = r * cols + c; d[i] = 0; q.push(i); }
        for (let h = 0; h < q.length; h++) {
          const i = q[h]!; const c = i % cols, r = (i / cols) | 0;
          for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const nc = c + dc, nr = r + dr; if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
            const ni = nr * cols + nc; if (blocked[ni] || d[ni]! <= d[i]! + 1) continue;
            d[ni] = d[i]! + 1; q.push(ni);
          }
        }
        dist.set(name, d);
      }
      this.fields.set(b.id, { b, cols, rows, dist, blocked });
    }
  }

  private toLocal(b: BuildingL, x: number, z: number): [number, number] {
    const dx = x - b.x, dz = z - b.z; const c = Math.cos(b.rot), s = Math.sin(b.rot);
    return [dx * c - dz * s + b.w / 2, dx * s + dz * c + b.d / 2];
  }
  private toWorld(b: BuildingL, lx: number, lz: number): [number, number] {
    const x = lx - b.w / 2, z = lz - b.d / 2; const c = Math.cos(b.rot), s = Math.sin(b.rot);
    return [b.x + x * c + z * s, b.z - x * s + z * c];
  }

  update(ctx: Ctx): void {
    const w = ctx.w;
    this.ensureFields(ctx);
    const term = [...this.fields.values()][0];
    // Puertas de la terminal: fachada lado aire (z local = 0).
    const door = (i: number): [number, number] => term ? this.toWorld(term.b, term.b.w * (0.2 + (i % 4) * 0.2), -1) : [0, 150];
    const kerb = (i: number): [number, number] => term ? this.toWorld(term.b, term.b.w * (0.15 + (i % 6) * 0.14), term.b.d + 4) : [0, 260];
    // Generación desde los vuelos en escala (representativa: 1 agente cada ~3 pasajeros).
    for (const f of w.flights) {
      if (f.state !== 'turnaround') continue;
      const type = AIRCRAFT[f.fam];
      const sx = Math.sin(f.hdg), sz = Math.cos(f.hdg);
      const dx = f.x + sx * type.length * 0.32 - sz * (type.span * 0.08 + 3), dz = f.z + sz * type.length * 0.32 + sx * (type.span * 0.08 + 3);
      if (f.turn.deb < 1 && f.paxIn > 0 && this.rng.chance(Math.min(0.9, f.paxIn / (type.turnaround * 0.22) * 0.1 / 3))) {
        const [tx, tz] = door(f.id); this.spawn(dx, dz, tx, tz, AGENT_KIND.walkIn, 120);
      }
      if (f.turn.brd > 0 && f.turn.brd < 1 && this.rng.chance(Math.min(0.9, f.paxOut / (type.turnaround * 0.3) * 0.1 / 3))) {
        const [sx2, sz2] = door(f.id); this.spawn(sx2, sz2, dx, dz, AGENT_KIND.walkOut, 120);
      }
    }
    // Población de la sala: proporcional a la ocupación real.
    if (term) {
      let lounge = 0; for (let i = 0; i < this.n; i++) if (this.kind[i] === AGENT_KIND.lounge || this.kind[i] === AGENT_KIND.queue) lounge++;
      const want = Math.min(this.cap * 0.6, Math.round((w.terminal.lounge + w.terminal.checkinQ) / 3));
      if (lounge < want && this.rng.chance(0.5)) {
        const [kx, kz] = kerb(this.rng.int(0, 5));
        const tgt = this.rng.next() < 0.6 ? 1 : this.rng.next() < 0.5 ? 2 : 3;
        this.spawn(kx, kz, kx, kz, w.terminal.checkinQ > w.terminal.lounge ? AGENT_KIND.queue : AGENT_KIND.lounge, this.rng.range(60, 200), tgt);
      }
      if (lounge > want + 4) for (let i = 0; i < this.n; i++) if (this.kind[i] === AGENT_KIND.lounge && this.ttl[i]! > 5) { this.ttl[i] = 2; break; }
    }
    const names = ['gate', 'seats', 'cafe', 'desk'];
    for (let i = 0; i < this.n; i++) {
      this.ttl[i] = this.ttl[i]! - TICK_DT;
      const k = this.kind[i]!;
      let vx = 0, vz = 0;
      if (k === AGENT_KIND.walkIn || k === AGENT_KIND.walkOut) {
        vx = this.tx[i]! - this.x[i]!; vz = this.tz[i]! - this.z[i]!;
        const d = Math.hypot(vx, vz);
        if (d < 1.2 || this.ttl[i]! <= 0) { this.kill(i); i--; continue; }
        vx /= d; vz /= d;
      } else if (term) {
        if (this.ttl[i]! <= 0) { this.kill(i); i--; continue; }
        const field = term.dist.get(names[this.target[i]!] ?? 'seats')!;
        const [lx, lz] = this.toLocal(term.b, this.x[i]!, this.z[i]!);
        const c = Math.max(0, Math.min(term.cols - 1, Math.floor(lx / CELL))), r = Math.max(0, Math.min(term.rows - 1, Math.floor(lz / CELL)));
        let best = field[r * term.cols + c]!, bc = c, br = r;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
          const nc = c + dc, nr = r + dr; if (nc < 0 || nr < 0 || nc >= term.cols || nr >= term.rows) continue;
          const v = field[nr * term.cols + nc]!; if (v < best) { best = v; bc = nc; br = nr; }
        }
        if (bc === c && br === r) {
          // En destino: deambula un poco (seed por id → determinista).
          const ph = (this.id[i]! * 2.399 + w.tick * 0.013) % (Math.PI * 2);
          vx = Math.cos(ph) * 0.15; vz = Math.sin(ph) * 0.15;
        } else {
          const [wx, wz] = this.toWorld(term.b, (bc + 0.5) * CELL + ((this.id[i]! % 5) - 2) * 0.3, (br + 0.5) * CELL);
          vx = wx - this.x[i]!; vz = wz - this.z[i]!; const d = Math.hypot(vx, vz) || 1; vx /= d; vz /= d;
        }
      }
      const sp = k === AGENT_KIND.lounge ? 1.1 : 1.35;
      this.x[i] = this.x[i]! + vx * sp * TICK_DT; this.z[i] = this.z[i]! + vz * sp * TICK_DT;
      if (Math.abs(vx) + Math.abs(vz) > 0.3) this.hdg[i] = Math.atan2(vx, vz);
    }
  }
}
