import type { ScenarioId } from '../sim/data/scenarios';
import { Engine, type Backend } from '../render/Engine';
import type { PresetId } from '../render/quality';
import { World3D } from '../render/World3D';
import { GameClient } from './GameClient';

export interface ShotSpec { minute: number; doy: number; weather: { cloud?: number; rain?: number; snow?: number; fog?: number; storm?: number }; cam: { x: number; z: number; yaw: number; pitch: number; dist: number } }

/** Escenas de referencia fijas para las capturas de autocrítica. */
export const REFERENCE_SHOTS: Record<string, ShotSpec> = {
  // Amanecer despejado: contraluz cálido desde el este, sol bajo visible, sombras largas.
  dawn: { minute: 6 * 60 + 55, doy: 120, weather: { cloud: 0.2, rain: 0, fog: 0.04 }, cam: { x: 20, z: 150, yaw: -1.25, pitch: 0.2, dist: 330 } },
  // Mediodía: vista de gestión típica, alta y legible.
  noon: { minute: 13 * 60, doy: 170, weather: { cloud: 0.25, rain: 0 }, cam: { x: 10, z: 140, yaw: -0.5, pitch: 0.62, dist: 480 } },
  // Atardecer: mirando a poniente con el cielo encendido.
  dusk: { minute: 20 * 60 + 5, doy: 170, weather: { cloud: 0.35, rain: 0 }, cam: { x: -10, z: 160, yaw: 1.9, pitch: 0.22, dist: 330 } },
  // Noche con lluvia: balizas, focos y reflejos en el suelo mojado.
  apron: { minute: 11 * 60, doy: 170, weather: { cloud: 0.3, rain: 0 }, cam: { x: -40, z: 150, yaw: -0.7, pitch: 0.45, dist: 120 } },
  termnight: { minute: 23 * 60, doy: 300, weather: { cloud: 0.5, rain: 0 }, cam: { x: 0, z: 240, yaw: -0.3, pitch: 0.2, dist: 140 } },
  nightrain: { minute: 23 * 60 + 10, doy: 300, weather: { cloud: 0.9, rain: 0.8, storm: 0.15 }, cam: { x: 0, z: 140, yaw: -0.55, pitch: 0.34, dist: 300 } },
};

export class Game {
  engine: Engine;
  world: World3D | null = null;
  client: GameClient;
  private raf = 0;
  private last = 0;
  pointerActive = false;
  frameHooks = new Set<(now: number, dt: number) => void>();
  running = false;
  /** Modo captura: deja de renderizar tras N frames (el render por software es muy lento). */
  maxFrames = 0;
  frames = 0;
  onFramesDone: (() => void) | null = null;

  constructor(public canvas: HTMLCanvasElement, preset: PresetId) {
    this.engine = new Engine(canvas, preset);
    this.client = new GameClient();
  }

  async init(backend: Backend): Promise<void> {
    await this.engine.init(backend);
    window.addEventListener('resize', () => this.engine.resize());
  }

  startWorld(scenario: ScenarioId): void {
    if (this.world) return;
    this.world = new World3D(this.engine, this.client, scenario);
  }

  applyShot(spec: ShotSpec): void {
    if (!this.world) return;
    this.world.timeOverride = { minute: spec.minute, doy: spec.doy };
    this.world.weatherOverride = spec.weather;
    const r = this.engine.rig;
    r.tTarget.set(spec.cam.x, 0, spec.cam.z); r.target.copy(r.tTarget);
    r.tYaw = r.yaw = spec.cam.yaw; r.tPitch = r.pitch = spec.cam.pitch; r.tDistance = r.distance = spec.cam.dist;
    r.apply();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      if (!this.engine.shouldRender(now)) return;
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0.016;
      this.last = now;
      this.engine.rig.update(dt, this.pointerActive);
      this.world?.update(now, dt);
      for (const h of this.frameHooks) h(now, dt);
      this.engine.render(now);
      this.frames++;
      if (this.maxFrames && this.frames >= this.maxFrames) { this.stop(); this.onFramesDone?.(); }
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void { cancelAnimationFrame(this.raf); this.running = false; }
}
