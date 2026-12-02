import { InstancedMesh, Mesh, type Object3D, Vector3 } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, uniform } from 'three/tsl';
import { GeoBuilder } from './procedural/geom';
import type { BuildCmd } from '../sim/build';
import { snap } from '../sim/layout';
import { clamp } from '../core/math';
import { SCENARIOS, type ScenarioId } from '../sim/data/scenarios';
import type { Layout } from '../sim/layout';
import { runwayGeo } from '../sim/runway';
import type { GameClient } from '../game/GameClient';
import type { Engine } from './Engine';
import { AircraftLayer } from './world/AircraftLayer';
import { Atmosphere } from './world/Atmosphere';
import { Buildings } from './world/Buildings';
import { LightSprites } from './world/LightSprites';
import { Surfaces } from './world/Surfaces';
import { Terrain } from './world/Terrain';
import { GroundLife } from './world/GroundLife';
import { Weather } from './world/Weather';
import { GroundGlow } from './world/GroundGlow';
import { L_LANDING, L_TAXI } from '../sim/systems/flights';
import { SPECS } from './procedural/aircraftGeo';

const AIRPORT_NAMES: Record<ScenarioId, string> = { valle: 'Valle Alto', isla: 'Isla Coralina', dunas: 'Dunas de Sal', fiordo: 'Fiordo Norte', bahia: 'Bahía Metrópolis' };

/** Orquesta todas las capas del mundo 3D y las alimenta con el estado de la simulación. */
export class World3D {
  atmos: Atmosphere;
  terrain: Terrain;
  surfaces = new Surfaces();
  buildings: Buildings;
  aircraft = new AircraftLayer();
  life: GroundLife;
  weather = new Weather();
  glow = new GroundGlow();
  road: Array<[number, number]> = [];
  dynLights = new LightSprites(4096, 'dynLights');
  staticLights = new LightSprites(6000, 'staticLights');
  private layout: Layout | null = null;
  private staticLightDefs: Array<{ x: number; y: number; z: number; r: number; g: number; b: number; s: number; kind: number }> = [];
  timeOverride: { minute: number; doy: number } | null = null;
  weatherOverride: Partial<{ cloud: number; rain: number; snow: number; fog: number; storm: number }> | null = null;
  lightning = 0;
  private added: Object3D[] = [];
  private layer = 'none';
  private layerMesh: Mesh;
  private layerOpacity = uniform(0.42);
  private layerTimer = 0;
  private pulses: Array<{ mesh: Mesh; t: number }> = [];
  private pulseMat: MeshBasicNodeMaterial;
  private pulseOpacity = uniform(0.8);

  constructor(private engine: Engine, private client: GameClient, scenario: ScenarioId) {
    const sc = SCENARIOS[scenario];
    const tr = (m: string) => { if (location.search.includes('trace')) console.info(`[boot ${performance.now().toFixed(0)}] w3d ${m}`); };
    tr('a');
    this.atmos = new Atmosphere(engine);
    tr('atmos');
    this.terrain = new Terrain(sc.terrain, engine.quality.terrainRes, sc.bounds);
    tr('terrain');
    this.buildings = new Buildings(sc.terrain, AIRPORT_NAMES[scenario]);
    tr('buildings');
    const s = engine.scene;
    s.add(this.terrain.inner, this.terrain.outer);
    if (this.terrain.water) s.add(this.terrain.water);
    s.add(this.surfaces.group, this.buildings.group, this.buildings.roofs, this.buildings.interior, this.buildings.scenery, this.aircraft.root);
    s.add(this.staticLights.sprite, this.dynLights.sprite);
    const lm = new MeshBasicNodeMaterial(); lm.colorNode = attribute('color', 'vec3'); lm.opacityNode = this.layerOpacity; lm.transparent = true; lm.depthWrite = false; lm.fog = false;
    this.layerMesh = new Mesh(new GeoBuilder().build(), lm); this.layerMesh.renderOrder = 15; this.layerMesh.visible = false; this.layerMesh.frustumCulled = false; s.add(this.layerMesh);
    this.pulseMat = new MeshBasicNodeMaterial(); this.pulseMat.colorNode = attribute('color', 'vec3'); this.pulseMat.opacityNode = this.pulseOpacity; this.pulseMat.transparent = true; this.pulseMat.depthWrite = false;
    this.added = [this.terrain.inner, this.terrain.outer, this.surfaces.group, this.buildings.group, this.buildings.roofs, this.buildings.interior, this.buildings.scenery, this.aircraft.root, this.staticLights.sprite, this.dynLights.sprite, this.layerMesh, this.atmos.sky, this.atmos.sun, this.atmos.hemi];
    if (this.terrain.water) this.added.push(this.terrain.water);
    if (location.search.includes('nofog')) s.fog = null;
    // Carretera de acceso: bordillo de la terminal → aparcamiento → límite → pueblo.
    this.road = [[-60, 245], [60, 245], [60, 330], [60, sc.bounds.z1 + 150], [sc.town.x * 0.5, sc.bounds.z1 + 400], [sc.town.x, sc.town.z]];
    this.life = new GroundLife(this.road);
    s.add(this.life.root, this.weather.mesh, this.glow.mesh);
    this.added.push(this.life.root, this.weather.mesh, this.glow.mesh);
    this.surfaces.road = this.road;
    this.buildings.sceneryDensity = engine.quality.scenery;
    this.buildings.buildScenery(sc.bounds, sc.town);
    tr('scenery');
    const b = sc.bounds; engine.rig.bounds = { x0: b.x0 - 400, x1: b.x1 + 400, z0: b.z0 - 400, z1: b.z1 + 400 };
    client.layoutSubs.add((l) => this.setLayout(l));
    if (client.layout) this.setLayout(client.layout);
  }

