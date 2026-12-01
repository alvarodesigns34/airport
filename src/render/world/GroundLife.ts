import { Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, Object3D, Quaternion, Vector3, type BufferGeometry } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, float, instanceIndex, positionLocal, sin, time, uniform, vec3, hash, select } from 'three/tsl';
import { lerpAngle } from '../../core/math';
import { P_STRIDE, V_STRIDE } from '../../sim/protocol';
import type { GameClient } from '../../game/GameClient';
import { GeoBuilder } from '../procedural/geom';
import { SPECS } from '../procedural/aircraftGeo';
import { ledger } from '../ledger';
import type { AircraftPose } from './AircraftLayer';
import type { LightSprites } from './LightSprites';

type RGB = [number, number, number];
const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(), _v = new Vector3(), _one = new Vector3(1, 1, 1);
const WHITE: RGB = [0.82, 0.82, 0.8], YEL: RGB = [0.8, 0.6, 0.05], DARK: RGB = [0.08, 0.08, 0.09], GLASS: RGB = [0.05, 0.07, 0.09], GREY: RGB = [0.45, 0.46, 0.47], RED: RGB = [0.6, 0.06, 0.04];

function vehicleGeo(kind: 'fuel' | 'tug' | 'stairs' | 'tractor' | 'cart' | 'catering' | 'car' | 'gpu'): BufferGeometry {
  const b = new GeoBuilder();
  const wheels = (w: number, l: number, r: number) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cylinder(sx * w / 2, 0, sz * l / 2 * 0.7, r, 0.3, 6, DARK); };
  switch (kind) {
    case 'fuel': b.box(0, 0.5, 2.2, 2.4, 2.4, 2.2, 0, WHITE); b.box(0, 2.0, 2.9, 2.2, 0.8, 0.6, 0, GLASS); b.box(0, 0.5, -1.2, 2.4, 0.4, 6, 0, GREY); b.cylinder(0, 1.0, -1.2, 1.15, 0.01, 10, WHITE); b.box(0, 0.9, -1.2, 2.3, 2.1, 5.6, 0, WHITE); b.box(0, 1.9, -1.2, 2.32, 0.25, 5.62, 0, YEL); wheels(2.2, 7, 0.5); break;
    case 'tug': b.box(0, 0.3, 0, 2.6, 1.0, 4.2, 0, YEL); b.box(0, 1.3, -1.1, 1.8, 1.0, 1.4, 0, GLASS); wheels(2.4, 4, 0.45); break;
    case 'stairs': b.box(0, 0.4, -1, 2.2, 1.0, 3.4, 0, WHITE); for (let k = 0; k < 8; k++) b.box(0, 1.4 + k * 0.33, 0.8 + k * 0.32, 1.4, 0.12, 0.35, 0, GREY); b.box(0.75, 1.4, 1.9, 0.06, 2.8, 2.6, 0, GREY); b.box(-0.75, 1.4, 1.9, 0.06, 2.8, 2.6, 0, GREY); wheels(2, 3.4, 0.4); break;
    case 'tractor': b.box(0, 0.3, 0, 1.4, 0.9, 2.2, 0, [0.15, 0.3, 0.55]); b.box(0, 1.2, -0.4, 1.3, 0.8, 1, 0, GLASS); wheels(1.3, 2, 0.3); break;
    case 'cart': b.box(0, 0.5, 0, 1.6, 0.15, 2.6, 0, GREY); b.box(0, 0.65, 0, 1.4, 1.0, 2.3, 0, [0.35, 0.28, 0.2]); b.box(0, 1.7, 0, 1.6, 0.08, 2.6, 0, [0.12, 0.25, 0.45]); wheels(1.5, 2.4, 0.22); break;
    case 'catering': b.box(0, 0.5, 2, 2.3, 1.8, 1.8, 0, WHITE); b.box(0, 1.2, -0.8, 2.4, 2.6, 4.2, 0, WHITE); b.box(0, 2.0, -0.8, 2.42, 0.3, 4.22, 0, RED); wheels(2.2, 6, 0.45); break;
    case 'gpu': b.box(0, 0.3, 0, 1.3, 1.1, 1.8, 0, YEL); wheels(1.2, 1.6, 0.2); break;
    case 'car': b.box(0, 0.3, 0, 1.8, 0.9, 4.3, 0, WHITE); b.box(0, 1.2, -0.2, 1.6, 0.55, 2.3, 0, GLASS); wheels(1.7, 3.6, 0.32); break;
  }
  return b.build();
}

/**
 * Vida en tierra: cisternas (simuladas), vehículos de escala alrededor de cada avión
 * (escalera, tractor y carros de equipaje, catering, grupo eléctrico, tractor de retroceso),
 * tráfico de coches en el acceso y pasajeros animados (agentes del worker).
 */
