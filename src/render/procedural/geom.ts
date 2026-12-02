import { BufferAttribute, BufferGeometry } from 'three';

/** Acumulador de triángulos con posición, normal, uv y color, para fusionar en una sola geometría. */
export class GeoBuilder {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  private vc = 0;
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, r = 1, g = 1, b = 1): number {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, v); this.col.push(r, g, b);
    return this.vc++;
  }
  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number): void { this.idx.push(a, b, c, a, c, d); }

  /** Rectángulo horizontal a lo largo de un segmento (u: 0..1 a lo ancho, v: metros a lo largo). */
  strip(ax: number, az: number, bx: number, bz: number, w: number, y: number, color: [number, number, number] = [1, 1, 1], vScale = 1): void {
    const dx = bx - ax, dz = bz - az; const l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l * w / 2, nz = dx / l * w / 2;
    const [r, g, b] = color;
    const i0 = this.vertex(ax + nx, y, az + nz, 0, 1, 0, 0, 0, r, g, b);
    const i1 = this.vertex(ax - nx, y, az - nz, 0, 1, 0, 1, 0, r, g, b);
    const i2 = this.vertex(bx - nx, y, bz - nz, 0, 1, 0, 1, l * vScale, r, g, b);
    const i3 = this.vertex(bx + nx, y, bz + nz, 0, 1, 0, 0, l * vScale, r, g, b);
    this.quad(i0, i3, i2, i1);
  }
  /** Rectángulo orientado (centro, semiejes, rotación). */
  rect(cx: number, cz: number, hw: number, hd: number, rot: number, y: number, color: [number, number, number] = [1, 1, 1], uvs?: [number, number, number, number]): void {
    const c = Math.cos(rot), s = Math.sin(rot);
    const p = (lx: number, lz: number): [number, number] => [cx + lx * c + lz * s, cz - lx * s + lz * c];
    const [r, g, b] = color; const [u0, v0, u1, v1] = uvs ?? [0, 0, 1, 1];
    const a = p(-hw, -hd), bb = p(hw, -hd), cc = p(hw, hd), d = p(-hw, hd);
    const i0 = this.vertex(a[0], y, a[1], 0, 1, 0, u0, v0, r, g, b), i1 = this.vertex(bb[0], y, bb[1], 0, 1, 0, u1, v0, r, g, b);
    const i2 = this.vertex(cc[0], y, cc[1], 0, 1, 0, u1, v1, r, g, b), i3 = this.vertex(d[0], y, d[1], 0, 1, 0, u0, v1, r, g, b);
    this.quad(i0, i3, i2, i1);
  }
  disc(cx: number, cz: number, rad: number, y: number, seg = 20, color: [number, number, number] = [1, 1, 1]): void {
    const [r, g, b] = color;
    const c0 = this.vertex(cx, y, cz, 0, 1, 0, 0.5, 0, r, g, b);
    const first = this.vc;
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; this.vertex(cx + Math.cos(a) * rad, y, cz + Math.sin(a) * rad, 0, 1, 0, 0.5, 0, r, g, b); }
    for (let i = 0; i < seg; i++) this.tri(c0, first + i + 1, first + i);
  }
  /** Cinta a lo largo de una polilínea (líneas pintadas). */
  ribbon(pts: Array<[number, number]>, w: number, y: number, color: [number, number, number], dash = 0, gap = 0): void {
    let acc = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!;
      const l = Math.hypot(bx - ax, bz - az); if (l < 1e-3) continue;
      if (!dash) { this.strip(ax, az, bx, bz, w, y, color); continue; }
      let s = 0;
      while (s < l - 1e-6) {
        const period = dash + gap;
        let phase = acc % period; if (period - phase < 1e-6) phase = 0;
        if (phase < dash) {
          const e = Math.min(l, s + Math.max(1e-4, dash - phase));
          this.strip(ax + (bx - ax) * s / l, az + (bz - az) * s / l, ax + (bx - ax) * e / l, az + (bz - az) * e / l, w, y, color);
          acc += e - s; s = e;
        } else { const e = Math.min(l, s + Math.max(1e-4, period - phase)); acc += e - s; s = e; }
      }
    }
  }
  /** Caja con normales planas (edificios, vehículos). */
  box(cx: number, cy: number, cz: number, w: number, h: number, d: number, rot = 0, color: [number, number, number] = [1, 1, 1], uvScale = 1): void {
    const c = Math.cos(rot), s = Math.sin(rot);
    const P = (x: number, y: number, z: number): [number, number, number] => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const N = (x: number, y: number, z: number): [number, number, number] => [x * c + z * s, y, -x * s + z * c];
    const hw = w / 2, hd = d / 2;
    const faces: Array<{ n: [number, number, number]; v: Array<[number, number, number]>; uw: number; uh: number }> = [
      { n: [0, 0, 1], v: [[-hw, 0, hd], [hw, 0, hd], [hw, h, hd], [-hw, h, hd]], uw: w, uh: h },
      { n: [0, 0, -1], v: [[hw, 0, -hd], [-hw, 0, -hd], [-hw, h, -hd], [hw, h, -hd]], uw: w, uh: h },
      { n: [1, 0, 0], v: [[hw, 0, hd], [hw, 0, -hd], [hw, h, -hd], [hw, h, hd]], uw: d, uh: h },
      { n: [-1, 0, 0], v: [[-hw, 0, -hd], [-hw, 0, hd], [-hw, h, hd], [-hw, h, -hd]], uw: d, uh: h },
      { n: [0, 1, 0], v: [[-hw, h, hd], [hw, h, hd], [hw, h, -hd], [-hw, h, -hd]], uw: w, uh: d },
      { n: [0, -1, 0], v: [[-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd]], uw: w, uh: d },
    ];
    const [r, g, b] = color;
    for (const f of faces) {
      const [nx, ny, nz] = N(...f.n);
      const ids = f.v.map((v, k) => { const [x, y, z] = P(...v); const u = (k === 1 || k === 2) ? f.uw * uvScale : 0; const vv = (k >= 2) ? f.uh * uvScale : 0; return this.vertex(x, y, z, nx, ny, nz, u, vv, r, g, b); });
      this.quad(ids[0]!, ids[1]!, ids[2]!, ids[3]!);
    }
  }
  /** Cilindro vertical (depósitos, fustes). */
  cylinder(cx: number, cy: number, cz: number, rad: number, h: number, seg = 16, color: [number, number, number] = [1, 1, 1], capTop = true): void {
    const [r, g, b] = color;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const x0 = Math.cos(a0), z0 = Math.sin(a0), x1 = Math.cos(a1), z1 = Math.sin(a1);
      const i0 = this.vertex(cx + x0 * rad, cy, cz + z0 * rad, x0, 0, z0, i / seg, 0, r, g, b);
      const i1 = this.vertex(cx + x1 * rad, cy, cz + z1 * rad, x1, 0, z1, (i + 1) / seg, 0, r, g, b);
      const i2 = this.vertex(cx + x1 * rad, cy + h, cz + z1 * rad, x1, 0, z1, (i + 1) / seg, h, r, g, b);
      const i3 = this.vertex(cx + x0 * rad, cy + h, cz + z0 * rad, x0, 0, z0, i / seg, h, r, g, b);
      this.quad(i0, i3, i2, i1);
    }
    if (capTop) this.disc(cx, cz, rad, cy + h, seg, color);
  }
  /** Cubierta en bóveda: curva en el eje Z local, extruida a lo largo de X (ancho w), con espesor visual en los bordes. */
  vault(cx: number, cy: number, cz: number, w: number, d: number, rise: number, rot: number, color: [number, number, number], segs = 12): void {
    const c = Math.cos(rot), s = Math.sin(rot); const [r, g, b] = color;
    const P = (lx: number, ly: number, lz: number): [number, number, number] => [cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c];
    const N = (nx: number, ny: number, nz: number): [number, number, number] => [nx * c + nz * s, ny, -nx * s + nz * c];
    const rows: number[][] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs; const lz = -d / 2 + d * t; const ly = Math.sin(Math.PI * t) * rise;
      const slope = Math.cos(Math.PI * t) * Math.PI * rise / d; const nl = Math.hypot(slope, 1);
      const [nx, ny, nz] = N(0, 1 / nl, -slope / nl);
      rows.push([-w / 2, w / 2].map((lx, k) => { const [x, y, z] = P(lx, ly, lz); return this.vertex(x, y, z, nx, ny, nz, k * w, t * d, r, g, b); }));
    }
    for (let i = 0; i < segs; i++) this.quad(rows[i]![0]!, rows[i + 1]![0]!, rows[i + 1]![1]!, rows[i]![1]!);
    // Testeros curvos
    for (const side of [-1, 1]) {
      const [nx, , nz] = N(side, 0, 0); const base = this.vertex(...P(side * w / 2, 0, 0), nx, 0, nz, 0, 0, r * 0.8, g * 0.8, b * 0.8);
      for (let i = 0; i < segs; i++) {
        const t0 = i / segs, t1 = (i + 1) / segs;
        const a = this.vertex(...P(side * w / 2, Math.sin(Math.PI * t0) * rise, -d / 2 + d * t0), nx, 0, nz, 0, 0, r * 0.8, g * 0.8, b * 0.8);
        const bb = this.vertex(...P(side * w / 2, Math.sin(Math.PI * t1) * rise, -d / 2 + d * t1), nx, 0, nz, 0, 0, r * 0.8, g * 0.8, b * 0.8);
        if (side > 0) this.tri(base, a, bb); else this.tri(base, bb, a);
      }
    }
  }
  get empty(): boolean { return this.idx.length === 0; }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setIndex(this.vc > 65535 ? new BufferAttribute(new Uint32Array(this.idx), 1) : new BufferAttribute(new Uint16Array(this.idx), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