  setLayout(l: Layout): void {
    this.layout = l;
    const tr = (m: string) => { if (location.search.includes('trace')) console.info(`[boot ${performance.now().toFixed(0)}] layout ${m}`); };
    this.surfaces.rebuild(l); tr('surfaces');
    this.buildings.rebuild(l); tr('buildings');
    this.buildStaticLights(l); tr('lights');
    const sc = SCENARIOS[this.client.scenario ?? 'valle']; this.buildings.buildScenery(sc.bounds, sc.town, l);
  }

  /** Balizamiento: bordes de pista, umbrales, fin de pista, eje y bordes de rodaje, focos de plataforma. */
  private buildStaticLights(l: Layout): void {
    const defs: typeof this.staticLightDefs = [];
    for (const r of l.runways) {
      const g = runwayGeo(r, 0);
      const hw = r.width / 2 + 1.5;
      for (let d = 0; d <= g.len; d += 60) for (const sd of [-1, 1]) defs.push({ x: g.tx + g.ux * d + g.nx * hw * sd, y: 0.4, z: g.tz + g.uz * d + g.nz * hw * sd, r: 3, g: 2.9, b: 2.5, s: 0.7, kind: 0 });
      for (let k = -6; k <= 6; k++) { const off = k * (hw / 6.5); defs.push({ x: g.tx + g.nx * off - g.ux * 2, y: 0.4, z: g.tz + g.nz * off - g.uz * 2, r: 0.3, g: 3.5, b: 0.8, s: 0.8, kind: 0 }); defs.push({ x: g.ex + g.nx * off + g.ux * 2, y: 0.4, z: g.ez + g.nz * off + g.uz * 2, r: 3.5, g: 0.2, b: 0.1, s: 0.8, kind: 0 }); }
      // Luces de aproximación (secuenciales) en ambas cabeceras
      for (const end of [0, 1]) { const gg = runwayGeo(r, end as 0 | 1); for (let d = 60; d <= 600; d += 60) defs.push({ x: gg.tx - gg.ux * d, y: 1.2, z: gg.tz - gg.uz * d, r: 3.2, g: 3.1, b: 2.8, s: 1.0, kind: 2 }); }
      // PAPI (4 luces)
      for (const end of [0, 1]) { const gg = runwayGeo(r, end as 0 | 1); for (let k = 0; k < 4; k++) defs.push({ x: gg.tx + gg.ux * 300 + gg.nx * (hw + 12 + k * 9), y: 0.8, z: gg.tz + gg.uz * 300 + gg.nz * (hw + 12 + k * 9), r: k < 2 ? 3.5 : 3.2, g: k < 2 ? 0.3 : 3.1, b: k < 2 ? 0.2 : 2.8, s: 0.9, kind: 0 }); }
    }
    for (const t of l.taxiways) {
      const len = Math.hypot(t.bx - t.ax, t.bz - t.az); const ux = (t.bx - t.ax) / len, uz = (t.bz - t.az) / len;
      for (let d = 15; d < len; d += 30) {
        defs.push({ x: t.ax + ux * d, y: 0.25, z: t.az + uz * d, r: 0.2, g: 2.4, b: 0.7, s: 0.45, kind: 1 });
        for (const sd of [-1, 1]) defs.push({ x: t.ax + ux * d - uz * 10.5 * sd, y: 0.35, z: t.az + uz * d + ux * 10.5 * sd, r: 0.25, g: 0.45, b: 3.2, s: 0.45, kind: 1 });
      }
    }
    this.staticLightDefs = defs;
  }

