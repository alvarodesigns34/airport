import { Vector3 } from 'three';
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

const AIRPORT_NAMES: Record<ScenarioId, string> = { valle: 'Valle Alto', isla: 'Isla Coralina', dunas: 'Dunas de Sal', fiordo: 'Fiordo Norte', bahia: 'Bahía Metrópolis' };

/** Orquesta todas las capas del mundo 3D y las alimenta con el estado de la simulación. */
export class World3D {
  atmos: Atmosphere;
  terrain: Terrain;
  surfaces = new Surfaces();
  buildings: Buildings;
  aircraft = new AircraftLayer();
  dynLights = new LightSprites(4096, 'dynLights');
  staticLights = new LightSprites(6000, 'staticLights');
  private layout: Layout | null = null;
  private staticLightDefs: Array<{ x: number; y: number; z: number; r: number; g: number; b: number; s: number; kind: number }> = [];
  timeOverride: { minute: number; doy: number } | null = null;
  weatherOverride: Partial<{ cloud: number; rain: number; snow: number; fog: number; storm: number }> | null = null;
  lightning = 0;

  constructor(private engine: Engine, private client: GameClient, scenario: ScenarioId) {
    const sc = SCENARIOS[scenario];
    const tr = (m: string) => { if (location.search.includes('trace')) console.info(`[boot ${performance.now().toFixed(0)}] w3d ${m}`); };
    tr('a');
    this.atmos = new Atmosphere(engine);
    tr('atmos');
    this.terrain = new Terrain(sc.terrain, engine.quality.terrainRes);
    tr('terrain');
    this.buildings = new Buildings(sc.terrain, AIRPORT_NAMES[scenario]);
    tr('buildings');
    const s = engine.scene;
    s.add(this.terrain.inner, this.terrain.outer);
    if (this.terrain.water) s.add(this.terrain.water);
    s.add(this.surfaces.group, this.buildings.group, this.buildings.roofs, this.buildings.interior, this.buildings.scenery, this.aircraft.root);
    s.add(this.staticLights.sprite, this.dynLights.sprite);
    if (location.search.includes('nofog')) s.fog = null;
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

  update(now: number, dt: number): void {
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
    if (night > 0.3 && this.layout) for (const s of this.layout.stands) L.add(s.x, 18, s.z, 2.4 * night, 2.2 * night, 1.8 * night, 1.6);
    L.end();
    const D = this.dynLights; D.begin();
    this.aircraft.update(this.client, now, dt, D);
    D.end();
  }

  get focusPoint(): Vector3 { return this.engine.rig.target; }
}
