import { Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, Euler, type Texture } from 'three';
import type { MeshToonNodeMaterial } from 'three/webgpu';
import { toonMat } from '../materials/toon';
import { attribute, float, mix, positionWorld, smoothstep, texture, uniform, uv, vec3, abs, normalWorld } from 'three/tsl';
import { BUILDINGS } from '../../sim/data/buildings';
import type { BuildingL, Layout } from '../../sim/layout';
import { heightAt, isWater, type TerrainKind } from '../../sim/terrain';
import { ledger } from '../ledger';
import { GeoBuilder } from '../procedural/geom';
import { canvasTexture, getNoiseTexture } from '../procedural/textures';

type RGB = [number, number, number];
const CONCRETE: RGB = [0.815, 0.776, 0.701], LIGHT: RGB = [0.905, 0.88, 0.823], DARK: RGB = [0.044, 0.054, 0.093], COPPER: RGB = [1.0, 0.195, 0.1], RED: RGB = [1.0, 0.105, 0.105], WHITE: RGB = [0.93, 0.93, 0.888], ROOF: RGB = [0.723, 0.768, 0.823], TANK: RGB = [1.0, 1.0, 1.0], ORANGE: RGB = [1.0, 0.254, 0.014];

/** Rotación local → mundo de un edificio. */
function place(b: BuildingL) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  return (lx: number, lz: number): [number, number] => [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
}

export class Buildings {
  group = new Group();
  interior = new Group();
  roofs = new Group();
  night = uniform(0); snow = uniform(0); wet = uniform(0); cut = uniform(0);
  private matSolid: MeshToonNodeMaterial;
  private matGlass: MeshToonNodeMaterial;
  private matMetal: MeshToonNodeMaterial;
  private matSign: MeshToonNodeMaterial | null = null;
  scenery = new Group();
  constructor(private terrain: TerrainKind, private airportName: string) {
    const noise = getNoiseTexture();
    const n = texture(noise, positionWorld.xz.mul(1 / 9)).b;
    const snowTop = this.snow.mul(smoothstep(0.6, 0.9, normalWorld.y));
    this.matSolid = toonMat();
    this.matSolid.colorNode = mix(attribute('color', 'vec3').mul(n.mul(0.15).add(0.9)), vec3(0.85, 0.87, 0.9), snowTop);
    // Vidrio: muro cortina con montantes; de noche se ilumina el interior.
    this.matGlass = toonMat();
    const u = uv();
    const mull = smoothstep(0.44, 0.48, abs(u.x.div(3).fract().sub(0.5))).max(smoothstep(0.42, 0.47, abs(u.y.div(3.8).fract().sub(0.5))));
    const lit = smoothstep(0.35, 0.65, texture(noise, u.mul(vec3(0.05, 0.13, 0).xy)).a);
    this.matGlass.colorNode = mix(vec3(0.159, 0.651, 0.745), vec3(0.905, 0.88, 0.823), mull);
    this.matGlass.emissiveNode = vec3(1.0, 0.82, 0.58).mul(this.night).mul(float(1).sub(mull)).mul(lit.mul(0.9).add(0.25)).mul(1.2);
    this.matMetal = toonMat();
    this.matMetal.colorNode = mix(attribute('color', 'vec3'), vec3(0.85, 0.87, 0.9), snowTop);
  }

