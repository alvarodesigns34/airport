import { BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, Object3D, Scene, SphereGeometry, Vector3 } from 'three';
import { MeshBasicNodeMaterial, PMREMGenerator, type WebGPURenderer } from 'three/webgpu';
import { dot, max, mix, normalize, positionLocal, pow, smoothstep as sstep, uniform, vec4 } from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { clamp, lerp, smoothstep } from '../../core/math';
import type { Engine } from '../Engine';

export interface AtmosState { minuteOfDay: number; dayOfYear: number; latitude: number; cloud: number; rain: number; snow: number; fog: number; storm: number; sand: number; lightning: number }

const c = (hex: string) => new Color(hex);
/** Paleta por elevación solar (grados). Interpolada. */
const KEYS: Array<{ e: number; sun: Color; sunI: number; sky: Color; ground: Color; hemiI: number; fog: Color; exp: number; sat: number; tint: Color }> = [
  { e: -18, sun: c('#a9bfff'), sunI: 0.55, sky: c('#1d3160'), ground: c('#0c0f14'), hemiI: 0.75, fog: c('#121d33'), exp: 1.55, sat: 0.85, tint: c('#c9d6ff') },
  { e: -6, sun: c('#ffa06e'), sunI: 0.5, sky: c('#4a5a8e'), ground: c('#1c1812'), hemiI: 0.7, fog: c('#5a5470'), exp: 1.4, sat: 0.95, tint: c('#f0dcff') },
  { e: 2, sun: c('#ff9a55'), sunI: 1.6, sky: c('#8fa3c7'), ground: c('#3b2f25'), hemiI: 0.55, fog: c('#d9a27f'), exp: 1.05, sat: 1.08, tint: c('#fff0e0') },
  { e: 10, sun: c('#ffc890'), sunI: 2.6, sky: c('#9ec0e8'), ground: c('#4a4336'), hemiI: 0.6, fog: c('#c7c9cf'), exp: 1.0, sat: 1.05, tint: c('#fff7ee') },
  { e: 35, sun: c('#fff2e0'), sunI: 3.2, sky: c('#a9cdf3'), ground: c('#4f4a3e'), hemiI: 0.65, fog: c('#bfd0e2'), exp: 0.95, sat: 1.0, tint: c('#ffffff') },
  { e: 70, sun: c('#fff8f0'), sunI: 3.4, sky: c('#a5ccf5'), ground: c('#555044'), hemiI: 0.65, fog: c('#c4d6ea'), exp: 0.93, sat: 1.0, tint: c('#ffffff') },
];

export class Atmosphere {
  sky: SkyMesh;
  sun: DirectionalLight;
  hemi: HemisphereLight;
  fog: Fog;
  sunDir = new Vector3();
  elevation = 30;
  private pmrem: PMREMGenerator;
  private envScene = new Scene();
  private envMesh: Mesh;
  private envU = { zenith: uniform(new Color(0.3, 0.5, 0.9)), horizon: uniform(new Color(0.7, 0.75, 0.8)), ground: uniform(new Color(0.15, 0.14, 0.12)), sunDir: uniform(new Vector3(0, 1, 0)), sunCol: uniform(new Color(1, 1, 1)), sunI: uniform(4) };
  private lastEnvElev = 999;
  private lastEnvCloud = -1;
  private target = new Object3D();
  private envRT: ReturnType<PMREMGenerator['fromScene']> | null = null;
  nightFactor = 0;
  skyGain = uniform(0.6);

