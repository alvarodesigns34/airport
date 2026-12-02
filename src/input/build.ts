import { Color, Mesh } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, uniform } from 'three/tsl';
import { BUILDINGS, type BuildingKind } from '../sim/data/buildings';
import type { BuildCmd } from '../sim/build';
import { standDims } from '../sim/build';
import { snap, type StandL } from '../sim/layout';
import { GeoBuilder } from '../render/procedural/geom';
import { cmd, session } from '../game/session';
import { ui } from '../ui/store';

const OK: [number, number, number] = [0.24, 0.86, 0.59], BAD: [number, number, number] = [1, 0.35, 0.31];

/**
 * Herramientas de construcción: trazar calles con ajuste a rejilla (ortogonal/45º),
 * colocar puestos y edificios con vista previa validada (verde/rojo) y coste en vivo.
 */
export class BuildController {
  active = false;
  private pts: Array<[number, number]> = [];
  private mesh: Mesh;
  private mat: MeshBasicNodeMaterial;
  private opacity = uniform(0.55);
  private pending: BuildCmd | null = null;
  private validateSeq = 0;

  constructor() {
    this.mat = new MeshBasicNodeMaterial();
    this.mat.colorNode = attribute('color', 'vec3');
    this.mat.opacityNode = this.opacity; this.mat.transparent = true; this.mat.depthWrite = false; this.mat.fog = false;
    this.mesh = new Mesh(new GeoBuilder().build(), this.mat);
    this.mesh.renderOrder = 20; this.mesh.frustumCulled = false;
    session.game?.engine.scene.add(this.mesh);
    void Color;
  }

  private ground(x: number, y: number): [number, number] | null { const g = session.game?.engine.groundAt(x, y); return g ? [g.x, g.z] : null; }

  /** Ajuste a rejilla y a ángulos de 45º desde el punto anterior. */
  private snapPoint(p: [number, number], from?: [number, number]): [number, number] {
    let [x, z] = [snap(p[0]), snap(p[1])];
    if (from) {
      const dx = x - from[0], dz = z - from[1]; const l = Math.hypot(dx, dz);
      // Dedo: ángulos de 45°. Apple Pencil (más preciso): ángulos de 15°.
      const step = this.precise ? Math.PI / 12 : Math.PI / 4;
      const a = Math.round(Math.atan2(dz, dx) / step) * step;
      x = snap(from[0] + Math.cos(a) * l); z = snap(from[1] + Math.sin(a) * l);
    }
    // Imán a extremos existentes de calles y a pistas
    const L = session.game?.client.layout;
    if (L) {
      let best = 14;
      for (const t of L.taxiways) for (const [px, pz] of [[t.ax, t.az], [t.bx, t.bz]] as const) { const d = Math.hypot(px - x, pz - z); if (d < best) { best = d; x = px; z = pz; } }
      for (const r of L.runways) if (Math.abs(z - r.az) < 16 && x > Math.min(r.ax, r.bx) - 5 && x < Math.max(r.ax, r.bx) + 5) z = r.az;
    }
    return [x, z];
  }

  private precise = false;
  begin(sx: number, sy: number, precise: boolean): void {
    this.precise = precise;
    const tool = ui.get().tool; const g = this.ground(sx, sy); if (!tool || !g) return;
    this.active = true;
    if (tool.kind === 'taxiway') { const p = this.snapPoint(g); this.pts = [p, p]; }
    else this.update(sx, sy);
  }

  update(sx: number, sy: number): void {
    const tool = ui.get().tool; const g = this.ground(sx, sy); if (!tool || !g) return;
    if (tool.kind === 'taxiway') {
      const last = this.pts[this.pts.length - 2]!;
      const p = this.snapPoint(g, last);
      // Nuevo vértice cuando cambia claramente de dirección
      const cur = this.pts[this.pts.length - 1]!;
      const d1 = Math.atan2(cur[1] - last[1], cur[0] - last[0]), d2 = Math.atan2(p[1] - last[1], p[0] - last[0]);
      if (this.pts.length >= 2 && Math.hypot(cur[0] - last[0], cur[1] - last[1]) > 30 && Math.abs(d1 - d2) > 0.3) this.pts.push(p);
      else this.pts[this.pts.length - 1] = p;
      this.pending = { t: 'taxiway', pts: this.pts.slice() };
    } else if (tool.kind === 'stand') this.pending = { t: 'stand', x: g[0], z: g[1], size: tool.size };
    else if (tool.kind === 'building') this.pending = { t: 'building', kind: tool.building as BuildingKind, x: g[0], z: g[1], rot: ui.get().rot };
    else if (tool.kind === 'demolish') this.pending = null;
    void this.validate();
  }