  rebuild(layout: Layout): void {
    for (const grp of [this.group, this.interior, this.roofs]) for (const c of [...grp.children]) { (c as Mesh).geometry?.dispose(); if ((c as InstancedMesh).isInstancedMesh) (c as InstancedMesh).dispose(); grp.remove(c); }
    const solid = new GeoBuilder(), glass = new GeoBuilder(), metal = new GeoBuilder(), roof = new GeoBuilder(), inner = new GeoBuilder(), sign = new GeoBuilder();
    for (const b of layout.buildings) this.buildOne(b, solid, glass, metal, roof, inner, sign);
    // Torres de iluminación de plataforma (una por puesto, en la esquina trasera).
    for (const st of layout.stands) {
      const c = Math.cos(st.heading), sn = Math.sin(st.heading); const lx = 20, lz = 22;
      const x = st.x + lx * c + lz * sn, z = st.z - lx * sn + lz * c;
      metal.cylinder(x, 0, z, 0.35, 20, 6, [0.55, 0.56, 0.58]);
      metal.box(x, 20, z, 3.2, 0.9, 1.0, st.heading, [0.25, 0.26, 0.28]);
    }
    const add = (gb: GeoBuilder, mat: MeshToonNodeMaterial, key: string, grp: Group, shadow = true) => {
      if (gb.empty) return; const g = gb.build(); ledger.geometry(key, g);
      const m = new Mesh(g, mat); m.castShadow = shadow; m.receiveShadow = true; grp.add(m);
    };
    add(solid, this.matSolid, 'bld-solid', this.group); add(glass, this.matGlass, 'bld-glass', this.group); add(metal, this.matMetal, 'bld-metal', this.group);
    add(roof, this.matSolid, 'bld-roof', this.roofs); add(inner, this.matSolid, 'bld-inner', this.interior, false);
    if (!sign.empty) { const g = sign.build(); ledger.geometry('bld-sign', g); this.group.add(new Mesh(g, this.signMaterial())); }
  }

  private signMaterial(): MeshToonNodeMaterial {
    if (this.matSign) return this.matSign;
    const tex: Texture = canvasTexture('sign', 1024, 128, (c) => {
      c.clearRect(0, 0, 1024, 128); c.fillStyle = '#ffffff'; c.font = 'bold 84px "DejaVu Sans", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(this.airportName.toUpperCase(), 512, 66);
    });
    const m = toonMat();
    const t = texture(tex, uv());
    m.colorNode = vec3(0.92, 0.92, 0.9); m.opacityNode = t.a; m.transparent = true;
    m.emissiveNode = vec3(1, 0.95, 0.85).mul(t.a).mul(this.night.mul(2.5).add(0.05));
    this.matSign = m; return m;
  }

