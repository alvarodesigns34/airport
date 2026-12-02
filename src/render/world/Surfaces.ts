import { Group, Mesh, type Texture } from 'three';
import type { MeshToonNodeMaterial } from 'three/webgpu';
import { toonMat } from '../materials/toon';
import { attribute, float, mix, positionWorld, texture, uniform, uv, vec3, smoothstep } from 'three/tsl';
import { buildGraph } from '../../sim/ground/graph';
import { buildSmoothPath } from '../../sim/ground/path';
import { projectOnSegment, type Layout, type RunwayL } from '../../sim/layout';
import { standDims } from '../../sim/build';
import { ledger } from '../ledger';
import { GeoBuilder } from '../procedural/geom';
import { canvasTexture, getNoiseTexture } from '../procedural/textures';

const Y = { twy: 0.06, apron: 0.05, junction: 0.07, rwy: 0.09, mark: 0.12, text: 0.13 };
const YELLOW: [number, number, number] = [1.0, 0.658, 0.044];
const WHITE: [number, number, number] = [0.92, 0.92, 0.9];
const RED: [number, number, number] = [0.75, 0.12, 0.08];

/** Textura de marcas de pista dibujada en canvas (umbral, designadores, eje, TDZ, goma). */
function runwayTexture(r: RunwayL, seed: number): { tex: Texture; len: number; width: number } {
  const len = Math.hypot(r.bx - r.ax, r.bz - r.az);
  const width = r.width + 14; // con márgenes
  const pxPerM = Math.min(3, 4096 / len), pyPerM = 6;
  const W = Math.round(len * pxPerM), H = Math.round(width * pyPerM);
  const tex = canvasTexture(`runway-${r.id}-${Math.round(len)}`, W, H, (c) => {
    const X = (m: number) => m * pxPerM, Yp = (m: number) => (m + width / 2) * pyPerM; // y en metros desde el eje
    c.fillStyle = '#4A5160'; c.fillRect(0, 0, W, H);
    // Márgenes (shoulders) algo más claros
    c.fillStyle = '#5F6676'; c.fillRect(0, 0, W, Yp(-r.width / 2)); c.fillRect(0, Yp(r.width / 2), W, H - Yp(r.width / 2));
    // Variación por losas y parches
    let s = seed;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < len / 25; i++) { c.fillStyle = `rgba(${rnd() > 0.5 ? '20,20,20' : '90,90,88'},${0.05 + rnd() * 0.08})`; c.fillRect(X(rnd() * len), Yp(-r.width / 2 + rnd() * r.width * 0.8), X(8 + rnd() * 40), (2 + rnd() * 8) * pyPerM); }
    // Marcas de goma en zonas de toma de contacto
    for (const end of [0, 1]) for (let i = 0; i < 220; i++) {
      const d = 200 + rnd() * 450; const xm = end === 0 ? d : len - d;
      c.strokeStyle = `rgba(10,10,10,${0.05 + rnd() * 0.12})`; c.lineWidth = (0.6 + rnd() * 1.5) * pyPerM;
      const ym = (rnd() - 0.5) * 9;
      c.beginPath(); c.moveTo(X(xm), Yp(ym)); c.lineTo(X(xm + (end === 0 ? 1 : -1) * (20 + rnd() * 60)), Yp(ym + (rnd() - 0.5) * 1.5)); c.stroke();
    }
    c.fillStyle = '#FFFFFF';
    // Bordes
    c.fillRect(0, Yp(-r.width / 2), W, 0.9 * pyPerM); c.fillRect(0, Yp(r.width / 2 - 0.9), W, 0.9 * pyPerM);
    // Eje discontinuo 30/20
    for (let m = 70; m < len - 70; m += 50) c.fillRect(X(m), Yp(-0.45), X(30), 0.9 * pyPerM);
    for (const end of [0, 1] as const) {
      const at = (m: number) => (end === 0 ? m : len - m);
      const rect = (m0: number, m1: number, y0: number, y1: number) => { const a = at(m0), b = at(m1); c.fillRect(X(Math.min(a, b)), Yp(y0), X(Math.abs(b - a)), (y1 - y0) * pyPerM); };
      // Barra de umbral y teclas de piano
      rect(3, 4.5, -r.width / 2 + 1, r.width / 2 - 1);
      const keys = r.width >= 40 ? 6 : r.width >= 28 ? 4 : 3;
      for (let k = 0; k < keys; k++) { const y = 1.8 + k * 3.4; rect(6, 36, y, y + 1.8); rect(6, 36, -y - 1.8, -y); }
      // Designador
      c.save();
      const name = r.name[end];
      const cx = X(at(62)), cy = Yp(0);
      c.translate(cx, cy); c.rotate(end === 0 ? Math.PI / 2 : -Math.PI / 2); c.scale(pyPerM / pxPerM, 1);
      c.font = `bold ${Math.round(16 * pxPerM)}px "DejaVu Sans", Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(name, 0, 0);
      c.restore();
      // Punto de visada y TDZ
      rect(300, 345, 3.2, 8.2); rect(300, 345, -8.2, -3.2);
      for (const d of [150, 450, 600]) { if (d + 22 > len / 2) continue; for (let k = 0; k < (d === 150 ? 3 : 2); k++) { const y = 3.2 + k * 2.2; rect(d, d + 22, y, y + 1.6); rect(d, d + 22, -y - 1.6, -y); } }
    }
  });
  return { tex, len, width };
}

/** Atlas de números (puestos) en canvas. */
let numberAtlas: Texture | null = null;
function getNumberAtlas(): Texture {
  if (numberAtlas) return numberAtlas;
  numberAtlas = canvasTexture('numbers', 1024, 64, (c) => {
    c.clearRect(0, 0, 1024, 64); c.fillStyle = '#ffffff';
    c.font = 'bold 54px "DejaVu Sans", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < 16; i++) c.fillText(i < 10 ? String(i) : 'ABCDEF'[i - 10]!, i * 64 + 32, 34);
  });
  return numberAtlas;
}

export class Surfaces {
  group = new Group();
  wet = uniform(0); snow = uniform(0);
  private asphaltMat: MeshToonNodeMaterial;
  private concreteMat: MeshToonNodeMaterial;
  private markMat: MeshToonNodeMaterial;
  private textMat: MeshToonNodeMaterial;
  /** Material + textura por pista: la textura solo se regenera si cambia la pista, y la anterior se libera. */
  private rwyMats = new Map<number, { mat: MeshToonNodeMaterial; key: string; tex: Texture; node: ReturnType<typeof texture>; len: number; width: number }>();
  road: Array<[number, number]> = [];

  constructor() {
    const noise = getNoiseTexture();
    const n1 = texture(noise, positionWorld.xz.mul(1 / 40)).g, n2 = texture(noise, positionWorld.xz.mul(1 / 6)).b;
    const wetDark = float(1).sub(this.wet.mul(0.35));
    const snowMix = (base: Parameters<typeof mix>[0]) => mix(base, vec3(0.8, 0.82, 0.86), this.snow.mul(smoothstep(0.35, 0.65, n1.add(this.snow.mul(0.6)))));
    this.asphaltMat = toonMat();
    this.asphaltMat.colorNode = snowMix(vec3(0.262, 0.275, 0.319).mul(n1.mul(0.35).add(0.82)).mul(n2.mul(0.25).add(0.88)).mul(wetDark));
    this.asphaltMat.polygonOffset = true; this.asphaltMat.polygonOffsetFactor = -1; this.asphaltMat.polygonOffsetUnits = -2;
    this.concreteMat = toonMat();
    // Losas de hormigón con juntas cada 5 m
    const joints = smoothstep(0.485, 0.498, positionWorld.x.div(12).fract().sub(0.5).abs()).max(smoothstep(0.485, 0.498, positionWorld.z.div(12).fract().sub(0.5).abs()));
    this.concreteMat.colorNode = snowMix(vec3(0.479, 0.503, 0.565).mul(n1.mul(0.25).add(0.85)).mul(n2.mul(0.15).add(0.92)).mul(float(1).sub(joints.mul(0.18))).mul(wetDark));
    this.concreteMat.polygonOffset = true; this.concreteMat.polygonOffsetFactor = -1; this.concreteMat.polygonOffsetUnits = -1;
    this.markMat = toonMat();
    this.markMat.colorNode = attribute('color', 'vec3').mul(n2.mul(0.2).add(0.85)).mul(wetDark).mul(float(1).sub(this.snow.mul(0.7)));
    this.markMat.polygonOffset = true; this.markMat.polygonOffsetFactor = -3; this.markMat.polygonOffsetUnits = -4;
    this.textMat = toonMat();
    const t = texture(getNumberAtlas(), uv());
    this.textMat.colorNode = vec3(...YELLOW).mul(wetDark);
    this.textMat.opacityNode = t.a.mul(float(1).sub(this.snow.mul(0.7)));
    this.textMat.transparent = true; this.textMat.depthWrite = false;
    this.textMat.polygonOffset = true; this.textMat.polygonOffsetFactor = -4; this.textMat.polygonOffsetUnits = -5;
  }

  private runwayMaterial(r: RunwayL): { mat: MeshToonNodeMaterial; len: number; width: number } {
    const key = JSON.stringify(r);
    const prev = this.rwyMats.get(r.id);
    if (prev && prev.key === key) return prev;
    const { tex, len, width } = runwayTexture(r, r.id * 977);
    if (prev) {
      // Mismo material y mismo grafo de nodos: solo cambia la textura (sin recompilar el shader).
      prev.tex.dispose(); prev.node.value = tex;
      if (Math.round(prev.len) !== Math.round(len)) ledger.remove(`tex:runway-${r.id}-${Math.round(prev.len)}`);
      Object.assign(prev, { key, tex, len, width });
      return prev;
    }
    const mat = toonMat();
    const noise = getNoiseTexture();
    const n = texture(noise, positionWorld.xz.mul(1 / 7)).b, n2 = texture(noise, positionWorld.xz.mul(1 / 60)).g;
    const node = texture(tex, uv());
    const col = node.rgb.mul(n.mul(0.22).add(0.86)).mul(n2.mul(0.2).add(0.9)).mul(float(1).sub(this.wet.mul(0.35)));
    mat.colorNode = mix(col, vec3(0.8, 0.82, 0.86), this.snow.mul(smoothstep(0.3, 0.7, n2.add(this.snow.mul(0.5)))));
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -3;
    const e = { mat, key, tex, node, len, width };
    this.rwyMats.set(r.id, e);
    return e;
  }

  /** Libera las texturas de pista propias (al cambiar de escenario). */
  dispose(): void { for (const e of this.rwyMats.values()) { e.tex.dispose(); e.mat.dispose(); } this.rwyMats.clear(); }

  rebuild(layout: Layout): void {
    for (const c of [...this.group.children]) { const m = c as Mesh; m.geometry.dispose(); this.group.remove(c); }
    // Pistas eliminadas: liberar su textura y material.
    for (const [id, e] of this.rwyMats) if (!layout.runways.some((r) => r.id === id)) { e.tex.dispose(); e.mat.dispose(); this.rwyMats.delete(id); }
    const g = buildGraph(layout);
    // Pistas
    for (const r of layout.runways) {
      const { mat: rwyMat, len, width } = this.runwayMaterial(r);
      const b = new GeoBuilder();
      const dx = (r.bx - r.ax) / len, dz = (r.bz - r.az) / len;
      // UV: u a lo largo (0..1), v a lo ancho (0..1)
      const nx = -dz * width / 2, nz = dx * width / 2;
      const i0 = b.vertex(r.ax + nx, Y.rwy, r.az + nz, 0, 1, 0, 0, 1), i1 = b.vertex(r.ax - nx, Y.rwy, r.az - nz, 0, 1, 0, 0, 0);
      const i2 = b.vertex(r.bx - nx, Y.rwy, r.bz - nz, 0, 1, 0, 1, 0), i3 = b.vertex(r.bx + nx, Y.rwy, r.bz + nz, 0, 1, 0, 1, 1);
      b.quad(i0, i3, i2, i1);
      // Zonas de seguridad de fin de pista (RESA/blast pad) con chevrons
      const geo = b.build(); ledger.geometry(`rwy${r.id}`, geo);
      const mesh = new Mesh(geo, rwyMat); mesh.receiveShadow = true; this.group.add(mesh);
    }
    const tw = new GeoBuilder(), ap = new GeoBuilder(), mk = new GeoBuilder(), tx = new GeoBuilder();
    const isApron = (t: { ax: number; az: number; bx: number; bz: number }) => layout.stands.some((s) => projectOnSegment(s.lx, s.lz, t.ax, t.az, t.bx, t.bz).d < 1);
    for (const t of layout.taxiways) {
      if (isApron(t)) ap.strip(t.ax, t.az, t.bx, t.bz, 34, Y.apron);
      else tw.strip(t.ax, t.az, t.bx, t.bz, 19, Y.twy);
    }
    const apronTw = layout.taxiways.filter(isApron);
    for (const n of g.nodes) {
      if (n.kind === 'rwy' || n.edges.length < 2) continue;
      if (apronTw.some((t) => projectOnSegment(n.x, n.z, t.ax, t.az, t.bx, t.bz).d < 1)) continue;
      tw.disc(n.x, n.z, 13, Y.junction, 20);
    }
    // Puestos: losa de hormigón, línea de guiado, barra de parada, caja roja y número
    for (const s of layout.stands) {
      const [w, d] = standDims(s.size);
      ap.rect(s.x, s.z, w / 2 + 3, d / 2 + 4, s.heading, Y.apron);
      mk.ribbon([[s.lx, s.lz], [s.x + Math.sin(s.heading) * d * 0.3, s.z + Math.cos(s.heading) * d * 0.3]], 0.35, Y.mark, YELLOW);
      const sx = s.x + Math.sin(s.heading) * d * 0.3, sz = s.z + Math.cos(s.heading) * d * 0.3;
      mk.rect(sx, sz, 2.2, 0.3, s.heading, Y.mark, YELLOW);
      // Límite de equipos (rojo)
      const c = Math.cos(s.heading), sn = Math.sin(s.heading);
      const corners: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([u, v]) => [s.x + u! * (w / 2 + 2) * c + v! * (d / 2 + 2) * sn, s.z - u! * (w / 2 + 2) * sn + v! * (d / 2 + 2) * c]);
      mk.ribbon(corners, 0.25, Y.mark, RED, 1.5, 1.0);
      // Número pintado al inicio de la línea de guiado
      const digits = s.name.split('');
      const nx = s.x - Math.sin(s.heading) * (d / 2 - 2), nz = s.z - Math.cos(s.heading) * (d / 2 - 2);
      digits.forEach((ch, k) => {
        const idx = Math.max(0, '0123456789ABCDEF'.indexOf(ch));
        const off = (k - (digits.length - 1) / 2) * 3.2;
        tx.rect(nx + Math.cos(s.heading) * off, nz - Math.sin(s.heading) * off, 1.6, 2.4, s.heading + Math.PI, Y.text, [1, 1, 1], [idx / 16, 0, (idx + 1) / 16, 1]);
      });
    }
    // Líneas de eje de rodaje (amarillas) con curvas en intersecciones
    const done = new Set<string>();
    for (const n of g.nodes) {
      for (const e of n.edges) {
        if (e.runway >= 0) continue;
        const key = n.id < e.to ? `${n.id}-${e.to}` : `${e.to}-${n.id}`; if (done.has(key)) continue; done.add(key);
        const m = g.nodes[e.to]!;
        const trimA = n.edges.length > 2 || n.kind === 'rwy' ? 14 : 0, trimB = m.edges.length > 2 || m.kind === 'rwy' ? 14 : 0;
        const l = e.len; if (l <= trimA + trimB) continue;
        const ux = (m.x - n.x) / l, uz = (m.z - n.z) / l;
        mk.ribbon([[n.x + ux * trimA, n.z + uz * trimA], [m.x - ux * trimB, m.z - uz * trimB]], 0.3, Y.mark, YELLOW);
      }
      // Curvas de enlace entre cada par de aristas que se encuentran en el nodo
      if (n.edges.length >= 2 && n.kind !== 'rwy') {
        for (let i = 0; i < n.edges.length; i++) for (let j = i + 1; j < n.edges.length; j++) {
          const a = g.nodes[n.edges[i]!.to]!, b = g.nodes[n.edges[j]!.to]!;
          const la = Math.hypot(a.x - n.x, a.z - n.z), lb = Math.hypot(b.x - n.x, b.z - n.z);
          const pa: [number, number] = [n.x + (a.x - n.x) / la * 14, n.z + (a.z - n.z) / la * 14];
          const pb: [number, number] = [n.x + (b.x - n.x) / lb * 14, n.z + (b.z - n.z) / lb * 14];
          const p = buildSmoothPath([pa, [n.x, n.z], pb], [-1, -1, -1], 14);
          mk.ribbon(p.xs.map((x, k) => [x, p.zs[k]!] as [number, number]), 0.3, Y.mark, YELLOW);
        }
      }
      // Línea de espera (holdline): 2 continuas + 2 discontinuas
      if (n.hold) {
        const r = n.edges.map((e) => g.nodes[e.to]!).find((x) => x.kind === 'rwy');
        const other = n.edges.map((e) => g.nodes[e.to]!).find((x) => x.kind !== 'rwy');
        const ref = r ?? other; if (!ref) continue;
        const dx = (ref.x - n.x), dz = (ref.z - n.z); const l = Math.hypot(dx, dz) || 1;
        const ux = dx / l, uz = dz / l, px = -uz, pz = ux;
        const sign = r ? 1 : -1;
        for (let k = 0; k < 4; k++) {
          const off = (k * 0.9 - 1.35) * sign;
          const cx = n.x + ux * off, cz = n.z + uz * off;
          mk.ribbon([[cx - px * 9.5, cz - pz * 9.5], [cx + px * 9.5, cz + pz * 9.5]], 0.32, Y.mark, YELLOW, k < 2 ? 0 : 1, k < 2 ? 0 : 0.9);
        }
      }
    }
    // Plataforma: marcas blancas de calles de servicio junto a los puestos
    for (const t of layout.taxiways) {
      if (!isApron(t)) continue;
      const dx = t.bx - t.ax, dz = t.bz - t.az; const l = Math.hypot(dx, dz) || 1; const ox = dz / l * 19, oz = -dx / l * 19;
      mk.ribbon([[t.ax + ox, t.az + oz], [t.bx + ox, t.bz + oz]], 0.2, Y.mark, WHITE, 3, 2);
    }
    // Carretera de acceso (lado tierra) con línea central discontinua
    for (let i = 0; i + 1 < this.road.length; i++) { const [ax, az] = this.road[i]!, [bx, bz] = this.road[i + 1]!; tw.strip(ax, az, bx, bz, 9, Y.twy * 0.5); tw.disc(bx, bz, 4.5, Y.twy * 0.5, 12); }
    mk.ribbon(this.road, 0.15, Y.mark, WHITE, 3, 6);
    const add = (b: GeoBuilder, mat: MeshToonNodeMaterial, key: string) => {
      if (b.empty) return; const geo = b.build(); ledger.geometry(key, geo);
      const m = new Mesh(geo, mat); m.receiveShadow = true; m.renderOrder = 1; this.group.add(m);
    };
    add(ap, this.concreteMat, 'apron'); add(tw, this.asphaltMat, 'taxiways'); add(mk, this.markMat, 'markings'); add(tx, this.textMat, 'standText');
  }
}
