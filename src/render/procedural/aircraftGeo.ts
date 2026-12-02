import { BufferAttribute, BufferGeometry } from 'three';
import type { AircraftFamily } from '../../sim/data/aircraft';

/**
 * Geometría procedural de aeronaves. Espacio local: morro hacia +Z, Y arriba,
 * origen en el suelo bajo el tren principal. Cada vértice lleva un "part" para la librea:
 * 0 fuselaje, 1 panza, 2 deriva, 3 ala/estabilizador, 4 góndola, 5 cabina (cristal), 6 metal oscuro, 7 franja.
 */
export interface AircraftSpec {
  len: number; radius: number; height: number; // radio del fuselaje y altura del eje sobre el suelo
  wingSpan: number; wingRoot: number; wingTip: number; wingSweep: number; wingZ: number; wingY: number; highWing: boolean; dihedral: number;
  finH: number; finRoot: number; finTip: number; finSweep: number; tTail: boolean;
  stabSpan: number; stabRoot: number;
  engines: Array<{ x: number; y: number; z: number; r: number; l: number; prop: boolean }>;
  noseProp: boolean;
  windows: { y: number; z0: number; z1: number; pitch: number; deck2?: number };
  gear: { mainX: number; mainZ: number; noseZ: number; wheelR: number; bogies: number };
  upper?: boolean; // joroba/segundo piso
}

