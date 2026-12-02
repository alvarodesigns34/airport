import { BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, Object3D, SphereGeometry, Vector3 } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { dot, float, fract, max, mix, normalize, positionLocal, pow, sin, smoothstep as sstep, time, uniform, vec2, vec3 } from 'three/tsl';
import { clamp, lerp, smoothstep } from '../../core/math';
import type { Engine } from '../Engine';

export interface AtmosState { minuteOfDay: number; dayOfYear: number; latitude: number; cloud: number; rain: number; snow: number; fog: number; storm: number; sand: number; lightning: number }

const c = (hex: string) => new Color(hex);
interface Key { e: number; zenith: Color; horizon: Color; sun: Color; sunI: number; hemiSky: Color; hemiGround: Color; hemiI: number; exp: number; sat: number }
/** Paleta estilizada por elevación solar (Art Bible v2). */
const KEYS: Key[] = [
  { e: -18, zenith: c('#0e1240'), horizon: c('#2b2f77'), sun: c('#9fb2ff'), sunI: 0.9, hemiSky: c('#5a63c9'), hemiGround: c('#1b1f45'), hemiI: 1.3, exp: 1.15, sat: 1.1 },
  { e: -5, zenith: c('#3a3f8f'), horizon: c('#e07a6a'), sun: c('#ffb08a'), sunI: 1.0, hemiSky: c('#9a9ad0'), hemiGround: c('#4a4050'), hemiI: 1.1, exp: 1.02, sat: 1.0 },
  { e: 3, zenith: c('#6a7ad0'), horizon: c('#ff9a62'), sun: c('#ffbe85'), sunI: 1.5, hemiSky: c('#f0d4c0'), hemiGround: c('#6a6450'), hemiI: 0.9, exp: 1.0, sat: 1.05 },
  { e: 12, zenith: c('#8ec5ff'), horizon: c('#ffd0a8'), sun: c('#ffe1b8'), sunI: 1.6, hemiSky: c('#cfe6ff'), hemiGround: c('#7c8a5a'), hemiI: 0.65, exp: 0.97, sat: 0.98 },
  { e: 35, zenith: c('#4fa8ff'), horizon: c('#cdebff'), sun: c('#fff5e6'), sunI: 1.75, hemiSky: c('#dff0ff'), hemiGround: c('#82a060'), hemiI: 0.62, exp: 0.95, sat: 0.95 },
  { e: 80, zenith: c('#3d9bff'), horizon: c('#c6e8ff'), sun: c('#ffffff'), sunI: 1.8, hemiSky: c('#e4f3ff'), hemiGround: c('#86a463'), hemiI: 0.62, exp: 0.95, sat: 0.95 },
];

export class Atmosphere {
  sky: Mesh;
  sun: DirectionalLight;
  hemi: HemisphereLight;
  fog: Fog;
  sunDir = new Vector3();
  elevation = 30;
  nightFactor = 0;
  private target = new Object3D();
  private u = { zenith: uniform(new Color()), horizon: uniform(new Color()), sunDir: uniform(new Vector3(0, 1, 0)), sunCol: uniform(new Color()), cloud: uniform(0.3), night: uniform(0), grey: uniform(0) };

  constructor(private engine: Engine) {
    const scene = engine.scene;
    // Cielo pintado: gradiente, disco solar con halo, nubes suaves y estrellas de noche.
    const u = this.u;
    const dir = normalize(positionLocal);
    const h = max(dir.y, 0);
    let col = mix(u.horizon, u.zenith, pow(h, 0.55));
    col = mix(col, vec3(0.62, 0.66, 0.72), u.grey);
    const sd = max(dot(dir, u.sunDir), 0);
    col = col.add(u.sunCol.mul(sstep(0.9975, 0.999, sd).mul(1.6).add(pow(sd, 18).mul(0.35))).mul(float(1).sub(u.night.mul(0.6))));
    // Nubes: bandas de ruido barato proyectadas en el domo
    const p = dir.xz.div(h.add(0.15)).mul(1.6).add(vec2(time.mul(0.004), 0));
    const n = sin(p.x.mul(2.1).add(sin(p.y.mul(1.7)))).mul(sin(p.y.mul(2.6).add(sin(p.x.mul(1.3))))).mul(0.5).add(0.5);
    const cloudMask = sstep(float(1).sub(u.cloud.mul(0.7)), float(1.05).sub(u.cloud.mul(0.6)), n).mul(sstep(0.0, 0.18, h));
    col = mix(col, mix(vec3(1, 1, 1), u.horizon, 0.25).mul(float(1).sub(u.night.mul(0.75))), cloudMask.mul(0.85));
    // Estrellas
    const st = fract(sin(dot(dir.mul(420).floor(), vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
    col = col.add(vec3(1, 1, 1).mul(sstep(0.996, 1.0, st)).mul(u.night).mul(float(1).sub(cloudMask)));
    const m = new MeshBasicNodeMaterial({ side: BackSide });
    m.colorNode = col; m.fog = false; m.depthWrite = false;
    this.sky = new Mesh(new SphereGeometry(40000, 32, 16), m);
    this.sky.frustumCulled = false; this.sky.renderOrder = -1;
    scene.add(this.sky);
    this.sun = new DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sz = engine.quality.shadowSize;
    this.sun.shadow.mapSize.set(sz, sz);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    this.sun.shadow.camera.near = 10; this.sun.shadow.camera.far = 6000;
    scene.add(this.sun); scene.add(this.target); this.sun.target = this.target;
    this.hemi = new HemisphereLight(0xffffff, 0x88aa66, 1);
    scene.add(this.hemi);
    this.fog = new Fog(0xcdebff, 3000, 30000);
    scene.fog = this.fog;
    scene.environment = null;
  }

  setShadowSize(sz: number): void { this.sun.shadow.mapSize.set(sz, sz); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null as unknown as typeof this.sun.shadow.map; }

  /** Dirección solar a partir de la hora, el día del año y la latitud. */
  static sunVector(minuteOfDay: number, doy: number, latDeg: number, out: Vector3): number {
    const decl = -23.44 * Math.cos((2 * Math.PI / 365) * (doy + 10)) * Math.PI / 180;
    const lat = latDeg * Math.PI / 180;
    const H = ((minuteOfDay / 60 - 12) * 15) * Math.PI / 180;
    const sinE = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H);
    const elev = Math.asin(clamp(sinE, -1, 1));
    const az = Math.atan2(-Math.sin(H), Math.tan(decl) * Math.cos(lat) - Math.sin(lat) * Math.cos(H));
    out.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), Math.cos(az) * Math.cos(elev)).normalize();
    return elev * 180 / Math.PI;
  }