  constructor(private engine: Engine) {
    const scene = engine.scene;
    this.sky = new SkyMesh();
    this.sky.scale.setScalar(45000);
    this.sky.turbidity.value = 3; this.sky.rayleigh.value = 1.6; this.sky.mieCoefficient.value = 0.004; this.sky.mieDirectionalG.value = 0.82;
    // Ganancia del cielo: el modelo Preetham es mucho más brillante que la escena iluminada.
    const mat = this.sky.material as unknown as { colorNode: ReturnType<typeof vec4> };
    const orig = mat.colorNode;
    mat.colorNode = vec4(orig.rgb.mul(this.skyGain), 1);
    scene.add(this.sky);
    // Entorno para reflejos PBR: gradiente propio (cielo/horizonte/suelo + sol), de brillo controlado.
    const dir = normalize(positionLocal);
    const u = this.envU;
    const skyGrad = mix(u.horizon, u.zenith, sstep(0.0, 0.55, dir.y));
    const ground = mix(u.horizon, u.ground, sstep(0.0, -0.25, dir.y));
    const base = mix(ground, skyGrad, sstep(-0.02, 0.02, dir.y));
    const sunGlow = pow(max(dot(dir, u.sunDir), 0), 220).mul(u.sunI).add(pow(max(dot(dir, u.sunDir), 0), 12).mul(u.sunI.mul(0.06)));
    const em = new MeshBasicNodeMaterial({ side: BackSide });
    em.colorNode = base.add(u.sunCol.mul(sunGlow));
    this.envMesh = new Mesh(new SphereGeometry(100, 32, 16), em);
    this.envScene.add(this.envMesh);
    this.sun = new DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sz = engine.quality.shadowSize;
    this.sun.shadow.mapSize.set(sz, sz);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    this.sun.shadow.camera.near = 10; this.sun.shadow.camera.far = 6000;
    scene.add(this.sun); scene.add(this.target); this.sun.target = this.target;
    this.hemi = new HemisphereLight(0xbfd6ff, 0x4a4336, 0.6);
    scene.add(this.hemi);
    this.fog = new Fog(0xbfd0e2, 2500, 26000);
    scene.fog = this.fog;
    this.pmrem = new PMREMGenerator(engine.renderer as unknown as WebGPURenderer);
  }

  setShadowSize(sz: number): void { this.sun.shadow.mapSize.set(sz, sz); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null as unknown as typeof this.sun.shadow.map; }