  private buildOne(b: BuildingL, solid: GeoBuilder, glass: GeoBuilder, metal: GeoBuilder, roof: GeoBuilder, inner: GeoBuilder, sign: GeoBuilder): void {
    const P = place(b); const def = BUILDINGS[b.kind]; const r = b.rot;
    const at = (lx: number, lz: number) => P(lx, lz);
    switch (b.kind) {
      case 'terminal': {
        const w = b.w, d = b.d, h = def.h;
        let [x, z] = at(0, 0);
        solid.box(x, 0, z, w + 2, 0.8, d + 2, r, LIGHT);
        // Fachadas de vidrio (lado aire -Z y lado tierra +Z) entre pilares
        [x, z] = at(0, -d / 2 + 0.2); glass.box(x, 0.8, z, w - 2, h - 2.4, 0.4, r, WHITE);
        [x, z] = at(0, d / 2 - 0.2); glass.box(x, 0.8, z, w - 2, h - 2.4, 0.4, r, WHITE);
        // Testeros macizos
        for (const sx of [-1, 1]) { [x, z] = at(sx * (w / 2 - 1), 0); solid.box(x, 0.8, z, 2, h - 0.8, d, r, CONCRETE); }
        for (let k = -3; k <= 3; k++) { for (const sz of [-1, 1]) { [x, z] = at(k * w / 7, sz * (d / 2 - 0.2)); solid.box(x, 0.8, z, 0.6, h - 2.4, 0.7, r, DARK); } }
        // Cubierta en bóveda de chapa clara con gran voladizo (oculta en vista de corte)
        [x, z] = at(0, 0); roof.vault(x, h - 1.4, z, w + 6, d + 12, 4.5, r, [1.0, 0.195, 0.1], 14);
        roof.box(x, h - 1.9, z, w + 6, 0.5, d + 12, r, [0.3, 0.31, 0.33]);
        // Lucernario longitudinal y maquinaria
        roof.box(x, h + 2.6, z, w * 0.75, 0.6, 2.6, r, [0.16, 0.22, 0.27]);
        for (let k = 0; k < 3; k++) { [x, z] = at(-w * 0.28 + k * 8, d * 0.3); roof.box(x, h + 1.2, z, 3.2, 1.4, 2.4, r, [0.55, 0.55, 0.56]); }
        // Pilares inclinados que sujetan el voladizo
        for (let k = -3; k <= 3; k++) for (const sz of [-1, 1]) { [x, z] = at(k * w / 7, sz * (d / 2 + 4.5)); solid.box(x, 0.8, z, 0.5, h - 2.6, 0.5, r, [0.55, 0.55, 0.56]); }
        // Marquesina de llegadas (lado tierra) y franja de acera
        [x, z] = at(0, d / 2 + 9); metal.box(x, 4, z, w * 0.8, 0.35, 6, r, [0.42, 0.43, 0.45]);
        [x, z] = at(0, d / 2 + 6); solid.box(x, 0, z, w + 4, 0.25, 6, r, [0.6, 0.59, 0.56]);
        // Fingers en lado aire: módulo de embarque saliente con cristal
        for (const sx of [-0.28, 0.28]) { [x, z] = at(sx * w, -d / 2 - 5); solid.box(x, 0.8, z, 10, 5.5, 10, r, CONCRETE); [x, z] = at(sx * w, -d / 2 - 10.2); glass.box(x, 1.4, z, 9, 4.2, 0.4, r, WHITE); }
        // Banda de cobre (acento)
        [x, z] = at(0, d / 2 + 6.2); solid.box(x, h - 2.8, z, w + 6, 1.1, 0.4, r, COPPER);
        // Rótulo con el nombre del aeropuerto (lado tierra)
        const [sx0, sz0] = at(-w * 0.32, d / 2 + 6.45), [sx1, sz1] = at(w * 0.32, d / 2 + 6.45);
        const sb = sign; const y0 = h - 2.75, y1 = h - 1.75;
        const nx = Math.sin(r), nz = Math.cos(r);
        const i0 = sb.vertex(sx0, y0, sz0, nx, 0, nz, 0, 0), i1 = sb.vertex(sx1, y0, sz1, nx, 0, nz, 1, 0), i2 = sb.vertex(sx1, y1, sz1, nx, 0, nz, 1, 1), i3 = sb.vertex(sx0, y1, sz0, nx, 0, nz, 0, 1);
        sb.quad(i0, i1, i2, i3);
        // Interior (vista en corte): suelo, mostradores, asientos, cafetería
        [x, z] = at(0, 0); inner.box(x, 0.8, z, w - 3, 0.1, d - 1.5, r, [0.62, 0.6, 0.56]);
        const m = b.modules ?? {};
        const desks = Math.min(16, Math.max(2, m.checkin ?? 2));
        for (let k = 0; k < desks; k++) { [x, z] = at(-w / 2 + 6 + k * ((w - 12) / Math.max(1, desks - 1)), d * 0.22); inner.box(x, 0.9, z, 1.8, 1.1, 0.8, r, [0.2, 0.32, 0.38]); }
        for (let row = 0; row < 3; row++) for (let k = 0; k < 6; k++) { [x, z] = at(-w * 0.25 + k * 3.6, -d * 0.18 - row * 2.4); inner.box(x, 0.9, z, 3, 0.5, 0.7, r, [0.18, 0.2, 0.24]); }
        [x, z] = at(-w * 0.4, -d * 0.2); inner.box(x, 0.9, z, 6, 1.1, 2, r, [0.45, 0.25, 0.12]);
        break;
      }
      case 'tower': {
        const [x, z] = at(0, 0);
        solid.box(x, 0, z, 12, 3, 12, r, CONCRETE);
        solid.cylinder(x, 3, z, 2.6, def.h - 9, 14, LIGHT, false);
        solid.cylinder(x, def.h - 6, z, 5.5, 0.8, 14, CONCRETE);
        glass.cylinder(x, def.h - 5.2, z, 5.2, 3.6, 10, WHITE, false);
        solid.cylinder(x, def.h - 1.6, z, 5.8, 0.6, 14, DARK);
        metal.cylinder(x, def.h - 1, z, 0.12, 4, 6, [0.8, 0.8, 0.8]);
        break;
      }
      case 'hangar': {
        const w = b.w, d = b.d, h = def.h;
        let [x, z] = at(0, 0);
        solid.box(x, 0, z, w, 4, d, r, CONCRETE);
        // Cubierta curva de chapa (bóveda transversal)
        [x, z] = at(0, 0); metal.vault(x, 4, z, d, w, h - 4, r + Math.PI / 2, ROOF, 12);
        [x, z] = at(0, -d / 2); metal.box(x, 0, z, w * 0.86, 9, 0.5, r, [0.4, 0.42, 0.45]);
        break;
      }
      case 'fuel_depot': {
        let [x, z] = at(0, 0); solid.box(x, 0, z, b.w, 0.6, b.d, r, CONCRETE);
        for (const [lx, lz] of [[-8, 2], [0, 2], [8, 2]] as const) { [x, z] = at(lx, lz); metal.cylinder(x, 0.6, z, 3.4, 6.2, 16, TANK); }
        [x, z] = at(0, -6.5); solid.box(x, 0.6, z, 10, 3, 4, r, [0.62, 0.6, 0.55]);
        break;
      }
      case 'fire_station': {
        let [x, z] = at(0, 0); solid.box(x, 0, z, b.w, def.h, b.d, r, [0.7, 0.68, 0.64]);
        for (let k = -1; k <= 1; k++) { [x, z] = at(k * 8.5, -b.d / 2 - 0.1); solid.box(x, 0, z, 6.5, 5, 0.3, r, RED); }
        [x, z] = at(b.w / 2 - 3, b.d / 2 - 3); solid.box(x, 0, z, 4, def.h + 6, 4, r, [0.6, 0.58, 0.55]);
        break;
      }
      case 'car_park': {
        const [x, z] = at(0, 0); solid.box(x, 0, z, b.w, 0.12, b.d, r, [0.17, 0.17, 0.18]);
        for (let k = -5; k <= 5; k++) for (const lz of [-b.d * 0.25, b.d * 0.25]) { const [lx2, lz2] = at(k * 5, lz); solid.box(lx2, 0.12, lz2, 0.15, 0.02, 9, r, [0.8, 0.8, 0.78]); }
        // Coches aparcados
        let s = b.id * 7919;
        const rnd = () => { s = (s * 1103515245 + 12345) >>> 0; return s / 4294967296; };
        const cols: RGB[] = [[0.6, 0.6, 0.62], [0.08, 0.08, 0.09], [0.75, 0.75, 0.74], [0.35, 0.05, 0.05], [0.1, 0.18, 0.32], [0.5, 0.5, 0.48]];
        for (let k = -5; k < 5; k++) for (const lz of [-b.d * 0.32, -b.d * 0.18, b.d * 0.18, b.d * 0.32]) {
          if (rnd() < 0.3) continue;
          const [cx, cz] = at(k * 5 + 2.5, lz); const col = cols[Math.floor(rnd() * cols.length)]!;
          metal.box(cx, 0.15, cz, 1.8, 1.0, 4.3, r, col); metal.box(cx, 1.15, cz - 0.2 * Math.cos(r), 1.6, 0.5, 2.3, r, [col[0] * 0.5, col[1] * 0.5, col[2] * 0.55]);
        }
        break;
      }
      case 'hotel': { const [x, z] = at(0, 0); solid.box(x, 0, z, b.w, 4, b.d, r, CONCRETE); glass.box(x, 4, z, b.w - 2, def.h - 6, b.d - 2, r, WHITE); solid.box(x, def.h - 2, z, b.w, 2, b.d, r, LIGHT); break; }
      case 'cargo_terminal': { let [x, z] = at(0, 0); metal.box(x, 0, z, b.w, def.h, b.d, r, [0.5, 0.52, 0.54]); for (let k = -4; k <= 4; k++) { [x, z] = at(k * 9, -b.d / 2 - 0.1); solid.box(x, 0, z, 6, 6, 0.3, r, ORANGE); } break; }
      case 'rail_station': { let [x, z] = at(0, 0); solid.box(x, 0, z, b.w, 1.2, b.d, r, LIGHT); metal.box(x, def.h - 1, z, b.w + 6, 0.8, b.d + 4, r, [0.6, 0.62, 0.64]); for (let k = -4; k <= 4; k++) { [x, z] = at(k * 9, 0); solid.box(x, 1.2, z, 0.6, def.h - 2.2, 0.6, r, DARK); } break; }
      case 'solar_farm': { for (let row = -4; row <= 4; row++) { const [x, z] = at(0, row * 6.5); metal.box(x, 0.8, z, b.w - 4, 0.15, 3.4, r, [0.05, 0.08, 0.16]); } break; }
      case 'deicing_pad': { const [x, z] = at(0, 0); solid.box(x, 0, z, b.w, 0.1, b.d, r, [0.42, 0.4, 0.37]); for (const lx of [-b.w / 2 + 3, b.w / 2 - 3]) { const [px, pz] = at(lx, 0); metal.cylinder(px, 0, pz, 0.4, 9, 8, ORANGE); } break; }
      case 'generator': { const [x, z] = at(0, 0); solid.box(x, 0, z, b.w, def.h, b.d, r, [0.45, 0.47, 0.43]); metal.cylinder(x + 4, def.h, z, 0.5, 5, 8, DARK); break; }
      case 'bird_radar': { const [x, z] = at(0, 0); metal.cylinder(x, 0, z, 0.35, def.h, 8, [0.8, 0.8, 0.8]); metal.box(x, def.h, z, 4, 1.2, 0.5, r, WHITE); break; }
      case 'ground_depot': { let [x, z] = at(0, 0); solid.box(x, 0, z, b.w, def.h, b.d, r, [0.6, 0.58, 0.52]); for (let k = -1; k <= 1; k++) { [x, z] = at(k * 10, -b.d / 2 - 0.1); solid.box(x, 0, z, 7, 4.5, 0.3, r, [0.75, 0.6, 0.1]); } break; }
    }
  }

