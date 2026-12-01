import { InstancedBufferAttribute, InstancedMesh, PlaneGeometry, Vector3 } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, float, fract, positionLocal, sin, time, uniform, vec3, mix, normalize, cross } from 'three/tsl';
import { ledger } from '../ledger';

/**
 * Precipitación barata: miles de gotas/copos instanciados en una caja que sigue a la cámara.
 * Todo el movimiento ocurre en el shader de vértices (sin coste de CPU por partícula).
 */
export class Weather {
  mesh: InstancedMesh;
  center = uniform(new Vector3());
  rain = uniform(0); snow = uniform(0); sand = uniform(0); box = uniform(260); wind = uniform(new Vector3()); bright = uniform(1);
  private readonly N = 7000;
  constructor() {
    const g = new PlaneGeometry(1, 1);
    const seed = new Float32Array(this.N * 4);
    for (let i = 0; i < this.N; i++) { seed[i * 4] = Math.random(); seed[i * 4 + 1] = Math.random(); seed[i * 4 + 2] = Math.random(); seed[i * 4 + 3] = Math.random(); }
    g.setAttribute('seed', new InstancedBufferAttribute(seed, 4));
    ledger.set('buf:weather', seed.byteLength);
    const m = new MeshBasicNodeMaterial();
    const s = attribute('seed', 'vec4');
    const isSnow = this.snow.greaterThan(this.rain);
    const fallSpeed = mix(float(90), float(6), isSnow.select(float(1), float(0)));
    const B = this.box;
    const y = fract(s.y.sub(time.mul(fallSpeed).div(B.mul(0.6)))).mul(B.mul(0.6));
    const drift = this.wind.mul(float(1).sub(y.div(B.mul(0.6)))).mul(isSnow.select(float(2.5), float(0.6)));
    const sway = isSnow.select(sin(time.mul(1.3).add(s.w.mul(20))).mul(1.2), float(0));
    const base = vec3(s.x.sub(0.5).mul(B).add(sway), y, s.z.sub(0.5).mul(B)).add(this.center).add(drift);
    // Orientación tipo billboard vertical (las gotas son trazos alargados)
    const toCam = normalize(cameraPosition.sub(base));
    const right = normalize(cross(vec3(0, 1, 0), toCam));
    const w = isSnow.select(float(0.18), float(0.03)), h = isSnow.select(float(0.18), float(1.6));
    m.positionNode = base.add(right.mul(positionLocal.x.mul(w))).add(vec3(0, positionLocal.y.mul(h), 0));
    m.colorNode = isSnow.select(vec3(0.95, 0.96, 1.0), vec3(0.75, 0.8, 0.88)).mul(this.bright);
    m.opacityNode = isSnow.select(float(0.9), float(0.28));
    m.transparent = true; m.depthWrite = false;
    this.mesh = new InstancedMesh(g, m, this.N);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 12;
  }
  update(center: Vector3, camDist: number, rain: number, snow: number, windFrom: number, windKt: number, night: number): void {
    const amt = Math.max(rain, snow);
    (this.center.value as Vector3).set(center.x, Math.max(0, center.y - 20), center.z);
    this.box.value = Math.min(420, Math.max(120, camDist * 0.55));
    // Con cámara muy alejada no se dibuja (no se apreciaría y cuesta relleno).
    this.mesh.count = camDist > 2200 ? 0 : Math.floor(this.N * Math.min(1, amt * 1.2));
    this.rain.value = rain; this.snow.value = snow;
    const k = windKt * 0.5; (this.wind.value as Vector3).set(-Math.sin(windFrom) * k, 0, -Math.cos(windFrom) * k);
    this.bright.value = 1 - night * 0.55;
  }
}