  /** Libera el mundo (al cambiar de escenario). */
  dispose(): void {
    const s = this.engine.scene;
    for (const o of this.added) s.remove(o);
    for (const p of this.pulses) { s.remove(p.mesh); p.mesh.geometry.dispose(); }
    this.pulses = [];
    this.terrain.dispose();
    this.surfaces.dispose();
    // Geometrías y materiales de todo lo añadido (las texturas compartidas por caché global se conservan).
    const geos = new Set<{ dispose(): void }>(), mats = new Set<{ dispose(): void }>();
    for (const o of this.added) o.traverse((c) => {
      const m = c as Mesh;
      if (m.geometry) geos.add(m.geometry);
      if (m.material) for (const mm of Array.isArray(m.material) ? m.material : [m.material]) mats.add(mm);
      if ((c as InstancedMesh).isInstancedMesh) (c as InstancedMesh).dispose();
    });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    this.pulseMat.dispose();
    this.client.layoutSubs.clear();
  }

  setLayer(l: string): void { this.layer = l; this.layerTimer = 0; this.layerMesh.visible = l !== 'none'; }

  /** Pulso visual al construir (respuesta inmediata). */
  flashBuild(c: BuildCmd): void {
    const b = new GeoBuilder();
    const at = c.t === 'taxiway' ? c.pts[c.pts.length - 1]! : c.t === 'stand' || c.t === 'building' ? [snap(c.x), snap(c.z)] as [number, number] : null;
    if (!at) return;
    for (let k = 0; k < 32; k++) { const a0 = k / 32 * Math.PI * 2, a1 = (k + 1) / 32 * Math.PI * 2; b.strip(Math.cos(a0) * 20, Math.sin(a0) * 20, Math.cos(a1) * 20, Math.sin(a1) * 20, 2.2, 0.5, [1, 0.69, 0.13]); }
    const m = new Mesh(b.build(), this.pulseMat); m.position.set(at[0], 0, at[1]); m.renderOrder = 21;
    this.engine.scene.add(m); this.pulses.push({ mesh: m, t: 0 });
  }

