import type { ScenarioId } from '../sim/data/scenarios';
import { Engine, type Backend } from '../render/Engine';
import type { PresetId } from '../render/quality';
import { World3D } from '../render/World3D';
import { GameClient } from './GameClient';

export interface ShotSpec { minute: number; doy: number; weather: { cloud?: number; rain?: number; snow?: number; fog?: number; storm?: number }; cam: { x: number; z: number; yaw: number; pitch: number; dist: number } }

/** Escenas de referencia fijas para las capturas de autocrítica. */
export const REFERENCE_SHOTS: Record<string, ShotSpec> = {
  dawn: { minute: 7 * 60 + 5, doy: 120, weather: { cloud: 0.15, rain: 0, fog: 0.15 }, cam: { x: 40, z: 110, yaw: -0.75, pitch: 0.42, dist: 520 } },
  noon: { minute: 13 * 60, doy: 170, weather: { cloud: 0.25, rain: 0 }, cam: { x: 0, z: 120, yaw: -0.4, pitch: 0.82, dist: 760 } },
  dusk: { minute: 20 * 60 + 50, doy: 170, weather: { cloud: 0.3, rain: 0 }, cam: { x: -30, z: 140, yaw: 2.4, pitch: 0.36, dist: 430 } },
  nightrain: { minute: 23 * 60 + 10, doy: 300, weather: { cloud: 0.9, rain: 0.85, storm: 0.2 }, cam: { x: 0, z: 140, yaw: -0.55, pitch: 0.5, dist: 360 } },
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