  private async validate(): Promise<void> {
    const c = this.pending; const g = session.game; if (!c || !g) return;
    const seq = ++this.validateSeq;
    const r = await g.client.validate(c);
    if (seq !== this.validateSeq) return;
    ui.set({ preview: { ok: r.ok, cost: r.cost ?? 0, reason: r.reason } });
    this.drawPreview(c, r.ok, r.segs, r.stand as StandL | undefined);
  }

  private drawPreview(c: BuildCmd, ok: boolean, segs?: Array<{ ok: boolean }>, stand?: StandL): void {
    const b = new GeoBuilder();
    if (c.t === 'taxiway') {
      const pts = c.pts;
      for (let i = 0; i + 1 < pts.length; i++) b.strip(pts[i]![0], pts[i]![1], pts[i + 1]![0], pts[i + 1]![1], 19, 0.4, segs?.[i]?.ok === false ? BAD : OK);
      for (const p of pts) b.disc(p[0], p[1], 10, 0.42, 16, ok ? OK : BAD);
    } else if (c.t === 'stand') {
      const s = stand; const [w, d] = standDims(c.size);
      if (s) { b.rect(s.x, s.z, w / 2, d / 2, s.heading, 0.4, ok ? OK : BAD); b.ribbon([[s.lx, s.lz], [s.x, s.z]], 1.2, 0.45, ok ? OK : BAD); }
      else b.rect(c.x, c.z, w / 2, d / 2, 0, 0.4, BAD);
    } else if (c.t === 'building') {
      const def = BUILDINGS[c.kind];
      b.box(snap(c.x), 0.3, snap(c.z), def.w, Math.min(def.h, 14), def.d, c.rot, ok ? OK : BAD);
    }
    this.mesh.geometry.dispose();
    this.mesh.geometry = b.build();
    this.mesh.visible = true;
  }

  async end(sx: number, sy: number): Promise<void> {
    const tool = ui.get().tool;
    this.active = false;
    if (tool?.kind === 'demolish') { await this.demolishAt(sx, sy); return; }
    if (!this.pending) return;
    // Calles: se confirman al soltar si son válidas; puestos y edificios también (un toque = colocar).
    const c = this.pending; this.pending = null;
    const ok = await cmd({ t: 'build', cmd: c });
    if (ok) { this.clear(); session.game?.world?.flashBuild(c); }
    else this.clear();
  }

  private async demolishAt(sx: number, sy: number): Promise<void> {
    const g = this.ground(sx, sy); const L = session.game?.client.layout; if (!g || !L) return;
    let best = -1, bd = 30;
    for (const s of L.stands) { const d = Math.hypot(s.x - g[0], s.z - g[1]); if (d < bd) { bd = d; best = s.id; } }
    for (const b of L.buildings) { if (Math.abs(b.x - g[0]) < b.w / 2 && Math.abs(b.z - g[1]) < b.d / 2) { best = b.id; bd = 0; } }
    if (best < 0) for (const t of L.taxiways) {
      const dx = t.bx - t.ax, dz = t.bz - t.az; const l2 = dx * dx + dz * dz; const u = Math.max(0, Math.min(1, ((g[0] - t.ax) * dx + (g[1] - t.az) * dz) / l2));
      const d = Math.hypot(t.ax + dx * u - g[0], t.az + dz * u - g[1]); if (d < 12) { best = t.id; break; }
    }
    if (best >= 0) await cmd({ t: 'build', cmd: { t: 'demolish', id: best } });
  }

  cancelStroke(): void { this.active = false; this.pending = null; this.clear(); }
  clear(): void { this.mesh.visible = false; ui.set({ preview: null }); }
}
