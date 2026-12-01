import type { StandSize } from './data/aircraft';
import type { BuildingKind, TerminalModule } from './data/buildings';

export interface RunwayL { id: number; ax: number; az: number; bx: number; bz: number; width: number; name: [string, string] }
export interface TaxiwayL { id: number; ax: number; az: number; bx: number; bz: number }
export interface StandL { id: number; name: string; x: number; z: number; heading: number; size: StandSize; contact: boolean; lx: number; lz: number }
export interface BuildingL { id: number; kind: BuildingKind; x: number; z: number; rot: number; w: number; d: number; modules?: Partial<Record<TerminalModule, number>> }

export interface Layout {
  runways: RunwayL[];
  taxiways: TaxiwayL[];
  stands: StandL[];
  buildings: BuildingL[];
  nextId: number;
}

export const GRID = 5;
export const snap = (v: number): number => Math.round(v / GRID) * GRID;

export function runwayLength(r: RunwayL): number { return Math.hypot(r.bx - r.ax, r.bz - r.az); }

/** Proyección de un punto sobre un segmento: devuelve t (0..1 recortado) y distancia. */
export function projectOnSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): { t: number; d: number; x: number; z: number } {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + dx * t, z = az + dz * t;
  return { t, d: Math.hypot(px - x, pz - z), x, z };
}

/** Rectángulo orientado (centro, semiejes, rotación) para colisiones de huella. */
export interface OBB { x: number; z: number; hw: number; hd: number; rot: number }

export function obbOverlap(a: OBB, b: OBB): boolean {
  const axes = [a.rot, a.rot + Math.PI / 2, b.rot, b.rot + Math.PI / 2];
  const corners = (o: OBB) => {
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    const pts: Array<[number, number]> = [];
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const lx = u * o.hw, lz = v * o.hd;
      pts.push([o.x + lx * c + lz * s, o.z - lx * s + lz * c]);
    }
    return pts;
  };
  const ca = corners(a), cb = corners(b);
  for (const ang of axes) {
    const ax = Math.sin(ang), az = Math.cos(ang);
    let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
    for (const [x, z] of ca) { const p = x * ax + z * az; amin = Math.min(amin, p); amax = Math.max(amax, p); }
    for (const [x, z] of cb) { const p = x * ax + z * az; bmin = Math.min(bmin, p); bmax = Math.max(bmax, p); }
    if (amax <= bmin || bmax <= amin) return false;
  }
  return true;
}

/** Huella de un segmento con anchura como OBB. */
export function segmentOBB(ax: number, az: number, bx: number, bz: number, width: number, pad = 0): OBB {
  const len = Math.hypot(bx - ax, bz - az);
  return { x: (ax + bx) / 2, z: (az + bz) / 2, hw: width / 2 + pad, hd: len / 2 + pad, rot: Math.atan2(bx - ax, bz - az) };
}