  update(st: AtmosState, focus: Vector3, viewDist: number): void {
    const e = Atmosphere.sunVector(st.minuteOfDay, st.dayOfYear, st.latitude, this.sunDir);
    this.elevation = e;
    let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1]!.e < e) i++;
    const a = KEYS[i]!, b = KEYS[i + 1]!;
    const t = clamp((e - a.e) / (b.e - a.e), 0, 1);
    const overcast = clamp(st.cloud * 0.5 + st.rain * 0.6 + st.snow * 0.4 + st.fog * 0.5 + st.sand * 0.4, 0, 1);
    this.nightFactor = 1 - smoothstep(-10, 2, e);
    const u = this.u;
    (u.zenith.value as Color).copy(a.zenith).lerp(b.zenith, t);
    (u.horizon.value as Color).copy(a.horizon).lerp(b.horizon, t);
    if (st.sand > 0.2) (u.horizon.value as Color).lerp(c('#f0c27a'), st.sand * 0.6);
    (u.sunDir.value as Vector3).copy(this.sunDir);
    (u.sunCol.value as Color).copy(a.sun).lerp(b.sun, t);
    u.cloud.value = clamp(0.2 + st.cloud * 0.8, 0, 1);
    u.night.value = this.nightFactor;
    u.grey.value = overcast * 0.55 * (1 - this.nightFactor * 0.7);
    // Luz principal: sol de día, luna fría de noche
    const lightDir = e > -4 ? this.sunDir.clone() : this.sunDir.clone().multiplyScalar(-1).setY(Math.max(0.45, -this.sunDir.y));
    // Estilo juego: el sol de sombras nunca baja de ~23° (sin rayas kilométricas al amanecer/atardecer).
    if (lightDir.y < 0.42) lightDir.y = 0.42;
    lightDir.normalize();
    this.sun.color.copy(a.sun).lerp(b.sun, t);
    this.sun.intensity = lerp(a.sunI, b.sunI, t) * (1 - overcast * 0.55) + st.lightning * 6;
    const half = clamp(viewDist * 0.9, 140, 1800);
    const cam = this.sun.shadow.camera;
    const texel = (half * 2) / this.sun.shadow.mapSize.x;
    this.target.position.set(Math.round(focus.x / texel) * texel, 0, Math.round(focus.z / texel) * texel);
    this.sun.position.copy(this.target.position).addScaledVector(lightDir, 3000);
    if (cam.right !== half) { cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.updateProjectionMatrix(); }
    this.sun.castShadow = this.engine.quality.shadows;
    this.hemi.color.copy(a.hemiSky).lerp(b.hemiSky, t);
    this.hemi.groundColor.copy(a.hemiGround).lerp(b.hemiGround, t);
    this.hemi.intensity = lerp(a.hemiI, b.hemiI, t) * (1 + overcast * 0.2) + st.lightning * 2;
    // Niebla suave del color del horizonte (solo lejos, salvo niebla meteorológica)
    this.fog.color.copy(u.horizon.value as Color).lerp(c('#c9d2dc'), overcast * 0.5);
    const visFar = lerp(30000, 1400, clamp(st.fog * 1.1 + st.rain * 0.3 + st.snow * 0.45 + st.sand * 0.6, 0, 1));
    this.fog.far = visFar; this.fog.near = Math.min(5000, visFar * 0.25);
    const gr = this.engine.grade;
    gr.exposure.value = lerp(a.exp, b.exp, t);
    gr.saturation.value = lerp(a.sat, b.sat, t) * (1 - overcast * 0.2);
    (gr.tint.value as unknown as Color).setRGB(1, 1, 1);
  }
}
