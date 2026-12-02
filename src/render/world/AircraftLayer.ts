import { BackSide, Color, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, Object3D, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { MeshToonNodeMaterial } from 'three/webgpu';
import { toonMat } from '../materials/toon';
import { attribute, float, mix, normalLocal, positionGeometry, positionLocal, select, smoothstep, uniform, vec3, abs } from 'three/tsl';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { lerpAngle } from '../../core/math';
import { FAMILY_LIST, type AircraftFamily } from '../../sim/data/aircraft';
import { AIRLINES } from '../../sim/data/airlines';
import { A_STRIDE } from '../../sim/protocol';
import { L_BEACON, L_LANDING, L_NAV, L_STROBE, L_TAXI } from '../../sim/systems/flights';
import type { GameClient } from '../../game/GameClient';
import { ledger } from '../ledger';
import { SPECS, buildAircraftBody, buildGear, buildRotor, lightPoints } from '../procedural/aircraftGeo';
import type { LightSprites } from './LightSprites';

const MAX_PER_FAMILY = 48;
const OUTLINE = 0.16;
/** Escala de juguete: aviones algo mayores que la realidad para leerse desde la cámara de gestión. */
const TOY = 1.25;

interface FamilyMeshes {
  fam: AircraftFamily; body: InstancedMesh; outline: InstancedMesh; gear: InstancedMesh; rotor: InstancedMesh | null; mounts: Array<[number, number, number]>; prop: boolean;
  slots: number[]; byId: Map<number, number>; colors: { body: InstancedBufferAttribute; tail: InstancedBufferAttribute; accent: InstancedBufferAttribute; belly: InstancedBufferAttribute };
  lp: ReturnType<typeof lightPoints>; spin: Float32Array;
}

export interface AircraftPose { id: number; fam: AircraftFamily; x: number; y: number; z: number; hdg: number; state: number; spd: number; lights: number; gear: number; rpm: number }

const tmpM = new Matrix4(), tmpM2 = new Matrix4(), tmpM3 = new Matrix4(), tmpM4 = new Matrix4(), tmpQ = new Quaternion(), tmpE = new Euler(0, 0, 0, 'YXZ'), tmpV = new Vector3(), tmpS = new Vector3(1, 1, 1), zero = new Matrix4().makeScale(0, 0, 0);

export class AircraftLayer {
  root = new Object3D();
  fams: FamilyMeshes[] = [];
  night = uniform(0);
  poses: AircraftPose[] = [];
  private time = 0;

  constructor() {
    for (const fam of FAMILY_LIST) this.fams.push(this.makeFamily(fam));
  }

  private bodyMaterial(fam: AircraftFamily): MeshToonNodeMaterial {
    const s = SPECS[fam];
    const part = attribute('part', 'float');
    const cBody = attribute('iBody', 'vec3'), cTail = attribute('iTail', 'vec3'), cAcc = attribute('iAccent', 'vec3'), cBelly = attribute('iBelly', 'vec3');
    const p = positionGeometry;
    const isP = (v: number) => abs(part.sub(v)).lessThan(0.5);
    // Ventanillas: banda periódica a lo largo del fuselaje
    const inBand = abs(p.y.sub(s.windows.y)).lessThan(s.radius * 0.11).and(p.z.greaterThan(s.windows.z0)).and(p.z.lessThan(s.windows.z1)).and(p.x.abs().greaterThan(s.radius * 0.6));
    const win = inBand.and(p.z.div(s.windows.pitch).fract().lessThan(0.42));
    const deck2 = s.windows.deck2 ? abs(p.y.sub(s.windows.y + s.windows.deck2 * 0.25)).lessThan(s.radius * 0.09).and(p.z.greaterThan(s.windows.z0 * 0.5)).and(p.z.lessThan(s.windows.z1)).and(p.z.div(s.windows.pitch).fract().lessThan(0.4)).and(p.x.abs().greaterThan(s.radius * 0.5)) : null;
    const windowMask = deck2 ? win.or(deck2) : win;
    // Franja (cheatline) bajo las ventanillas
    const stripe = abs(p.y.sub(s.windows.y - s.radius * 0.32)).lessThan(s.radius * 0.07);
    const metal = vec3(0.72, 0.76, 0.82);
    let col = select(isP(1), cBelly, cBody);
    col = select(isP(0).and(stripe), cAcc, col);
    col = select(isP(2), cTail, col);
    col = select(isP(3), metal, col);
    col = select(isP(4), mix(cBody, metal, 0.35), col);
    col = select(isP(5), vec3(0.015, 0.02, 0.03), col);
    col = select(isP(6), vec3(0.05, 0.05, 0.055), col);
    col = select(isP(7), cAcc, col);
    col = select(windowMask, vec3(0.03, 0.035, 0.045), col);
    // Líneas de panel sutiles
    const panel = smoothstep(0.47, 0.495, abs(p.z.div(1.6).fract().sub(0.5))).mul(0.12);
    col = col.mul(float(1).sub(panel));
    const m = toonMat();
    m.colorNode = col;
    m.emissiveNode = select(windowMask, vec3(1.0, 0.78, 0.5).mul(this.night).mul(0.9), vec3(0, 0, 0));
    return m;
  }

  private makeFamily(fam: AircraftFamily): FamilyMeshes {
    const bodyGeo = buildAircraftBody(fam);
    const n = MAX_PER_FAMILY;
    const mk = (k: string) => { const a = new InstancedBufferAttribute(new Float32Array(n * 3), 3); bodyGeo.setAttribute(k, a); return a; };
    const colors = { body: mk('iBody'), tail: mk('iTail'), accent: mk('iAccent'), belly: mk('iBelly') };
    ledger.geometry(`ac-${fam}`, bodyGeo);
    const body = new InstancedMesh(bodyGeo, this.bodyMaterial(fam), n);
    body.castShadow = true; body.receiveShadow = true; body.count = 0; body.frustumCulled = false;
    const gearGeo = buildGear(fam); ledger.geometry(`gear-${fam}`, gearGeo);
    const gmat = toonMat(); gmat.colorNode = vec3(0.12, 0.12, 0.13);
    const gear = new InstancedMesh(gearGeo, gmat, n); gear.castShadow = true; gear.count = 0; gear.frustumCulled = false;
    const r = buildRotor(fam);
    let rotor: InstancedMesh | null = null;
    if (r) {
      ledger.geometry(`rotor-${fam}`, r.geo);
      const rm = toonMat(); rm.colorNode = vec3(0.06, 0.06, 0.065);
      if (r.prop) { rm.transparent = true; rm.opacityNode = float(0.85); }
      rotor = new InstancedMesh(r.geo as BufferGeometry, rm, n * r.mounts.length); rotor.count = 0; rotor.frustumCulled = false; rotor.castShadow = false;
      this.root.add(rotor);
    }
    // Contorno cartoon (casco invertido): comparte geometría y matrices de instancia con el cuerpo.
    const om = new MeshBasicNodeMaterial({ side: BackSide });
    om.positionNode = positionLocal.add(normalLocal.mul(OUTLINE * Math.max(0.6, SPECS[fam].radius * 0.35)));
    om.colorNode = vec3(0.07, 0.08, 0.2);
    const outline = new InstancedMesh(bodyGeo, om, n); outline.instanceMatrix = body.instanceMatrix; outline.count = 0; outline.frustumCulled = false;
    this.root.add(body, gear, outline);
    return { fam, body, outline, gear, rotor, mounts: r?.mounts ?? [], prop: r?.prop ?? false, slots: new Array(n).fill(-1), byId: new Map(), colors, lp: lightPoints(fam), spin: new Float32Array(n) };
  }

  private setLivery(f: FamilyMeshes, slot: number, airlineIdx: number): void {
    const al = AIRLINES[airlineIdx] ?? AIRLINES[1]!;
    const put = (a: InstancedBufferAttribute, hex: string) => { const c = new Color(hex).convertSRGBToLinear(); a.setXYZ(slot, c.r, c.g, c.b); a.needsUpdate = true; };
    put(f.colors.body, al.livery.body); put(f.colors.tail, al.livery.tail); put(f.colors.accent, al.livery.accent); put(f.colors.belly, al.livery.belly);
  }

  /** Actualiza instancias desde los snapshots interpolados. */
  update(client: GameClient, now: number, dt: number, lights: LightSprites): void {
    this.time += dt;
    const curr = client.curr; if (!curr) return;
    const prev = client.prev; const a = client.alpha(now);
    const seen = new Set<number>();
    this.poses.length = 0;
    for (const f of this.fams) { f.body.count = 0; f.gear.count = 0; if (f.rotor) f.rotor.count = 0; }
    const fc = curr.f32;
    for (let i = 0; i < curr.nA; i++) {
      const o = i * A_STRIDE;
      const id = fc[o]!; const famIdx = fc[o + 1]!; const fam = FAMILY_LIST[famIdx]!; const F = this.fams[famIdx]!;
      seen.add(id);
      let slot = F.byId.get(id);
      if (slot === undefined) { slot = F.slots.indexOf(-1); if (slot < 0) continue; F.slots[slot] = id; F.byId.set(id, slot); this.setLivery(F, slot, fc[o + 2]!); }
      // Interpolación con el snapshot anterior
      let x = fc[o + 3]!, y = fc[o + 4]!, z = fc[o + 5]!, hdg = fc[o + 6]!, pitch = fc[o + 7]!, roll = fc[o + 8]!;
      const po = prev?.aIndex.get(id);
      if (prev && po !== undefined) {
        const p = prev.f32; const t = Math.min(1, a);
        const ex = a > 1 ? a - 1 : 0; // extrapolación breve si llega tarde el siguiente snapshot
        x = p[po + 3]! + (x - p[po + 3]!) * (t + ex); y = p[po + 4]! + (y - p[po + 4]!) * (t + ex); z = p[po + 5]! + (z - p[po + 5]!) * (t + ex);
        hdg = lerpAngle(p[po + 6]!, hdg, t); pitch = p[po + 7]! + (pitch - p[po + 7]!) * t; roll = p[po + 8]! + (roll - p[po + 8]!) * t;
      }
      const gear = fc[o + 9]!, rpm = fc[o + 11]!, lightsBits = fc[o + 13]!, state = fc[o + 14]!, spd = fc[o + 15]!;
      tmpE.set(-pitch, hdg, -roll, 'YXZ'); tmpQ.setFromEuler(tmpE);
      tmpM.compose(tmpV.set(x, y, z), tmpQ, tmpS.set(TOY, TOY, TOY));
      F.body.setMatrixAt(slot, tmpM);
      // Tren: escala desde el punto de anclaje
      const s = SPECS[fam]; const top = s.height - s.radius * 0.5;
      const g = Math.max(0.001, gear);
      tmpM2.makeTranslation(0, top, 0).multiply(tmpM4.makeScale(g, g, g)).multiply(tmpM3.makeTranslation(0, -top, 0));
      F.gear.setMatrixAt(slot, tmpM3.copy(tmpM).multiply(tmpM2));
      // Rotores
      if (F.rotor) {
        F.spin[slot] = (F.spin[slot]! + dt * (F.prop ? 38 : 22) * rpm) % (Math.PI * 2);
        F.mounts.forEach((m, k) => {
          tmpM2.makeRotationZ(F.spin[slot]! + k * 0.7).setPosition(m[0], m[1], m[2]);
          F.rotor!.setMatrixAt(slot * F.mounts.length + k, tmpM3.copy(tmpM).multiply(tmpM2));
        });
      }
      F.body.count = Math.max(F.body.count, slot + 1); F.gear.count = F.body.count;
      if (F.rotor) F.rotor.count = F.body.count * F.mounts.length;
      this.poses.push({ id, fam, x, y, z, hdg, state, spd, lights: lightsBits, gear, rpm });
      this.addLights(F, tmpM, lightsBits, id, lights);
    }
    // Liberar slots de aeronaves que ya no existen
    for (const F of this.fams) {
      for (const [id, slot] of F.byId) if (!seen.has(id)) { F.byId.delete(id); F.slots[slot] = -1; F.body.setMatrixAt(slot, zero); F.gear.setMatrixAt(slot, zero); if (F.rotor) for (let k = 0; k < F.mounts.length; k++) F.rotor.setMatrixAt(slot * F.mounts.length + k, zero); }
      let maxSlot = -1; F.slots.forEach((v, i) => { if (v >= 0) maxSlot = i; });
      F.body.count = maxSlot + 1; F.gear.count = maxSlot + 1; F.outline.count = maxSlot + 1; if (F.rotor) F.rotor.count = (maxSlot + 1) * F.mounts.length;
      F.body.instanceMatrix.needsUpdate = true; F.gear.instanceMatrix.needsUpdate = true; if (F.rotor) F.rotor.instanceMatrix.needsUpdate = true;
    }
  }

  private addLights(F: FamilyMeshes, m: Matrix4, bits: number, id: number, L: LightSprites): void {
    const t = this.time + id * 0.37;
    const w = (p: [number, number, number]) => tmpV.set(p[0], p[1], p[2]).applyMatrix4(m);
    const lp = F.lp;
    const sz = Math.max(0.6, SPECS[F.fam].wingSpan / 40);
    if (bits & L_NAV) {
      let v = w(lp.navL); L.add(v.x, v.y, v.z, 3.5, 0.15, 0.1, 0.9 * sz);
      v = w(lp.navR); L.add(v.x, v.y, v.z, 0.1, 3.2, 0.5, 0.9 * sz);
      v = w(lp.tail); L.add(v.x, v.y, v.z, 2.5, 2.5, 2.4, 0.7 * sz);
    }
    if (bits & L_BEACON) {
      const on = Math.max(0, Math.sin(t * 6.3)) ** 6;
      if (on > 0.05) { let v = w(lp.beaconTop); L.add(v.x, v.y, v.z, 6 * on, 0.3 * on, 0.2 * on, 1.1 * sz); v = w(lp.beaconBot); L.add(v.x, v.y, v.z, 6 * on, 0.3 * on, 0.2 * on, 1.1 * sz); }
    }
    if (bits & L_STROBE) {
      const ph = (t * 0.9) % 1; const on = ph < 0.04 || (ph > 0.1 && ph < 0.13) ? 1 : 0;
      if (on) { let v = w(lp.navL); L.add(v.x, v.y, v.z, 14, 14, 15, 1.6 * sz); v = w(lp.navR); L.add(v.x, v.y, v.z, 14, 14, 15, 1.6 * sz); }
    }
    if (bits & (L_LANDING | L_TAXI)) {
      const k = bits & L_LANDING ? 9 : 4;
      let v = w(lp.landing); L.add(v.x, v.y, v.z, k, k * 0.96, k * 0.88, 1.4 * sz);
      v = w([-lp.landing[0], lp.landing[1], lp.landing[2]]); L.add(v.x, v.y, v.z, k, k * 0.96, k * 0.88, 1.4 * sz);
    }
  }

  /** Aeronave más cercana a un punto de pantalla (para selección táctil). */
  pick(project: (x: number, y: number, z: number) => [number, number, boolean], sx: number, sy: number, radiusPx: number): number {
    let best = -1, bd = radiusPx;
    for (const p of this.poses) {
      const [px, py, vis] = project(p.x, p.y + SPECS[p.fam].height, p.z); if (!vis) continue;
      const d = Math.hypot(px - sx, py - sy);
      if (d < bd) { bd = d; best = p.id; }
    }
    return best;
  }
}
