import { AdditiveBlending, InstancedBufferAttribute, Sprite } from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import { cameraPosition, float, instancedDynamicBufferAttribute, max, uv, vec3, length, uniform } from 'three/tsl';
import { ledger } from '../ledger';

/**
 * Sistema de luces puntuales (balizas, luces de aeronaves y vehículos) como sprites instanciados:
 * una sola llamada de dibujo para miles de puntos. Tamaño mínimo en pantalla para que se lean de lejos.
 */
export class LightSprites {
  sprite: Sprite;
  pos: Float32Array; col: Float32Array; size: Float32Array;
  private aPos: InstancedBufferAttribute; private aCol: InstancedBufferAttribute; private aSize: InstancedBufferAttribute;
  n = 0;
  readonly cap: number;
  minPx = uniform(0.0016);
  constructor(cap: number, key: string) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 3); this.size = new Float32Array(cap);
    this.aPos = new InstancedBufferAttribute(this.pos, 3); this.aCol = new InstancedBufferAttribute(this.col, 3); this.aSize = new InstancedBufferAttribute(this.size, 1);
    const m = new SpriteNodeMaterial();
    type V3 = ReturnType<typeof vec3>; type F = ReturnType<typeof float>;
    const p = instancedDynamicBufferAttribute(this.aPos, 'vec3') as unknown as V3;
    const c = instancedDynamicBufferAttribute(this.aCol, 'vec3') as unknown as V3;
    const s = instancedDynamicBufferAttribute(this.aSize, 'float') as unknown as F;
    m.positionNode = p;
    const d = length(cameraPosition.sub(p));
    const sz = max(s, d.mul(this.minPx).mul(s.min(1.5).add(0.6)));
    m.scaleNode = vec3(sz, sz, 1).xy;
    const r = uv().sub(0.5).length().mul(2);
    const core = float(1).sub(r).clamp(0, 1);
    m.colorNode = c.mul(core.pow(2.2).mul(2.2).add(core.pow(12).mul(4)));
    m.opacityNode = core;
    m.transparent = true; m.depthWrite = false; m.blending = AdditiveBlending; m.fog = false;
    this.sprite = new Sprite(m);
    this.sprite.count = 0; this.sprite.frustumCulled = false; this.sprite.renderOrder = 10;
    ledger.set(`buf:${key}`, cap * 7 * 4);
  }
  begin(): void { this.n = 0; }
  add(x: number, y: number, z: number, r: number, g: number, b: number, size: number): void {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.size[i] = size;
  }
  end(): void {
    this.sprite.count = this.n;
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true;
    this.aPos.clearUpdateRanges(); this.aPos.addUpdateRange(0, this.n * 3);
    this.aCol.clearUpdateRanges(); this.aCol.addUpdateRange(0, this.n * 3);
    this.aSize.clearUpdateRanges(); this.aSize.addUpdateRange(0, this.n);
  }
}