  /** Vegetación, pueblo y valla perimetral (decorado instanciado). */
  /** Densidad del bosque lejano (0..1) según el preset de calidad. */
  sceneryDensity = 1;
  buildScenery(bounds: { x0: number; x1: number; z0: number; z1: number }, town: { x: number; z: number }, layout?: Layout): void {
    for (const c of [...this.scenery.children]) { (c as Mesh).geometry?.dispose(); if ((c as InstancedMesh).isInstancedMesh) (c as InstancedMesh).dispose(); this.scenery.remove(c); }
    const kind = this.terrain;
    // Árboles: copa + tronco en una sola geometría
    const tree = new GeoBuilder();
    const palm = kind === 'desert' || kind === 'island';
    tree.cylinder(0, 0, 0, palm ? 0.25 : 0.35, palm ? 7 : 2.5, 6, [0.22, 0.16, 0.1], false);
    if (palm) { for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; tree.box(Math.cos(a) * 1.8, 6.8, Math.sin(a) * 1.8, 4, 0.2, 0.9, a, [0.14, 0.26, 0.08]); } }
    else {
      // Árbol de juguete low-poly: copa de esferas facetadas (≈130 triángulos por árbol)
      const puff = (cx: number, cy: number, cz: number, r: number, col: [number, number, number]) => {
        const seg = 6; const rings = 3; const base = tree.pos.length / 3;
        for (let i = 0; i <= rings; i++) { const ph = (i / rings) * Math.PI; for (let j = 0; j <= seg; j++) { const th = (j / seg) * Math.PI * 2; const nx = Math.sin(ph) * Math.cos(th), ny = Math.cos(ph), nz = Math.sin(ph) * Math.sin(th); tree.vertex(cx + nx * r, cy + ny * r, cz + nz * r, nx, ny, nz, 0, 0, ...col); } }
        for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = base + i * (seg + 1) + j, b = a + seg + 1; tree.quad(a, b, b + 1, a + 1); }
      };
      puff(0, 4.6, 0, 2.6, [0.16, 0.42, 0.12]); puff(1.2, 5.8, 0.4, 1.8, [0.22, 0.5, 0.15]); puff(-1.1, 5.4, -0.5, 1.7, [0.19, 0.46, 0.13]);
    }
    const tg = tree.build(); ledger.geometry('trees', tg);
    const count = kind === 'desert' ? 900 : 4200;
    // Dos lotes: los cercanos proyectan sombra; los lejanos no (la pasada de sombras no recorre 14 km de bosque).
    const im = new InstancedMesh(tg, this.matSolid, count);
    const imFar = new InstancedMesh(tg, this.matSolid, count);
    let nFar = 0, placed = 0;
    let s = 12345; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const m = new Matrix4(), q = new Quaternion(), e = new Euler(), v = new Vector3(), sc = new Vector3();
    let n = 0;
    const blocked = (x: number, z: number): boolean => {
      if (!layout) return false;
      for (const r of layout.runways) if (Math.abs(z - r.az) < 200 && x > Math.min(r.ax, r.bx) - 500 && x < Math.max(r.ax, r.bx) + 500) return true;
      for (const b of layout.buildings) if (Math.abs(x - b.x) < b.w / 2 + 30 && Math.abs(z - b.z) < b.d / 2 + 30) return true;
      for (const s2 of layout.stands) if (Math.hypot(x - s2.x, z - s2.z) < 60) return true;
      for (const t of layout.taxiways) { const dx = t.bx - t.ax, dz = t.bz - t.az; const l2 = dx * dx + dz * dz || 1; const u = Math.max(0, Math.min(1, ((x - t.ax) * dx + (z - t.az) * dz) / l2)); if (Math.hypot(t.ax + dx * u - x, t.az + dz * u - z) < 45) return true; }
      return false;
    };
    for (let tries = 0; tries < count * 8 && placed < count; tries++) {
      const near = tries % 3 === 0;
      const x = (rnd() - 0.5) * (near ? 5200 : 14000), z = (rnd() - 0.5) * (near ? 3000 : 14000) + (near ? 100 : 0);
      const inAirport = x > bounds.x0 - 150 && x < bounds.x1 + 150 && z > bounds.z0 - 150 && z < bounds.z1 + 150;
      if (isWater(kind, x, z) || blocked(x, z)) continue;
      // Dentro del recinto: solo bosquetes dispersos lejos de la zona operativa.
      if (inAirport && Math.abs(z) < 230) continue;
      // Agrupar en bosquetes
      const cluster = Math.sin(x * 0.004) * Math.cos(z * 0.0037) + Math.sin(x * 0.0011 + z * 0.0009);
      if (cluster < (near ? -0.2 : 0.35)) continue;
      const h = heightAt(kind, x, z); if (h > (kind === 'fjord' ? 300 : 800)) continue;
      const k = 0.7 + rnd() * 0.8;
      m.compose(v.set(x, h - 0.2, z), q.setFromEuler(e.set(0, rnd() * 6.28, 0)), sc.set(k, k * (0.8 + rnd() * 0.5), k));
      placed++;
      if (Math.abs(x) < 1800 && Math.abs(z - 100) < 1300) { im.setMatrixAt(n++, m); } else if (rnd() < this.sceneryDensity) { imFar.setMatrixAt(nFar++, m); }
    }
    im.count = n; im.castShadow = true; im.receiveShadow = true;
    imFar.count = nFar; imFar.castShadow = false; imFar.receiveShadow = true;
    this.scenery.add(im, imFar);
    // Pueblo: casas instanciadas
    const house = new GeoBuilder(); house.box(0, 0, 0, 8, 6, 10, 0, [0.72, 0.66, 0.58]); house.box(0, 6, 0, 8.6, 1.4, 10.6, 0, [0.42, 0.18, 0.12]);
    const hg = house.build(); ledger.geometry('houses', hg);
    const hn = 260; const hm = new InstancedMesh(hg, this.matSolid, hn); let k2 = 0;
    for (let i = 0; i < hn * 4 && k2 < hn; i++) {
      const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 620;
      const x = town.x + Math.cos(a) * rr, z = town.z + Math.sin(a) * rr * 0.8;
      if (isWater(kind, x, z)) continue;
      const inAirport = x > bounds.x0 - 60 && x < bounds.x1 + 60 && z > bounds.z0 - 60 && z < bounds.z1 + 60; if (inAirport) continue;
      const sz = 0.8 + rnd() * (kind === 'bay' ? 3.5 : 0.7);
      m.compose(v.set(x, heightAt(kind, x, z), z), q.setFromEuler(e.set(0, Math.round(rnd() * 4) * Math.PI / 2 + 0.2, 0)), sc.set(sz, kind === 'bay' ? sz * (1 + rnd() * 4) : sz, sz));
      hm.setMatrixAt(k2++, m);
    }
    hm.count = k2; hm.castShadow = true; hm.receiveShadow = true; this.scenery.add(hm);
    // Atrezo de juguete alrededor de lo construido: setos, parterres de flores, manga de viento.
    if (layout) {
      const props = new GeoBuilder();
      const bush = (x: number, z: number, r: number, col: [number, number, number]) => { props.cylinder(x, 0, z, r, r * 1.1, 7, col, true); };
      const FLOWERS: Array<[number, number, number]> = [[0.95, 0.3, 0.35], [1, 0.75, 0.2], [0.7, 0.45, 0.95], [1, 1, 1]];
      for (const b of layout.buildings) {
        if (b.kind !== 'terminal' && b.kind !== 'tower' && b.kind !== 'hotel') continue;
        const c = Math.cos(b.rot), sn = Math.sin(b.rot);
        const P2 = (lx: number, lz: number): [number, number] => [b.x + lx * c + lz * sn, b.z - lx * sn + lz * c];
        for (let k = -4; k <= 4; k++) { const [x, z] = P2(k * (b.w / 9), b.d / 2 + 15); bush(x, z, 1.6, [0.2, 0.5, 0.18]); const [fx, fz] = P2(k * (b.w / 9) + b.w / 18, b.d / 2 + 15); props.disc(fx, fz, 1.4, 0.3, 10, FLOWERS[(k + 8) % 4]!); }
      }
      // Manga de viento junto a la pista (mástil + cono naranja y blanco)
      const r0 = layout.runways[0];
      if (r0) {
        const wx = (r0.ax + r0.bx) / 2 + 180, wz = r0.az - 70;
        props.cylinder(wx, 0, wz, 0.18, 8, 6, [0.9, 0.9, 0.9], true);
        for (let k = 0; k < 4; k++) props.box(wx + 0.8 + k * 1.1, 7.4, wz, 1.1, 1.1 - k * 0.15, 1.1 - k * 0.15, Math.PI / 2, k % 2 ? [1, 1, 1] : [1, 0.45, 0.1]);
      }
      if (!props.empty) { const pg = props.build(); ledger.geometry('props', pg); const pm = new Mesh(pg, this.matSolid); pm.castShadow = true; pm.receiveShadow = true; this.scenery.add(pm); }
    }
    // Valla perimetral
    const fence = new GeoBuilder();
    const seg = (ax: number, az: number, bx: number, bz: number) => { fence.strip(ax, az, bx, bz, 0.08, 2.2, [0.5, 0.5, 0.5]); };
    void seg;
    const { x0, x1, z0, z1 } = bounds;
    for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]] as const) {
      const len = Math.hypot(bx - ax, bz - az); const steps = Math.floor(len / 6);
      for (let i = 0; i < steps; i++) {
        const t = i / steps; const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        if (isWater(kind, px, pz)) continue;
        fence.box(px, heightAt(kind, px, pz), pz, 0.12, 2.4, 0.12, 0, [0.45, 0.46, 0.47]);
      }
    }
    if (!fence.empty) { const fg = fence.build(); ledger.geometry('fence', fg); const fm = new Mesh(fg, this.matMetal); this.scenery.add(fm); }
  }
}