export const SPECS: Record<AircraftFamily, AircraftSpec> = {
  piston: { len: 8.3, radius: 0.62, height: 1.25, wingSpan: 11, wingRoot: 1.6, wingTip: 1.1, wingSweep: 0, wingZ: 0.6, wingY: 1.9, highWing: true, dihedral: 0.03, finH: 1.5, finRoot: 1.4, finTip: 0.8, finSweep: 0.6, tTail: false, stabSpan: 3.4, stabRoot: 0.9,
    engines: [], noseProp: true, windows: { y: 1.55, z0: -0.3, z1: 1.4, pitch: 0.75 }, gear: { mainX: 1.2, mainZ: 0.1, noseZ: 2.9, wheelR: 0.28, bogies: 1 } },
  turboprop: { len: 27, radius: 1.35, height: 2.0, wingSpan: 27, wingRoot: 2.8, wingTip: 1.5, wingSweep: 0.05, wingZ: 0.8, wingY: 3.5, highWing: true, dihedral: 0.0, finH: 5.2, finRoot: 4.4, finTip: 2.4, finSweep: 2.6, tTail: true, stabSpan: 7.6, stabRoot: 2.0,
    engines: [{ x: 4.05, y: 3.1, z: 2.4, r: 0.6, l: 5.2, prop: true }, { x: -4.05, y: 3.1, z: 2.4, r: 0.6, l: 5.2, prop: true }], noseProp: false, windows: { y: 2.35, z0: -8, z1: 8.2, pitch: 0.9 }, gear: { mainX: 4.05, mainZ: 0.6, noseZ: 10.8, wheelR: 0.45, bogies: 1 } },
  bizjet: { len: 20, radius: 1.0, height: 1.45, wingSpan: 19, wingRoot: 3.2, wingTip: 1.1, wingSweep: 2.4, wingZ: 0.8, wingY: 0.95, highWing: false, dihedral: 0.06, finH: 3.8, finRoot: 3.4, finTip: 1.8, finSweep: 2.4, tTail: true, stabSpan: 6.8, stabRoot: 1.8,
    engines: [{ x: 1.75, y: 2.0, z: -4.6, r: 0.55, l: 3.1, prop: false }, { x: -1.75, y: 2.0, z: -4.6, r: 0.55, l: 3.1, prop: false }], noseProp: false, windows: { y: 1.6, z0: -2.5, z1: 4.6, pitch: 1.0 }, gear: { mainX: 1.9, mainZ: -0.2, noseZ: 7.0, wheelR: 0.35, bogies: 1 } },
  regionaljet: { len: 32, radius: 1.5, height: 1.9, wingSpan: 28, wingRoot: 5.0, wingTip: 1.4, wingSweep: 4.0, wingZ: 1.0, wingY: 1.35, highWing: false, dihedral: 0.08, finH: 6.0, finRoot: 4.8, finTip: 2.6, finSweep: 3.4, tTail: false, stabSpan: 10, stabRoot: 2.6,
    engines: [{ x: 5.2, y: 1.0, z: 3.6, r: 0.85, l: 3.8, prop: false }, { x: -5.2, y: 1.0, z: 3.6, r: 0.85, l: 3.8, prop: false }], noseProp: false, windows: { y: 2.25, z0: -9, z1: 10, pitch: 0.85 }, gear: { mainX: 2.6, mainZ: -0.5, noseZ: 12.8, wheelR: 0.5, bogies: 1 } },
  narrowbody: { len: 38, radius: 1.95, height: 2.3, wingSpan: 35, wingRoot: 6.2, wingTip: 1.6, wingSweep: 5.6, wingZ: 1.2, wingY: 1.6, highWing: false, dihedral: 0.09, finH: 6.6, finRoot: 5.8, finTip: 2.5, finSweep: 4.4, tTail: false, stabSpan: 12.4, stabRoot: 3.2,
    engines: [{ x: 5.8, y: 1.05, z: 4.2, r: 1.05, l: 4.4, prop: false }, { x: -5.8, y: 1.05, z: 4.2, r: 1.05, l: 4.4, prop: false }], noseProp: false, windows: { y: 2.75, z0: -11, z1: 13, pitch: 0.8 }, gear: { mainX: 3.8, mainZ: -0.6, noseZ: 15.2, wheelR: 0.6, bogies: 1 } },
  widebody: { len: 66, radius: 2.95, height: 3.6, wingSpan: 64, wingRoot: 11, wingTip: 2.4, wingSweep: 11.5, wingZ: 2.6, wingY: 2.6, highWing: false, dihedral: 0.1, finH: 10.5, finRoot: 9.5, finTip: 3.6, finSweep: 7.0, tTail: false, stabSpan: 22, stabRoot: 5.4,
    engines: [{ x: 10.5, y: 1.6, z: 7.5, r: 1.75, l: 6.8, prop: false }, { x: -10.5, y: 1.6, z: 7.5, r: 1.75, l: 6.8, prop: false }], noseProp: false, windows: { y: 4.4, z0: -22, z1: 24, pitch: 0.95 }, gear: { mainX: 5.5, mainZ: -1.0, noseZ: 27, wheelR: 0.75, bogies: 3 } },
  freighter: { len: 66, radius: 2.95, height: 3.6, wingSpan: 64, wingRoot: 11, wingTip: 2.4, wingSweep: 11.5, wingZ: 2.6, wingY: 2.6, highWing: false, dihedral: 0.1, finH: 10.5, finRoot: 9.5, finTip: 3.6, finSweep: 7.0, tTail: false, stabSpan: 22, stabRoot: 5.4,
    engines: [{ x: 10.5, y: 1.6, z: 7.5, r: 1.75, l: 6.8, prop: false }, { x: -10.5, y: 1.6, z: 7.5, r: 1.75, l: 6.8, prop: false }], noseProp: false, windows: { y: 4.4, z0: 26, z1: 27, pitch: 5 }, gear: { mainX: 5.5, mainZ: -1.0, noseZ: 27, wheelR: 0.75, bogies: 3 } },
  superjumbo: { len: 73, radius: 3.6, height: 4.2, wingSpan: 79, wingRoot: 15, wingTip: 3.2, wingSweep: 14, wingZ: 3.0, wingY: 3.0, highWing: false, dihedral: 0.09, finH: 13, finRoot: 12, finTip: 4.2, finSweep: 8.5, tTail: false, stabSpan: 30, stabRoot: 7,
    engines: [{ x: 10.5, y: 1.9, z: 9.5, r: 1.6, l: 6.4, prop: false }, { x: -10.5, y: 1.9, z: 9.5, r: 1.6, l: 6.4, prop: false }, { x: 19.5, y: 2.6, z: 3.5, r: 1.5, l: 6.0, prop: false }, { x: -19.5, y: 2.6, z: 3.5, r: 1.5, l: 6.0, prop: false }], noseProp: false, windows: { y: 4.2, z0: -24, z1: 27, pitch: 0.95, deck2: 7.6 }, gear: { mainX: 6, mainZ: -1.4, noseZ: 30, wheelR: 0.8, bogies: 4 }, upper: true },
};

