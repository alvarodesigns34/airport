import { AdditiveBlending, InstancedBufferAttribute, InstancedMesh, PlaneGeometry } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { float, instancedDynamicBufferAttribute, positionLocal, uv, vec3, cos, sin, smoothstep } from 'three/tsl';
import { ledger } from '../ledger';

/**
 * Charcos de luz en el suelo (focos de plataforma, faros, luces de aterrizaje, terminal).
 * Quads planos aditivos instanciados: iluminación nocturna convincente por el coste de una llamada de dibujo.
 */
export class GroundGlow {
  mesh: InstancedMesh;
  private p: Float32Array; private c: Float32Array; private s: Float32Array;
  private aP: InstancedBufferAttribute; private aC: InstancedBufferAttribute; private aS: InstancedBufferAttribute;
  n = 0; readonly cap: number;
  constructor(cap = 1500) {
    this.cap = cap;
    this.p = new Float32Array(cap * 4); this.c = new Float32Array(cap * 3); this.s = new Float32Array(cap * 2);
    this.aP = new InstancedBufferAttribute(this.p, 4); this.aC = new InstancedBufferAttribute(this.c, 3); this.aS = new InstancedBufferAttribute(this.s, 2);
    const g = new PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
    type N = ReturnType<typeof vec3>;
    const P = instancedDynamicBufferAttribute(this.aP, 'vec4') as unknown as ReturnType<typeof vec3> & { w: ReturnType<typeof float> };
    const C = instancedDynamicBufferAttribute(this.aC, 'vec3') as unknown as N;
    const S = instancedDynamicBufferAttribute(this.aS, 'vec2') as unknown as ReturnType<typeof vec3>;
    const m = new MeshBasicNodeMaterial();
    const lx = positionLocal.x.mul(S.x), lz = positionLocal.z.mul(S.y);
    const h = P.w; const ch = cos(h), sh = sin(h);
    m.positionNode = vec3(P.x.add(lx.mul(ch)).add(lz.mul(sh)), P.y, P.z.sub(lx.mul(sh)).add(lz.mul(ch)));
    const d = uv().sub(0.5).length().mul(2);
    m.colorNode = C.mul(smoothstep(1, 0, d).pow(1.6));
    m.transparent = true; m.depthWrite = false; m.blending = AdditiveBlending; m.fog = false;
    m.polygonOffset = true; m.polygonOffsetFactor = -6; m.polygonOffsetUnits = -6;
    this.mesh = new InstancedMesh(g, m, cap); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 9;
    ledger.set('buf:glow', cap * 9 * 4);
  }
  begin(): void { this.n = 0; }
  /** Charco elíptico: ancho a lo largo de X local, largo a lo largo de Z local rotado `hdg`. */
  add(x: number, z: number, w: number, l: number, hdg: number, r: number, g: number, b: number, y = 0.2): void {
    if (this.n >= this.cap) return; const i = this.n++;
    this.p[i * 4] = x; this.p[i * 4 + 1] = y; this.p[i * 4 + 2] = z; this.p[i * 4 + 3] = hdg;
    this.c[i * 3] = r; this.c[i * 3 + 1] = g; this.c[i * 3 + 2] = b; this.s[i * 2] = w; this.s[i * 2 + 1] = l;
  }
  end(): void {
    this.mesh.count = this.n;
    for (const a of [this.aP, this.aC, this.aS]) a.needsUpdate = true;
  }
}
