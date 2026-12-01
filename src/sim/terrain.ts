/**
 * Terreno determinista compartido por simulación (edificabilidad) y render (malla).
 * Cada escenario define su relieve con funciones analíticas + ruido de valor.
 */
export type TerrainKind = 'valley' | 'island' | 'desert' | 'fjord' | 'bay';

function hash2(x: number, z: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, z: number, seed: number): number {
  const xi = Math.floor(x), zi = Math.floor(z); const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed), c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, z: number, seed: number, oct = 4): number {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, z * f, seed + i * 17); f *= 2.03; a *= 0.5; }
  return s;
}

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Zona plana del aeródromo (rectángulo redondeado) donde el relieve se aplana a 0. */
const FLAT = { x0: -2300, x1: 2300, z0: -700, z1: 900 };
function flatMask(x: number, z: number, margin: number): number {
  const dx = Math.max(FLAT.x0 - x, 0, x - FLAT.x1), dz = Math.max(FLAT.z0 - z, 0, z - FLAT.z1);
  return smooth(0, margin, Math.hypot(dx, dz));
}

export const SEA_LEVEL = -2;

/** Altura del terreno (m). Valores < SEA_LEVEL son agua en escenarios con mar. */
export function heightAt(kind: TerrainKind, x: number, z: number): number {
  const n = fbm(x / 900, z / 900, 11);
  switch (kind) {
    case 'valley': {
      // Valle orientado según X; laderas a ambos lados en Z.
      const side = Math.abs(z - 100);
      const slope = smooth(900, 3200, side) * 520 + smooth(2400, 5200, side) * 380;
      const ridges = fbm(x / 1400, z / 1400, 3) * 260 * smooth(1100, 3000, side);
      return (slope + ridges + n * 30) * flatMask(x, z, 700);
    }
    case 'island': {
      // Isla alargada; mar a ambos lados y en la cabecera este.
      const r = Math.hypot((x + 400) / 3400, (z - 150) / 1500);
      const coast = 1 - smooth(0.78, 1.0, r + (n - 0.5) * 0.18);
      const hill = smooth(0.2, 0.0, Math.hypot((x + 2200) / 900, (z - 900) / 700)) * 180;
      const land = coast * (8 + n * 14) + hill * flatMask(x, z, 300);
      return land - (1 - coast) * 30 + (coast > 0.02 ? 0 : -10);
    }
    case 'desert': {
      const dunes = (Math.sin(x / 140 + fbm(x / 600, z / 600, 5) * 6) * 0.5 + 0.5) * 9 + fbm(x / 400, z / 400, 9) * 14;
      const mesa = smooth(3600, 5200, Math.abs(z)) * 160;
      return (dunes + mesa) * flatMask(x, z, 500);
    }
    case 'fjord': {
      // Fiordo al sur (agua), montañas al norte.
      const water = z < -1100 + (n - 0.5) * 500 ? 1 : 0;
      const mountains = smooth(1200, 3800, z) * 680 + fbm(x / 1100, z / 1100, 21) * 320 * smooth(1000, 2500, z);
      const shore = smooth(-1500, -900, z);
      const h = mountains * flatMask(x, z, 600) + (1 - shore) * -24 + n * 10 * shore;
      return water ? Math.min(h, -12) : h;
    }
    case 'bay': {
      // Mar al sur, ciudad (llana) al norte.
      const coastZ = -1000 + Math.sin(x / 1300) * 260 + (n - 0.5) * 200;
      const sea = smooth(coastZ + 60, coastZ - 200, z);
      return (1 - sea) * (3 + n * 6 * flatMask(x, z, 300)) - sea * 22;
    }
  }
}

export function isWater(kind: TerrainKind, x: number, z: number): boolean {
  return (kind === 'island' || kind === 'fjord' || kind === 'bay') && heightAt(kind, x, z) < SEA_LEVEL;
}