class Acc {
  pos: number[] = []; nor: number[] = []; part: number[] = []; idx: number[] = []; n = 0;
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, p: number): number { this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.part.push(p); return this.n++; }
  q(a: number, b: number, c: number, d: number): void { this.idx.push(a, b, c, a, c, d); }
  t(a: number, b: number, c: number): void { this.idx.push(a, b, c); }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('part', new BufferAttribute(new Float32Array(this.part), 1));
    g.setIndex(this.n > 65535 ? new BufferAttribute(new Uint32Array(this.idx), 1) : new BufferAttribute(new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Fuselaje por anillos con sección elíptica, morro redondeado y cono de cola elevado. */
function fuselage(a: Acc, s: AircraftSpec): void {
  const R = s.radius * 1.25, L = s.len, SEG = 18; // fuselaje más rechoncho (estilo juguete)
  const zTail = -L * 0.5, zNose = L * 0.5;
  const rings: Array<{ z: number; r: number; yc: number; sy: number }> = [];
  const N = 26;
  for (let i = 0; i <= N; i++) {
    const t = i / N; const z = zTail + t * L;
    let r = R, yc = s.height, sy = 1;
    const tailLen = 0.3, noseLen = 0.14;
    if (t < tailLen) { const k = t / tailLen; r = R * (0.12 + 0.88 * Math.sqrt(k)); yc = s.height + R * 0.55 * (1 - k) ** 1.6; }
    if (t > 1 - noseLen) { const k = (1 - t) / noseLen; r = R * Math.sqrt(Math.max(0, 1 - (1 - k) ** 2)) * 0.98 + R * 0.02; yc = s.height - R * 0.18 * (1 - k); }
    if (s.upper && t > 0.35 && t < 0.97) { sy = 1 + 0.32 * Math.sin(Math.min(1, (t - 0.35) / 0.2) * Math.PI / 2); }
    rings.push({ z, r, yc, sy });
  }
  const base = a.n;
  for (const rg of rings) {
    for (let j = 0; j < SEG; j++) {
      const ang = (j / SEG) * Math.PI * 2;
      const cx = Math.cos(ang), cy = Math.sin(ang);
      const syy = cy > 0 ? rg.sy : 1;
      const x = cx * rg.r, y = rg.yc + cy * rg.r * syy;
      const part = cy < -0.45 ? 1 : 0;
      a.v(x, y, rg.z, cx, cy, 0, part);
    }
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < SEG; j++) {
    const a0 = base + i * SEG + j, a1 = base + i * SEG + (j + 1) % SEG, b0 = a0 + SEG, b1 = a1 + SEG;
    a.q(a0, a1, b1, b0);
  }
  // Tapas
  const tailC = a.v(0, rings[0]!.yc, rings[0]!.z - 0.05, 0, 0, -1, 0), noseC = a.v(0, rings[N]!.yc, rings[N]!.z + 0.02, 0, 0, 1, 0);
  for (let j = 0; j < SEG; j++) { a.t(tailC, base + (j + 1) % SEG, base + j); a.t(noseC, base + N * SEG + j, base + N * SEG + (j + 1) % SEG); }
  // Parabrisas: cuña oscura sobre el morro
  const wz = zNose - R * 1.1, wy = s.height + R * 0.45;
  const w0 = a.v(-R * 0.55, wy, wz, 0, 0.6, 0.8, 5), w1 = a.v(R * 0.55, wy, wz, 0, 0.6, 0.8, 5), w2 = a.v(R * 0.4, wy - R * 0.25, wz + R * 0.55, 0, 0.6, 0.8, 5), w3 = a.v(-R * 0.4, wy - R * 0.25, wz + R * 0.55, 0, 0.6, 0.8, 5);
  a.q(w0, w3, w2, w1);
}

/** Superficie aerodinámica (ala, estabilizador): trapecio con espesor. Mirror = ambos lados. */
function surface(a: Acc, rootX: number, y: number, z: number, span: number, root: number, tip: number, sweep: number, dihedral: number, thick: number, part: number, vertical = false): void {
  const sides = vertical ? [1] : [1, -1];
  for (const sd of sides) {
    const p = (u: number, chordPos: number, top: number): [number, number, number] => {
      const c = root + (tip - root) * u;
      const lead = z + root * 0.5 - sweep * u;
      const zz = lead - c * chordPos;
      const th = thick * (1 - u * 0.6) * Math.sin(Math.PI * Math.min(1, chordPos * 1.15 + 0.05)) * top;
      if (vertical) return [th, y + span * u, zz];
      return [sd * (rootX + span * u), y + span * u * dihedral + th, zz];
    };
    const steps = 4, cs = 5;
    const start = a.n;
    for (let i = 0; i <= steps; i++) for (let k = 0; k <= cs; k++) {
      const [x, yy, zz] = p(i / steps, k / cs, 1);
      a.v(x, yy, zz, vertical ? 1 : 0, vertical ? 0 : 1, 0, part);
    }
    const bot = a.n;
    for (let i = 0; i <= steps; i++) for (let k = 0; k <= cs; k++) {
      const [x, yy, zz] = p(i / steps, k / cs, -1);
      a.v(x, yy, zz, vertical ? -1 : 0, vertical ? 0 : -1, 0, part);
    }
    const W = cs + 1;
    for (let i = 0; i < steps; i++) for (let k = 0; k < cs; k++) {
      const a0 = start + i * W + k, a1 = a0 + 1, b0 = a0 + W, b1 = b0 + 1;
      if ((sd > 0) !== vertical) { a.q(a0, b0, b1, a1); a.q(bot + i * W + k, bot + i * W + k + 1, bot + (i + 1) * W + k + 1, bot + (i + 1) * W + k); }
      else { a.q(a0, a1, b1, b0); a.q(bot + i * W + k, bot + (i + 1) * W + k, bot + (i + 1) * W + k + 1, bot + i * W + k + 1); }
    }
  }
}

function cylinderZ(a: Acc, x: number, y: number, z: number, r: number, l: number, part: number, seg = 14, taperFront = 0.85, taperBack = 0.7): void {
  const base = a.n;
  const rings = [{ zz: z + l / 2, rr: r * taperFront }, { zz: z + l / 2 - l * 0.12, rr: r }, { zz: z - l * 0.25, rr: r * 0.96 }, { zz: z - l / 2, rr: r * taperBack }];
  for (const rg of rings) for (let j = 0; j < seg; j++) { const ang = (j / seg) * Math.PI * 2; a.v(x + Math.cos(ang) * rg.rr, y + Math.sin(ang) * rg.rr, rg.zz, Math.cos(ang), Math.sin(ang), 0, part); }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) { const a0 = base + i * seg + j, a1 = base + i * seg + (j + 1) % seg; a.q(a0, a0 + seg, a1 + seg, a1); }
  // Toma de aire oscura
  const c = a.v(x, y, z + l / 2 - 0.05, 0, 0, 1, 6);
  for (let j = 0; j < seg; j++) a.t(c, base + j, base + (j + 1) % seg);
  const cb = a.v(x, y, z - l / 2 + 0.05, 0, 0, -1, 6);
  for (let j = 0; j < seg; j++) a.t(cb, base + 3 * seg + (j + 1) % seg, base + 3 * seg + j);
}

export function buildAircraftBody(fam: AircraftFamily): BufferGeometry {
  const s = SPECS[fam]; const a = new Acc();
  fuselage(a, s);
  const wingY = s.highWing ? s.height + s.radius * 0.85 : s.height - s.radius * 0.55;
  surface(a, s.radius * 0.8, wingY, s.wingZ, (s.wingSpan / 2) - s.radius * 0.8, s.wingRoot, s.wingTip, s.wingSweep, s.dihedral, s.wingRoot * 0.07, 3);
  const finZ = -s.len * 0.5 + s.finRoot * 0.55;
  surface(a, 0, s.height + s.radius * 0.6, finZ, s.finH, s.finRoot, s.finTip, s.finSweep, 0, s.finRoot * 0.06, 2, true);
  const stabY = s.tTail ? s.height + s.radius * 0.6 + s.finH * 0.96 : s.height + s.radius * 0.25;
  const stabZ = s.tTail ? finZ - s.finSweep * 0.95 : -s.len * 0.5 + s.stabRoot * 0.7;
  surface(a, s.tTail ? 0.2 : s.radius * 0.4, stabY, stabZ, s.stabSpan / 2, s.stabRoot, s.stabRoot * 0.55, s.stabRoot * 0.5, s.tTail ? 0 : 0.08, s.stabRoot * 0.05, 3);
  for (const e of s.engines) {
    cylinderZ(a, e.x, e.y, e.z, e.r, e.l, 4);
    // Pilón
    if (!s.highWing && e.y < wingY) { a.q(a.v(e.x - 0.08, e.y + e.r * 0.8, e.z + e.l * 0.2, -1, 0, 0, 4), a.v(e.x - 0.08, e.y + e.r * 0.8, e.z - e.l * 0.4, -1, 0, 0, 4), a.v(e.x - 0.08, wingY, e.z - e.l * 0.5, -1, 0, 0, 4), a.v(e.x - 0.08, wingY, e.z + e.l * 0.05, -1, 0, 0, 4)); }
  }
  if (s.noseProp) cylinderZ(a, 0, s.height, s.len * 0.5 - 0.3, s.radius * 0.55, 0.6, 4, 10, 0.5, 1);
  return a.build();
}

/** Tren de aterrizaje (patas y ruedas) en una geometría aparte para animarlo por instancia. */
export function buildGear(fam: AircraftFamily): BufferGeometry {
  const s = SPECS[fam]; const a = new Acc(); const g = s.gear;
  const wheel = (x: number, z: number) => {
    const r = g.wheelR, w = r * 0.7, seg = 10; const base = a.n;
    for (const side of [-1, 1]) for (let j = 0; j < seg; j++) { const ang = (j / seg) * Math.PI * 2; a.v(x + side * w / 2, r + Math.sin(ang) * r, z + Math.cos(ang) * r, side, 0, 0, 6); }
    for (let j = 0; j < seg; j++) { const a0 = base + j, a1 = base + (j + 1) % seg; a.q(a0, a1, a1 + seg, a0 + seg); }
  };
  const strut = (x: number, z: number, top: number) => {
    const w = Math.max(0.08, g.wheelR * 0.3);
    const b = a.n;
    a.v(x - w, g.wheelR, z, -1, 0, 0, 6); a.v(x - w, top, z, -1, 0, 0, 6); a.v(x + w, top, z, 1, 0, 0, 6); a.v(x + w, g.wheelR, z, 1, 0, 0, 6);
    a.q(b, b + 1, b + 2, b + 3); a.q(b + 3, b + 2, b + 1, b);
  };
  const top = s.height - s.radius * 0.5;
  for (const sd of [-1, 1]) {
    for (let k = 0; k < g.bogies; k++) {
      const x = sd * g.mainX * (k === 3 ? 0.55 : k === 2 ? 0.3 : 1), z = g.mainZ - (k % 2) * g.wheelR * 0 - (k >= 2 ? g.wheelR * 2.6 : 0);
      wheel(x - g.wheelR * 0.5, z); wheel(x + g.wheelR * 0.5, z);
      if (g.bogies > 1) { wheel(x - g.wheelR * 0.5, z - g.wheelR * 2.3); wheel(x + g.wheelR * 0.5, z - g.wheelR * 2.3); }
      strut(x, z, top);
    }
  }
  wheel(-g.wheelR * 0.4, g.noseZ); wheel(g.wheelR * 0.4, g.noseZ); strut(0, g.noseZ, top);
  return a.build();
}

/** Hélice o fan centrado en el origen (gira alrededor de Z). Se instancia por motor. */
export function buildRotor(fam: AircraftFamily): { geo: BufferGeometry; mounts: Array<[number, number, number]>; prop: boolean } | null {
  const s = SPECS[fam]; const a = new Acc();
  const prop = s.noseProp || s.engines.some((e) => e.prop);
  const mounts: Array<[number, number, number]> = [];
  for (const e of s.engines) mounts.push([e.x, e.y, e.z + e.l / 2 + (e.prop ? 0.15 : -0.12)]);
  if (s.noseProp) mounts.push([0, s.height, s.len * 0.5 + 0.05]);
  if (!mounts.length) return null;
  const e0 = s.engines[0];
  const r = s.noseProp ? 0.95 : e0!.prop ? e0!.r * 3.1 : e0!.r * 0.9;
  const n = s.noseProp ? 2 : prop ? 6 : 18;
  for (let k = 0; k < n; k++) {
    const ang = (k / n) * Math.PI * 2; const c = Math.cos(ang), sn = Math.sin(ang);
    const w = prop ? r * 0.09 : r * 0.12;
    const p = (rr: number, ww: number): [number, number] => [c * rr - sn * ww, sn * rr + c * ww];
    const [x0, y0] = p(r * 0.15, -w), [x1, y1] = p(r * 0.15, w), [x2, y2] = p(r, w * 0.6), [x3, y3] = p(r, -w * 0.6);
    const b = a.n;
    a.v(x0, y0, 0, 0, 0, 1, 6); a.v(x1, y1, 0, 0, 0, 1, 6); a.v(x2, y2, 0, 0, 0, 1, 6); a.v(x3, y3, 0, 0, 0, 1, 6);
    a.q(b, b + 1, b + 2, b + 3); a.q(b + 3, b + 2, b + 1, b);
  }
  const hub = a.n; const seg = 8;
  for (let j = 0; j < seg; j++) { const ang = (j / seg) * Math.PI * 2; a.v(Math.cos(ang) * r * 0.16, Math.sin(ang) * r * 0.16, 0, 0, 0, 1, prop ? 7 : 6); }
  const c = a.v(0, 0, r * 0.2, 0, 0, 1, prop ? 7 : 6);
  for (let j = 0; j < seg; j++) a.t(c, hub + j, hub + (j + 1) % seg);
  return { geo: a.build(), mounts, prop };
}

/** Puntos de luces en espacio local: navegación, estroboscópicas, beacon, aterrizaje. */
export function lightPoints(fam: AircraftFamily): { navL: [number, number, number]; navR: [number, number, number]; tail: [number, number, number]; beaconTop: [number, number, number]; beaconBot: [number, number, number]; landing: [number, number, number] } {
  const s = SPECS[fam];
  const wingY = s.highWing ? s.height + s.radius * 0.85 : s.height - s.radius * 0.55;
  const tipZ = s.wingZ + s.wingRoot * 0.5 - s.wingSweep - s.wingTip * 0.4;
  const tipY = wingY + (s.wingSpan / 2) * s.dihedral;
  return {
    navL: [s.wingSpan / 2, tipY, tipZ], navR: [-s.wingSpan / 2, tipY, tipZ],
    tail: [0, s.height + s.radius * 0.5, -s.len * 0.5],
    beaconTop: [0, s.height + s.radius * 1.02, 0], beaconBot: [0, s.height - s.radius * 1.02, 0.5],
    landing: [s.radius * 0.6, wingY, s.wingZ + s.wingRoot * 0.5],
  };
}