  private updateLayer(dt: number): void {
    if (this.layer === 'none') return;
    this.layerTimer -= dt; if (this.layerTimer > 0) return; this.layerTimer = 1;
    const ui = this.client.ui; const L = this.layout; if (!ui || !L) return;
    const b = new GeoBuilder(); const heat = (v: number): [number, number, number] => [Math.min(1, v * 2), Math.min(1, 2 - v * 2), 0.15];
    if (this.layer === 'congestion') {
      for (const f of ui.flights) if (f.wait) b.disc(f.x, f.z, 40, 0.6, 20, heat(0.9));
      const term = L.buildings.find((x) => x.kind === 'terminal');
      if (term) b.disc(term.x, term.z, 30 + Math.min(80, ui.terminal.checkinQ), 0.6, 24, heat(Math.min(1, ui.terminal.checkinQ / 80)));
    } else if (this.layer === 'flow') {
      for (const tb of L.buildings.filter((x) => x.kind === 'terminal')) b.disc(tb.x, tb.z, 40 + Math.sqrt(ui.terminal.lounge) * 6, 0.6, 24, [0.36, 0.78, 0.9]);
      for (const st of ui.stands) if (st.busy) b.ribbon([[st.x, st.z], [L.buildings[0]!.x, L.buildings[0]!.z]], 4, 0.6, [0.36, 0.78, 0.9], 6, 4);
    } else if (this.layer === 'satisfaction') {
      const v = 1 - (ui.stats.sat || 70) / 100;
      for (const tb of L.buildings.filter((x) => x.kind === 'terminal')) b.disc(tb.x, tb.z, 90, 0.6, 24, heat(v));
    } else if (this.layer === 'noise') {
      const sc = SCENARIOS[this.client.scenario ?? 'valle'];
      const lvl = Math.min(1, ui.stats.movementsDay / 60);
      for (const r of L.runways) for (const [k, rad] of [[0.9, 600], [0.6, 1100], [0.3, 1700]] as const) {
        const cx = (r.ax + r.bx) / 2, cz = (r.az + r.bz) / 2; const len = Math.hypot(r.bx - r.ax, r.bz - r.az);
        const R = rad * (0.5 + lvl); const segs = 48;
        for (let i = 0; i < segs; i++) { const a0 = i / segs * Math.PI * 2, a1 = (i + 1) / segs * Math.PI * 2; b.strip(cx + Math.cos(a0) * (len / 2 + R), cz + Math.sin(a0) * R * 0.45, cx + Math.cos(a1) * (len / 2 + R), cz + Math.sin(a1) * R * 0.45, 14, 0.6, heat(k)); }
      }
      b.disc(sc.town.x, sc.town.z, 60, 0.7, 20, [1, 1, 1]);
    } else if (this.layer === 'profit') {
      const max = Math.max(1, ...ui.stands.map((x) => x.revenue));
      for (const st of ui.stands) b.disc(st.x, st.z, 12 + 22 * st.revenue / max, 0.6, 20, heat(1 - st.revenue / max));
    }
    this.layerMesh.geometry.dispose(); this.layerMesh.geometry = b.build();
  }