export class GroundLife {
  root = new Object3D();
  private meshes = new Map<string, InstancedMesh>();
  private people: InstancedMesh;
  private carPhase = Array.from({ length: 24 }, (_, i) => i / 24);
  private mat: MeshStandardNodeMaterial;
  wet = uniform(0);

  constructor(private road: Array<[number, number]>) {
    this.mat = new MeshStandardNodeMaterial();
    this.mat.colorNode = attribute('color', 'vec3');
    this.mat.roughnessNode = float(0.55); this.mat.metalnessNode = float(0.15);
    const cap: Record<string, number> = { fuel: 16, tug: 24, stairs: 48, tractor: 48, cart: 96, catering: 24, gpu: 48, car: 40 };
    for (const k of Object.keys(cap) as Array<Parameters<typeof vehicleGeo>[0]>) {
      const g = vehicleGeo(k); ledger.geometry(`veh-${k}`, g);
      const m = new InstancedMesh(g, this.mat, cap[k]!); m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      this.meshes.set(k, m); this.root.add(m);
    }
    // Pasajeros: cuerpo + cabeza; piernas animadas en el shader de vértices.
    const p = new GeoBuilder();
    p.box(0, 0, 0, 0.34, 0.85, 0.22, 0, [1, 1, 1]);      // piernas (y < 0.85)
    p.box(0, 0.85, 0, 0.46, 0.65, 0.28, 0, [1, 1, 1]);   // torso
    p.box(0, 1.52, 0, 0.22, 0.24, 0.22, 0, [0.85, 0.68, 0.55]); // cabeza
    const pg = p.build(); ledger.geometry('people', pg);
    const shirt = new Float32Array(1200 * 3);
    for (let i = 0; i < 1200; i++) { const h = (i * 0.61803) % 1; const c = [[0.12, 0.2, 0.42], [0.5, 0.08, 0.08], [0.85, 0.85, 0.82], [0.1, 0.1, 0.1], [0.3, 0.4, 0.2], [0.55, 0.45, 0.25], [0.2, 0.45, 0.6]][Math.floor(h * 7)]!; shirt.set(c, i * 3); }
    pg.setAttribute('iShirt', new InstancedBufferAttribute(shirt, 3));
    const pm = new MeshStandardNodeMaterial();
    const leg = positionLocal.y.lessThan(0.85);
    const phase = hash(instanceIndex).mul(6.28);
    const swing = sin(time.mul(9).add(phase)).mul(0.22).mul(select(positionLocal.x.greaterThan(0), float(1), float(-1)));
    pm.positionNode = select(leg, positionLocal.add(vec3(0, 0, swing.mul(float(0.85).sub(positionLocal.y)))), positionLocal);
    const base = attribute('color', 'vec3');
    pm.colorNode = select(positionLocal.y.lessThan(0.85), vec3(0.12, 0.13, 0.16), select(positionLocal.y.lessThan(1.5), attribute('iShirt', 'vec3'), base));
    pm.roughnessNode = float(0.8);
    this.people = new InstancedMesh(pg, pm, 1200); this.people.count = 0; this.people.castShadow = false; this.people.frustumCulled = false;
    this.root.add(this.people);
  }

  private put(kind: string, i: number, m: Matrix4): number { const im = this.meshes.get(kind)!; if (i >= im.instanceMatrix.count) return i; im.setMatrixAt(i, m); return i + 1; }

