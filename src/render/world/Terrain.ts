import { BufferAttribute, BufferGeometry, Mesh, PlaneGeometry } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, clamp, float, mix, normalWorld, positionWorld, smoothstep, texture, transformNormalToView, uniform, vec2, vec3, sin, time, max, min, select } from 'three/tsl';
import { heightAt, SEA_LEVEL, type TerrainKind } from '../../sim/terrain';
import { ledger } from '../ledger';
import { getNoiseTexture } from '../procedural/textures';

/** Paletas de suelo por tipo de escenario (lineal aprox.). */
const PAL: Record<TerrainKind, { grassA: [number, number, number]; grassB: [number, number, number]; dry: [number, number, number]; rock: [number, number, number]; beach: [number, number, number] }> = {
  valley: { grassA: [0.13, 0.17, 0.07], grassB: [0.2, 0.22, 0.1], dry: [0.33, 0.28, 0.16], rock: [0.24, 0.23, 0.22], beach: [0.4, 0.36, 0.27] },
  island: { grassA: [0.14, 0.2, 0.08], grassB: [0.24, 0.26, 0.11], dry: [0.42, 0.36, 0.2], rock: [0.3, 0.26, 0.22], beach: [0.72, 0.64, 0.48] },
  desert: { grassA: [0.55, 0.42, 0.26], grassB: [0.66, 0.52, 0.33], dry: [0.6, 0.47, 0.3], rock: [0.42, 0.3, 0.2], beach: [0.7, 0.58, 0.4] },
  fjord: { grassA: [0.1, 0.15, 0.08], grassB: [0.17, 0.2, 0.11], dry: [0.26, 0.24, 0.17], rock: [0.2, 0.21, 0.22], beach: [0.3, 0.29, 0.26] },
  bay: { grassA: [0.15, 0.19, 0.08], grassB: [0.24, 0.25, 0.12], dry: [0.36, 0.31, 0.19], rock: [0.3, 0.28, 0.25], beach: [0.66, 0.6, 0.47] },
};

export class Terrain {
  inner: Mesh; outer: Mesh; water: Mesh | null = null;
  snow = uniform(0); wet = uniform(0);
  constructor(public kind: TerrainKind, res: number, private bounds: { x0: number; x1: number; z0: number; z1: number }) {
    const mat = this.material();
    this.inner = this.makeGrid(7200, res, 0, 'terrain-inner', 0);
    this.inner.material = mat; this.inner.receiveShadow = true;
    this.outer = this.makeGrid(60000, 120, -1.5, 'terrain-outer', 3200);
    this.outer.material = mat; this.outer.receiveShadow = false;
    if (kind === 'island' || kind === 'fjord' || kind === 'bay') this.water = this.makeWater();
  }

