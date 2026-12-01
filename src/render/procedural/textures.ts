import { CanvasTexture, DataTexture, LinearMipmapLinearFilter, LinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType, type Texture } from 'three';
import { ledger } from '../ledger';

/** Ruido de valor periódico (tileable) en CPU. */
function tileNoise(size: number, period: number, seed: number): Float32Array {
  const g = new Float32Array(period * period);
  let s = seed >>> 0;
  for (let i = 0; i < g.length; i++) { s = Math.imul(s ^ (s >>> 15), 2246822519) + 374761393 >>> 0; g[i] = (s >>> 8) / 16777216; }
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = (x / size) * period, fy = (y / size) * period;
    const x0 = Math.floor(fx), y0 = Math.floor(fy); const tx = fx - x0, ty = fy - y0;
    const u = tx * tx * (3 - 2 * tx), v = ty * ty * (3 - 2 * ty);
    const at = (i: number, j: number) => g[((j % period) * period + (i % period))]!;
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    out[y * size + x] = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  return out;
}

let noiseTex: DataTexture | null = null;
/**
 * Textura de ruido RGBA tileable compartida: R = fbm grande, G = fbm medio, B = grano fino, A = celdas.
 * Una sola textura de 512² (1 MB) sustituye ruido procedural por píxel (más barato en GPU móvil).
 */
export function getNoiseTexture(): DataTexture {
  if (noiseTex) return noiseTex;
  const N = 512;
  const fbm = (periods: number[], seed: number) => {
    const acc = new Float32Array(N * N); let amp = 0.5, tot = 0;
    for (let k = 0; k < periods.length; k++) { const n = tileNoise(N, periods[k]!, seed + k * 101); for (let i = 0; i < acc.length; i++) acc[i] = acc[i]! + n[i]! * amp; tot += amp; amp *= 0.5; }
    for (let i = 0; i < acc.length; i++) acc[i] = acc[i]! / tot;
    return acc;
  };
  const r = fbm([4, 8, 16, 32], 1), gch = fbm([16, 32, 64], 7), b = fbm([128, 256], 13), a = tileNoise(N, 24, 29);
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = Math.round(r[i]! * 255); data[i * 4 + 1] = Math.round(gch[i]! * 255); data[i * 4 + 2] = Math.round(b[i]! * 255); data[i * 4 + 3] = Math.round(a[i]! * 255);
  }
  const t = new DataTexture(data, N, N, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter;
  t.anisotropy = 4; t.needsUpdate = true;
  ledger.texture('noise', t, N, N);
  noiseTex = t;
  return t;
}

/** Crea una textura a partir de un dibujo en canvas 2D (marcas, números, rótulos). */
export function canvasTexture(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, srgb = true): Texture {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d')!;
  draw(ctx);
  const t = new CanvasTexture(cv);
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter;
  ledger.texture(key, t, w, h);
  return t;
}
