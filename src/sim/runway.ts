import { angDiff } from '../core/math';
import { AIRCRAFT, type AircraftFamily } from './data/aircraft';
import type { Graph } from './ground/graph';
import type { RunwayL } from './layout';
import type { World } from './types';

export interface RunwayGeo { r: RunwayL; tx: number; tz: number; ex: number; ez: number; ux: number; uz: number; nx: number; nz: number; len: number; hdg: number }

/** Geometría de una pista en un sentido de uso (dir 0: A→B). */
export function runwayGeo(r: RunwayL, dir: 0 | 1): RunwayGeo {
  const [tx, tz, ex, ez] = dir === 0 ? [r.ax, r.az, r.bx, r.bz] : [r.bx, r.bz, r.ax, r.az];
  const len = Math.hypot(ex - tx, ez - tz);
  const ux = (ex - tx) / len, uz = (ez - tz) / len;
  return { r, tx, tz, ex, ez, ux, uz, nx: uz, nz: -ux, len, hdg: Math.atan2(ux, uz) };
}

/** Distancia a lo largo de la pista (desde el umbral en el sentido dir) de un punto. */
export function alongRunway(geo: RunwayGeo, x: number, z: number): number { return (x - geo.tx) * geo.ux + (z - geo.tz) * geo.uz; }

/** Sentido de uso según el viento (aterrizar y despegar con viento en cara). */
export function preferredDir(r: RunwayL, windFrom: number): 0 | 1 {
  const h0 = runwayGeo(r, 0).hdg;
  return Math.abs(angDiff(h0, windFrom)) <= Math.PI / 2 ? 0 : 1;
}

/** Componentes de viento (kt) para un rumbo: en cara (+) y cruzado (valor absoluto). */
export function windComponents(hdg: number, windFrom: number, kt: number): { head: number; cross: number } {
  const d = angDiff(hdg, windFrom);
  return { head: Math.cos(d) * kt, cross: Math.abs(Math.sin(d) * kt) };
}

/** Longitud de pista requerida con corrección por temperatura (calor → menos rendimiento). */
export function requiredRunway(fam: AircraftFamily, temp: number, perkHeat = false): number {
  const base = AIRCRAFT[fam].minRunway;
  const hot = Math.max(0, temp - 15);
  return base * (1 + hot * (perkHeat ? 0.006 : 0.011));
}

/** Pares (nodo de pista, punto de espera) de una pista. */
export function runwayExits(g: Graph, runwayId: number): Array<{ rwy: number; hold: number }> {
  const out: Array<{ rwy: number; hold: number }> = [];
  for (const rn of g.runwayNodes.get(runwayId) ?? []) {
    for (const e of g.nodes[rn]!.edges) {
      if (e.runway >= 0) continue;
      const n = g.nodes[e.to]!;
      if (n.hold) out.push({ rwy: rn, hold: n.id });
    }
  }
  return out;
}

export function activeDir(w: World, r: RunwayL): 0 | 1 {
  const key = `dir${r.id}`;
  const cur = (w.flags[key] ?? preferredDir(r, w.weather.windFrom)) as 0 | 1;
  const geo = runwayGeo(r, cur);
  const { head } = windComponents(geo.hdg, w.weather.windFrom, w.weather.windKt);
  if (head < -4) { const nd = (1 - cur) as 0 | 1; w.flags[key] = nd; return nd; }
  w.flags[key] = cur;
  return cur;
}

/** Operación segregada: con dos pistas, llegadas por la principal y salidas por la paralela. */
export function arrivalRunway(w: World): RunwayL { return w.layout.runways[0]!; }
export function departureRunway(w: World): RunwayL { return w.layout.runways[1] ?? w.layout.runways[0]!; }