  update(client: GameClient, poses: AircraftPose[], now: number, dt: number, lights: LightSprites, night: number): void {
    const counts: Record<string, number> = { fuel: 0, tug: 0, stairs: 0, tractor: 0, cart: 0, catering: 0, gpu: 0, car: 0 };
    const m = _m, q = _q, e = _e, v = _v, one = _one;
    const at = (x: number, z: number, hdg: number) => m.compose(v.set(x, 0.05, z), q.setFromEuler(e.set(0, hdg, 0)), one);
    // Vehículos simulados (cisternas) con interpolación
    const curr = client.curr, prev = client.prev, a = Math.min(1, client.alpha(now));
    if (curr) {
      let o = curr.nA * 17;
      for (let i = 0; i < curr.nV; i++, o += V_STRIDE) {
        const id = curr.f32[o]!; let x = curr.f32[o + 2]!, z = curr.f32[o + 3]!, h = curr.f32[o + 4]!;
        const po = prev?.vIndex.get(id);
        if (prev && po !== undefined) { x = prev.f32[po + 2]! + (x - prev.f32[po + 2]!) * a; z = prev.f32[po + 3]! + (z - prev.f32[po + 3]!) * a; h = lerpAngle(prev.f32[po + 4]!, h, a); }
        counts.fuel = this.put('fuel', counts.fuel!, at(x, z, h));
        if (curr.f32[o + 5]! > 0) { const s = Math.sin(now / 160) > 0 ? 3 : 0; lights.add(x, 3.3, z, s * 1.2, s * 0.7, 0.05, 0.5); }
      }
      // Pasajeros (agentes del worker)
      let pi = 0;
      for (let i = 0; i < curr.nP && pi < 1200; i++, o += P_STRIDE) {
        const id = curr.f32[o]!; let x = curr.f32[o + 1]!, z = curr.f32[o + 2]!; const h = curr.f32[o + 3]!;
        const po = prev?.pIndex.get(id);
        if (prev && po !== undefined) { x = prev.f32[po + 1]! + (x - prev.f32[po + 1]!) * a; z = prev.f32[po + 2]! + (z - prev.f32[po + 2]!) * a; }
        const k = curr.f32[o + 4]!;
        m.compose(v.set(x, k >= 2 ? 0.9 : 0.05, z), q.setFromEuler(e.set(0, h, 0)), one);
        this.people.setMatrixAt(pi++, m);
      }
      this.people.count = pi; this.people.instanceMatrix.needsUpdate = true;
    }
    // Vehículos de escala alrededor de cada avión (posiciones relativas al avión)
    const L = (p: AircraftPose, lx: number, lz: number, rot: number) => {
      const s = Math.sin(p.hdg), c = Math.cos(p.hdg);
      return at(p.x + lx * c + lz * s, p.z - lx * s + lz * c, p.hdg + rot);
    };
    for (const p of poses) {
      const sp = SPECS[p.fam];
      if (p.state === 7) { // escala
        const doorZ = sp.len * 0.32;
        counts.stairs = this.put('stairs', counts.stairs!, L(p, sp.radius + 1.6, doorZ, -Math.PI / 2));
        counts.tractor = this.put('tractor', counts.tractor!, L(p, -(sp.radius + 3.5), -sp.len * 0.2, 0.2));
        for (let k = 0; k < (sp.len > 30 ? 3 : 2); k++) counts.cart = this.put('cart', counts.cart!, L(p, -(sp.radius + 3.8 + k * 0.4), -sp.len * 0.2 - 3.4 - k * 3.2, 0.1));
        counts.gpu = this.put('gpu', counts.gpu!, L(p, -1.2, sp.len * 0.45 + 2, 0));
        if (sp.len > 25) { counts.catering = this.put('catering', counts.catering!, L(p, -(sp.radius + 2.5), sp.len * 0.3, Math.PI / 2)); }
      } else if (p.state === 9) { // retroceso: tractor en el morro
        counts.tug = this.put('tug', counts.tug!, L(p, 0, sp.len * 0.5 + 3, Math.PI));
      }
    }
    // Coches en el acceso (bucle por la carretera)
    if (this.road.length > 1) {
      const lens: number[] = [0]; for (let i = 1; i < this.road.length; i++) lens.push(lens[i - 1]! + Math.hypot(this.road[i]![0] - this.road[i - 1]![0], this.road[i]![1] - this.road[i - 1]![1]));
      const total = lens[lens.length - 1]!;
      this.carPhase.forEach((ph, k) => {
        const dir = k % 2 ? 1 : -1;
        this.carPhase[k] = (ph + dir * dt * 14 / total + 1) % 1;
        const d = this.carPhase[k]! * total;
        let i = 1; while (i < lens.length - 1 && lens[i]! < d) i++;
        const [ax, az] = this.road[i - 1]!, [bx, bz] = this.road[i]!; const t = (d - lens[i - 1]!) / Math.max(1, lens[i]! - lens[i - 1]!);
        const hx = bx - ax, hz = bz - az; const hl = Math.hypot(hx, hz) || 1;
        const off = dir * 2.2;
        const x = ax + hx * t + (-hz / hl) * off, z = az + hz * t + (hx / hl) * off;
        counts.car = this.put('car', counts.car!, at(x, z, Math.atan2(hx, hz) + (dir < 0 ? Math.PI : 0)));
        if (night > 0.3) { const fx = Math.sin(Math.atan2(hx, hz)) * dir * 2.3, fz = Math.cos(Math.atan2(hx, hz)) * dir * 2.3; lights.add(x + fx, 0.8, z + fz, 3, 2.9, 2.5, 0.7); lights.add(x - fx, 0.9, z - fz, 2.4, 0.15, 0.1, 0.5); }
      });
    }
    for (const [k, im] of this.meshes) { im.count = counts[k] ?? 0; im.instanceMatrix.needsUpdate = true; }
  }
}