  update(now: number, dt: number): void {
    this.updateLayer(dt);
    for (const p of this.pulses) { p.t += dt; const k = 1 + p.t * 2.5; p.mesh.scale.set(k, 1, k); }
    this.pulseOpacity.value = this.pulses.length ? Math.max(0, 0.9 - this.pulses[this.pulses.length - 1]!.t * 1.2) : 0;
    for (const p of this.pulses.filter((q) => q.t > 0.8)) { this.engine.scene.remove(p.mesh); p.mesh.geometry.dispose(); }
    this.pulses = this.pulses.filter((q) => q.t <= 0.8);
    const ui = this.client.ui;
    const sc = this.client.scenario ? SCENARIOS[this.client.scenario] : SCENARIOS.valle;
    const t = ui?.t ?? 0;
    const minute = this.timeOverride?.minute ?? (((t % 1440) + 1440) % 1440);
    const doy = this.timeOverride?.doy ?? Math.floor(t / 1440) % 365;
    const wx = ui?.weather;
    const ov = this.weatherOverride ?? {};
    const fogAmt = ov.fog ?? (wx ? clamp(1 - wx.vis / 6000, 0, 1) : 0);
    const rain = ov.rain ?? wx?.rain ?? 0, snow = ov.snow ?? wx?.snow ?? 0, storm = ov.storm ?? wx?.storm ?? 0;
    // Relámpagos
    if (storm > 0.5 && Math.random() < dt * 0.15 * storm) this.lightning = 1;
    this.lightning = Math.max(0, this.lightning - dt * 4);
    const rig = this.engine.rig;
    this.atmos.update({ minuteOfDay: minute, dayOfYear: doy, latitude: sc.climate.latitude, cloud: ov.cloud ?? wx?.cloud ?? 0.3, rain, snow, fog: fogAmt, storm, sand: wx?.sand ?? 0, lightning: this.lightning > 0.6 ? 1 : 0 }, rig.target, rig.distance);
    const night = this.atmos.nightFactor;
    const wet = clamp(rain * 1.4 + (snow > 0.2 ? 0.2 : 0), 0, 1);
    const snowCover = Math.max(ui?.weather.snowCover ?? 0, snow * 0.6);
    this.terrain.wet.value = wet; this.terrain.snow.value = snowCover;
    this.surfaces.wet.value = wet; this.surfaces.snow.value = Math.min(1, snowCover * 1.2);
    this.buildings.night.value = night; this.buildings.wet.value = wet; this.buildings.snow.value = snowCover;
    this.aircraft.night.value = night;
    // Corte de la terminal al acercarse
    const cut = rig.distance < 230;
    this.buildings.roofs.visible = !cut; this.buildings.interior.visible = cut;
    // Luces estáticas: visibles de noche o con baja visibilidad
    const lightsOn = night > 0.25 || fogAmt > 0.4;
    const L = this.staticLights; L.begin();
    if (lightsOn && ui?.infra.runway_lights) {
      const k = Math.min(1, night * 1.4 + fogAmt);
      const seq = (now / 1000 * 2) % 1;
      for (const d of this.staticLightDefs) {
        if (d.kind === 2) { const ph = ((Math.abs(d.x) + Math.abs(d.z)) / 600) % 1; const on = Math.abs(ph - seq) < 0.08 ? 3 : 0.7; L.add(d.x, d.y, d.z, d.r * k * on, d.g * k * on, d.b * k * on, d.s); }
        else L.add(d.x, d.y, d.z, d.r * k, d.g * k, d.b * k, d.s);
      }
    }
    // Focos de plataforma (siempre que sea de noche)
    if (night > 0.3 && this.layout) for (const s of this.layout.stands) { const c = Math.cos(s.heading), sn = Math.sin(s.heading); L.add(s.x + 20 * c + 22 * sn, 20.2, s.z - 20 * sn + 22 * c, 4 * night, 3.6 * night, 2.9 * night, 2.2); }
    L.end();
    const D = this.dynLights; D.begin();
    this.aircraft.update(this.client, now, dt, D);
    this.life.update(this.client, this.aircraft.poses, now, dt, D, night);
    D.end();
    this.weather.update(rig.target, rig.distance, rain, snow, wx?.windFrom ?? 0, wx?.windKt ?? 0, night);
    // Charcos de luz nocturnos (más intensos con suelo mojado: reflejo difuso).
    const G = this.glow; G.begin();
    if (night > 0.15 && this.layout) {
      const k = night * (1 + wet * 0.6);
      for (const st of this.layout.stands) G.add(st.x, st.z, 52, 52, 0, 0.2 * k, 0.15 * k, 0.08 * k);
      for (const b of this.layout.buildings) {
        if (b.kind === 'terminal') { G.add(b.x, b.z - b.d / 2 - 10, b.w * 1.2, 34, b.rot, 0.24 * k, 0.17 * k, 0.09 * k); G.add(b.x, b.z + b.d / 2 + 12, b.w * 1.1, 30, b.rot, 0.2 * k, 0.15 * k, 0.08 * k); }
        else if (b.kind === 'car_park') G.add(b.x, b.z, b.w * 1.1, b.d * 1.1, b.rot, 0.13 * k, 0.11 * k, 0.07 * k);
        else G.add(b.x, b.z, b.w * 1.3, b.d * 1.3, b.rot, 0.12 * k, 0.1 * k, 0.07 * k);
      }
      if (ui?.infra.runway_lights) for (const r of this.layout.runways) { const len = Math.hypot(r.bx - r.ax, r.bz - r.az); G.add((r.ax + r.bx) / 2, (r.az + r.bz) / 2, r.width + 18, len, Math.atan2(r.bx - r.ax, r.bz - r.az), 0.05 * k, 0.05 * k, 0.045 * k); }
    }
    for (const p of this.aircraft.poses) {
      if (!(p.lights & (L_LANDING | L_TAXI)) || p.y > 120) continue;
      const sp = SPECS[p.fam]; const kk = (p.lights & L_LANDING ? 0.9 : 0.45) * Math.max(0.25, night) * (1 - Math.min(1, p.y / 120));
      const ahead = p.lights & L_LANDING ? 70 : 28;
      G.add(p.x + Math.sin(p.hdg) * (sp.len * 0.5 + ahead * 0.5 + p.y * 0.5), p.z + Math.cos(p.hdg) * (sp.len * 0.5 + ahead * 0.5 + p.y * 0.5), 18 + p.y * 0.2, ahead + p.y * 0.4, p.hdg, kk, kk * 0.97, kk * 0.9);
    }
    G.end();
  }

  get focusPoint(): Vector3 { return this.engine.rig.target; }
}