  private makeGrid(size: number, seg: number, yOff: number, key: string, holeHalf: number): Mesh {
    const g = new PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    const pos = g.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      // El anillo exterior se hunde dentro del parche interior para no solaparse.
      const inside = holeHalf > 0 && Math.abs(x) < holeHalf && Math.abs(z) < holeHalf;
      pos.setY(i, heightAt(this.kind, x, z) + yOff - (inside ? 30 : 0));
    }
    g.computeVertexNormals();
    ledger.geometry(key, g);
    return new Mesh(g as BufferGeometry);
  }

  private material(): MeshStandardNodeMaterial {
    const p = PAL[this.kind];
    const noise = getNoiseTexture();
    const wp = positionWorld;
    const big = texture(noise, wp.xz.mul(1 / 2600)).r;
    const mid = texture(noise, wp.xz.mul(1 / 380)).g;
    const fine = texture(noise, wp.xz.mul(1 / 23)).b;
    const cells = texture(noise, wp.xz.mul(1 / 900)).a;
    const grassA = vec3(...p.grassA), grassB = vec3(...p.grassB);
    let col = mix(grassA, grassB, smoothstep(0.3, 0.7, big.mul(0.6).add(mid.mul(0.4))));
    // Parcelas y zonas secas
    col = mix(col, vec3(...p.dry), smoothstep(0.62, 0.85, cells.mul(0.6).add(mid.mul(0.4))).mul(0.3));
    // Franja de hierba segada del aeródromo (bandas alternas a lo largo de X).
    const inStrip = smoothstep(float(140), float(110), abs(wp.z)).mul(smoothstep(float(1500), float(1350), abs(wp.x)));
    const mow = smoothstep(0.3, 0.7, sin(wp.x.mul(0.105)).mul(0.5).add(0.5));
    col = mix(col, col.mul(mix(0.92, 1.07, mow)).mul(vec3(0.95, 1.04, 0.92)), inStrip.mul(this.kind === 'desert' ? 0 : 1));
    const slope = float(1).sub(normalWorld.y);
    // Mosaico agrícola fuera del recinto: parcelas con cultivos, surcos y setos en los lindes.
    if (this.kind !== 'desert') {
      const B = this.bounds;
      const inX = smoothstep(float(B.x0 - 260), float(B.x0 - 60), wp.x).mul(smoothstep(float(B.x1 + 260), float(B.x1 + 60), wp.x));
      const inZ = smoothstep(float(B.z0 - 260), float(B.z0 - 60), wp.z).mul(smoothstep(float(B.z1 + 260), float(B.z1 + 60), wp.z));
      const outside = float(1).sub(inX.mul(inZ));
      const size = vec2(210, 150);
      const cell = wp.xz.div(size).floor();
      const rnd = texture(noise, cell.mul(1 / 61).add(0.37)).a;
      const rnd2 = texture(noise, cell.mul(1 / 43).add(0.11)).r;
      const local = wp.xz.div(size).fract();
      const crop = mix(mix(vec3(0.17, 0.24, 0.07), vec3(0.42, 0.36, 0.15), smoothstep(0.35, 0.55, rnd)), mix(vec3(0.2, 0.14, 0.08), vec3(0.24, 0.3, 0.11), smoothstep(0.45, 0.6, rnd2)), smoothstep(0.55, 0.7, rnd));
      const rows = sin(select(rnd2.greaterThan(0.5), local.x, local.y).mul(size.x.div(2.4)).mul(6.283)).mul(0.07).add(1);
      const edge = min(min(local.x, float(1).sub(local.x)).mul(size.x), min(local.y, float(1).sub(local.y)).mul(size.y));
      const hedge = smoothstep(4.0, 1.5, edge).mul(smoothstep(0.3, 0.6, rnd2.add(0.2)));
      const flat = smoothstep(0.08, 0.03, slope);
      const fieldMask = outside.mul(flat).mul(this.kind === 'island' || this.kind === 'bay' ? 0.6 : 0.9);
      col = mix(col, crop.mul(rows).mul(fine.mul(0.2).add(0.9)), fieldMask);
      col = mix(col, vec3(0.04, 0.07, 0.025), hedge.mul(fieldMask));
    }
    // Roca en pendientes y nieve en cumbres
    col = mix(col, vec3(...p.rock).mul(mid.add(0.6)), smoothstep(0.18, 0.35, slope));
    const snowLine = this.kind === 'fjord' ? 260 : this.kind === 'valley' ? 650 : 99999;
    const peaks = smoothstep(float(snowLine), float(snowLine + 220), wp.y.add(mid.mul(120)));
    // Playas cerca del nivel del mar
    if (this.kind !== 'valley' && this.kind !== 'desert') col = mix(col, vec3(...p.beach), smoothstep(float(SEA_LEVEL + 4), float(SEA_LEVEL + 0.5), wp.y));
    // Dunas: rizos de viento
    if (this.kind === 'desert') col = col.mul(sin(wp.x.mul(0.35).add(wp.z.mul(0.12)).add(mid.mul(9))).mul(0.04).add(1));
    col = col.mul(fine.mul(0.25).add(0.88));
    // Nieve acumulada (clima) y mojado
    const snowAmt = clamp(max(peaks, this.snow.mul(smoothstep(0.15, 0.05, slope)).mul(fine.mul(0.3).add(0.85))), 0, 1);
    col = mix(col, vec3(0.82, 0.85, 0.9), snowAmt);
    col = col.mul(float(1).sub(this.wet.mul(0.28).mul(float(1).sub(snowAmt))));
    const m = new MeshStandardNodeMaterial();
    m.colorNode = col;
    m.roughnessNode = mix(float(0.95), float(0.55), this.wet).sub(snowAmt.mul(0.15));
    m.metalnessNode = float(0);
    return m;
  }

  private makeWater(): Mesh {
    const g = new PlaneGeometry(60000, 60000, 1, 1); g.rotateX(-Math.PI / 2);
    const m = new MeshStandardNodeMaterial();
    const noise = getNoiseTexture();
    const uvA = positionWorld.xz.mul(1 / 160).add(vec2(time.mul(0.01), time.mul(0.006)));
    const uvB = positionWorld.xz.mul(1 / 70).sub(vec2(time.mul(0.008), time.mul(-0.012)));
    const n = texture(noise, uvA).g.add(texture(noise, uvB).b).mul(0.5);
    const depthTint = mix(vec3(0.02, 0.09, 0.12), vec3(0.06, 0.2, 0.22), n);
    m.colorNode = depthTint;
    m.roughnessNode = mix(float(0.04), float(0.16), n).add(this.wet.mul(0.1));
    m.metalnessNode = float(0.0);
    // Normal perturbada barata (ondulación) sobre la normal del plano.
    m.normalNode = transformNormalToView(vec3(n.sub(0.5).mul(0.35), 1, texture(noise, uvB.mul(1.7)).r.sub(0.5).mul(0.35)).normalize());
    const mesh = new Mesh(g, m); mesh.position.y = SEA_LEVEL - 0.6; mesh.receiveShadow = true;
    return mesh;
  }

  dispose(): void {
    for (const m of [this.inner, this.outer, this.water]) { if (!m) continue; m.geometry.dispose(); (m.material as MeshStandardNodeMaterial).dispose(); }
  }
}
