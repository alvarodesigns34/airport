import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, lerp } from '../core/math';

/** Cámara orbital con inercia y límites que nunca pierden el aeropuerto. */
export class CameraRig {
  camera: PerspectiveCamera;
  target = new Vector3(0, 0, 120);
  yaw = -0.55;          // giro alrededor del eje Y
  pitch = 0.78;         // inclinación sobre el horizonte (rad)
  distance = 900;
  // Objetivos suavizados
  tTarget = new Vector3(0, 0, 120); tYaw = -0.55; tPitch = 0.78; tDistance = 900;
  vel = { x: 0, z: 0, yaw: 0, zoom: 0 };
  bounds = { x0: -2400, x1: 2400, z0: -1400, z1: 1600 };
  minDist = 35; maxDist = 4200;
  follow: (() => [number, number, number] | null) | null = null;
  reduceMotion = false;
  shake = 0;

  constructor(aspect: number) {
    this.camera = new PerspectiveCamera(38, aspect, 2, 60000);
    this.apply();
  }

  pan(dxWorld: number, dzWorld: number): void { this.follow = null; this.tTarget.x += dxWorld; this.tTarget.z += dzWorld; this.vel.x = dxWorld; this.vel.z = dzWorld; this.clampTarget(); }
  rotate(dYaw: number): void { this.tYaw += dYaw; this.vel.yaw = dYaw; }
  tilt(dPitch: number): void { this.tPitch = clamp(this.tPitch + dPitch, 0.18, 1.48); }
  zoom(factor: number): void { this.tDistance = clamp(this.tDistance * factor, this.minDist, this.maxDist); this.vel.zoom = Math.log(factor); }
  focus(x: number, z: number, dist?: number): void { this.follow = null; this.tTarget.set(x, 0, z); if (dist) this.tDistance = dist; this.clampTarget(); }
  stopInertia(): void { this.vel = { x: 0, z: 0, yaw: 0, zoom: 0 }; }

  private clampTarget(): void {
    this.tTarget.x = clamp(this.tTarget.x, this.bounds.x0, this.bounds.x1);
    this.tTarget.z = clamp(this.tTarget.z, this.bounds.z0, this.bounds.z1);
  }

  update(dt: number, pointerActive: boolean): void {
    if (!pointerActive) {
      // Inercia
      const decay = Math.exp(-dt * 5);
      if (Math.abs(this.vel.x) + Math.abs(this.vel.z) > 0.01) { this.tTarget.x += this.vel.x * dt * 8; this.tTarget.z += this.vel.z * dt * 8; this.clampTarget(); }
      if (Math.abs(this.vel.yaw) > 1e-4) this.tYaw += this.vel.yaw * dt * 8;
      this.vel.x *= decay; this.vel.z *= decay; this.vel.yaw *= decay; this.vel.zoom *= decay;
    }
    if (this.follow) { const p = this.follow(); if (p) this.tTarget.set(p[0], Math.max(0, p[1] * 0.85), p[2]); else this.follow = null; }
    const k = 1 - Math.exp(-dt * (this.reduceMotion ? 30 : 9));
    this.target.lerp(this.tTarget, k);
    this.yaw = lerp(this.yaw, this.tYaw, k);
    this.pitch = lerp(this.pitch, this.tPitch, k);
    this.distance = lerp(this.distance, this.tDistance, k);
    this.shake = Math.max(0, this.shake - dt * 2);
    this.apply();
  }

  apply(): void {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const x = this.target.x + Math.sin(this.yaw) * cp * this.distance;
    const z = this.target.z + Math.cos(this.yaw) * cp * this.distance;
    let y = this.target.y + sp * this.distance;
    y = Math.max(y, 6);
    const j = this.shake > 0 && !this.reduceMotion ? this.shake * 0.6 : 0;
    this.camera.position.set(x + (Math.random() - 0.5) * j, y + (Math.random() - 0.5) * j, z);
    this.camera.lookAt(this.target);
    // Plano lejano ajustado a la distancia (precisión de profundidad)
    this.camera.near = Math.max(1.5, this.distance * 0.02);
    this.camera.far = 60000;
    this.camera.updateProjectionMatrix();
  }

  /** Distancia horizontal de la cámara al objetivo (para LOD y cortes de terminal). */
  get groundDistance(): number { return this.distance; }
}