  /** Dirección solar a partir de la hora, el día del año y la latitud. */
  static sunVector(minuteOfDay: number, doy: number, latDeg: number, out: Vector3): number {
    const decl = -23.44 * Math.cos((2 * Math.PI / 365) * (doy + 10)) * Math.PI / 180;
    const lat = latDeg * Math.PI / 180;
    const H = ((minuteOfDay / 60 - 12) * 15) * Math.PI / 180;
    const sinE = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H);
    const elev = Math.asin(clamp(sinE, -1, 1));
    const az = Math.atan2(-Math.sin(H), Math.tan(decl) * Math.cos(lat) - Math.sin(lat) * Math.cos(H)); // desde el sur
    // Mundo: +Z = sur (la pista 09/27 va de oeste a este en X).
    out.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), Math.cos(az) * Math.cos(elev)).normalize();
    return elev * 180 / Math.PI;
  }

  update(st: AtmosState, focus: Vector3, viewDist: number): void {
    const e = Atmosphere.sunVector(st.minuteOfDay, st.dayOfYear, st.latitude, this.sunDir);
    this.elevation = e;
    // Interpolación de paleta
    let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1]!.e < e) i++;
    const a = KEYS[i]!, b = KEYS[i + 1]!;
    const t = clamp((e - a.e) / (b.e - a.e), 0, 1);
    const overcast = clamp(st.cloud * 0.8 + st.rain * 0.6 + st.snow * 0.5 + st.fog * 0.6 + st.sand * 0.5, 0, 1);
    const sunCol = a.sun.clone().lerp(b.sun, t);
    const sunI = lerp(a.sunI, b.sunI, t) * (1 - overcast * 0.75);
    this.nightFactor = 1 - smoothstep(-10, 2, e);
    // Luz principal: sol de día, luna de noche (dirección opuesta y fría).
    const lightDir = e > -4 ? this.sunDir.clone() : this.sunDir.clone().multiplyScalar(-1).setY(Math.max(0.35, -this.sunDir.y));
    if (lightDir.y < 0.06) lightDir.y = 0.06;
    lightDir.normalize();
    this.sun.color.copy(sunCol);
    this.sun.intensity = sunI + st.lightning * 6;
    const dist = 3000;
    this.sun.position.copy(focus).addScaledVector(lightDir, dist);
    this.target.position.copy(focus);
    // Sombra ajustada al área visible con ajuste a texel (estable al mover la cámara).
    const half = clamp(viewDist * 0.9, 140, 1800);
    const cam = this.sun.shadow.camera;
    const texel = (half * 2) / this.sun.shadow.mapSize.x;
    this.target.position.x = Math.round(this.target.position.x / texel) * texel;
    this.target.position.z = Math.round(this.target.position.z / texel) * texel;
    this.sun.position.copy(this.target.position).addScaledVector(lightDir, dist);
    if (cam.right !== half) { cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.updateProjectionMatrix(); }
    this.sun.castShadow = sunI > 0.12 && this.engine.quality.shadows;
    // Hemisférica
    this.hemi.color.copy(a.sky).lerp(b.sky, t).lerp(c('#9aa3ad'), overcast * 0.6);
    this.hemi.groundColor.copy(a.ground).lerp(b.ground, t);
    this.hemi.intensity = lerp(a.hemiI, b.hemiI, t) * (1 + overcast * 0.25) + st.lightning * 2;
    // Cielo
    this.sky.sunPosition.value.copy(this.sunDir).multiplyScalar(450000);
    this.sky.turbidity.value = 2.5 + overcast * 8 + st.sand * 10;
    this.sky.rayleigh.value = lerp(1.4, 0.6, overcast) + (e < 8 ? 0.8 : 0);
    this.sky.cloudCoverage.value = clamp(0.25 + st.cloud * 0.7, 0, 1);
    this.sky.cloudDensity.value = 0.35 + overcast * 0.5;
    this.skyGain.value = lerp(0.42, 0.62, smoothstep(0, 25, e)) * (1 - overcast * 0.3);
    // Niebla de profundidad
    const fogCol = a.fog.clone().lerp(b.fog, t).lerp(c(st.sand > 0.2 ? '#c8a878' : '#9aa1a8'), overcast * 0.7);
    this.fog.color.copy(fogCol);
    const visFar = lerp(26000, 1500, clamp(st.fog * 1.1 + st.rain * 0.35 + st.snow * 0.5 + st.sand * 0.7, 0, 1));
    this.fog.far = visFar; this.fog.near = Math.min(2500, visFar * 0.05);
    // Gradación
    const gr = this.engine.grade;
    gr.exposure.value = lerp(a.exp, b.exp, t) * (1 - overcast * 0.08);
    gr.saturation.value = lerp(a.sat, b.sat, t) * (1 - overcast * 0.25);
    (gr.tint.value as unknown as Color).copy(a.tint).lerp(b.tint, t);
    // Entorno (reflejos PBR): se regenera solo si cambia bastante la luz.
    if (Math.abs(e - this.lastEnvElev) > 2.5 || Math.abs(st.cloud - this.lastEnvCloud) > 0.15) this.refreshEnv(st);
  }

  private refreshEnv(st: AtmosState): void {
    if (location.search.includes('noenv')) return;
    this.lastEnvElev = this.elevation; this.lastEnvCloud = st.cloud;
    const u = this.envU;
    (u.zenith.value as Color).copy(this.hemi.color).multiplyScalar(0.9);
    (u.horizon.value as Color).copy(this.fog.color).multiplyScalar(0.85);
    (u.ground.value as Color).copy(this.hemi.groundColor).multiplyScalar(0.6);
    (u.sunDir.value as Vector3).copy(this.sunDir);
    (u.sunCol.value as Color).copy(this.sun.color);
    u.sunI.value = Math.max(0, this.sun.intensity) * 1.5 * (1 - st.cloud * 0.7);
    try {
      // Se reutiliza siempre el mismo render target (evita acumular recursos en el proceso GPU de WebKit).
      const rt = this.pmrem.fromScene(this.envScene as unknown as Scene, 0, 1, 100, { size: 128, renderTarget: this.envRT });
      this.envRT = rt;
      if (this.engine.scene.environment !== rt.texture) this.engine.scene.environment = rt.texture;
      this.engine.scene.environmentIntensity = clamp(0.35 + (1 - this.nightFactor) * 0.45, 0.2, 0.8);
    } catch (err) { console.warn('PMREM falló', err); }
  }

  get skyMesh(): Mesh { return this.sky; }
}
