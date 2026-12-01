import type { Layout } from '../layout';

export type NodeKind = 'twy' | 'rwy' | 'stand';
export interface GEdge { to: number; len: number; runway: number } // runway = id de pista o -1
export interface GNode {
  id: number; x: number; z: number; kind: NodeKind;
  standId: number; runwayId: number; rwyT: number; // posición 0..1 a lo largo de la pista
  hold: boolean;   // punto de espera / salida de pista (fuera de pista, se puede esperar)
  edges: GEdge[];
}
export interface Graph { nodes: GNode[]; standNode: Map<number, number>; runwayNodes: Map<number, number[]> }

interface Seg { ax: number; az: number; bx: number; bz: number; runway: number; stand: number }

const KEY = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
const HOLD_DIST = 60;

function segIntersect(a: Seg, b: Seg): [number, number] | null {
  const d1x = a.bx - a.ax, d1z = a.bz - a.az, d2x = b.bx - b.ax, d2z = b.bz - b.az;
  const den = d1x * d2z - d1z * d2x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((b.ax - a.ax) * d2z - (b.az - a.az) * d2x) / den;
  const u = ((b.ax - a.ax) * d1z - (b.az - a.az) * d1x) / den;
  if (t <= 1e-6 || t >= 1 - 1e-6 || u <= 1e-6 || u >= 1 - 1e-6) return null;
  return [a.ax + d1x * t, a.az + d1z * t];
}

/** Construye el grafo de movimiento en tierra a partir del layout. Determinista. */
export function buildGraph(layout: Layout): Graph {
  const segs: Seg[] = [];
  for (const r of layout.runways) segs.push({ ax: r.ax, az: r.az, bx: r.bx, bz: r.bz, runway: r.id, stand: -1 });
  for (const t of layout.taxiways) segs.push({ ax: t.ax, az: t.az, bx: t.bx, bz: t.bz, runway: -1, stand: -1 });
  for (const s of layout.stands) segs.push({ ax: s.x, az: s.z, bx: s.lx, bz: s.lz, runway: -1, stand: s.id });

  const pts: Array<[number, number]> = [];
  for (const s of segs) { pts.push([s.ax, s.az], [s.bx, s.bz]); }
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const p = segIntersect(segs[i]!, segs[j]!); if (p) pts.push(p);
  }

  const nodes: GNode[] = [];
  const byKey = new Map<string, number>();
  const nodeAt = (x: number, z: number): number => {
    const k = KEY(x, z);
    let id = byKey.get(k);
    if (id === undefined) {
      id = nodes.length;
      nodes.push({ id, x: Math.round(x * 2) / 2, z: Math.round(z * 2) / 2, kind: 'twy', standId: -1, runwayId: -1, rwyT: 0, hold: false, edges: [] });
      byKey.set(k, id);
    }
    return id;
  };
  const link = (a: number, b: number, runway: number) => {
    if (a === b) return;
    const na = nodes[a]!, nb = nodes[b]!;
    if (na.edges.some((e) => e.to === b)) return;
    const len = Math.hypot(nb.x - na.x, nb.z - na.z);
    na.edges.push({ to: b, len, runway });
    nb.edges.push({ to: a, len, runway });
  };

  for (const s of segs) {
    const dx = s.bx - s.ax, dz = s.bz - s.az; const l2 = dx * dx + dz * dz; if (l2 < 1) continue;
    const on: Array<{ t: number; id: number }> = [];
    for (const [px, pz] of pts) {
      const t = ((px - s.ax) * dx + (pz - s.az) * dz) / l2;
      if (t < -1e-6 || t > 1 + 1e-6) continue;
      const cx = s.ax + dx * t, cz = s.az + dz * t;
      if (Math.hypot(px - cx, pz - cz) > 0.75) continue;
      on.push({ t, id: nodeAt(px, pz) });
    }
    on.sort((a, b) => a.t - b.t);
    const uniq = on.filter((o, i) => i === 0 || o.id !== on[i - 1]!.id);
    for (let i = 0; i < uniq.length; i++) {
      const n = nodes[uniq[i]!.id]!;
      if (s.runway >= 0) { n.kind = 'rwy'; n.runwayId = s.runway; n.rwyT = uniq[i]!.t; }
      if (s.stand >= 0 && i === 0 && uniq[i]!.t < 0.01) { n.kind = 'stand'; n.standId = s.stand; }
    }
    for (let i = 0; i + 1 < uniq.length; i++) link(uniq[i]!.id, uniq[i + 1]!.id, s.runway);
  }

  // Puntos de espera: en cada calle de rodaje que toca una pista, a HOLD_DIST del eje.
  const initialCount = nodes.length;
  for (let i = 0; i < initialCount; i++) {
    const r = nodes[i]!; if (r.kind !== 'rwy') continue;
    for (const e of [...r.edges]) {
      if (e.runway >= 0) continue;
      const n = nodes[e.to]!; if (n.kind === 'rwy') continue;
      if (e.len > HOLD_DIST + 10) {
        const t = HOLD_DIST / e.len;
        const hid = nodeAt(r.x + (n.x - r.x) * t, r.z + (n.z - r.z) * t);
        const h = nodes[hid]!;
        r.edges = r.edges.filter((x) => x.to !== n.id); n.edges = n.edges.filter((x) => x.to !== r.id);
        link(r.id, hid, -1); link(hid, n.id, -1);
        h.hold = true;
      } else if (n.kind === 'twy') n.hold = true;
    }
  }

  const standNode = new Map<number, number>();
  const runwayNodes = new Map<number, number[]>();
  for (const n of nodes) {
    if (n.kind === 'stand') standNode.set(n.standId, n.id);
    if (n.kind === 'rwy') { const arr = runwayNodes.get(n.runwayId) ?? []; arr.push(n.id); runwayNodes.set(n.runwayId, arr); }
  }
  for (const arr of runwayNodes.values()) arr.sort((a, b) => nodes[a]!.rwyT - nodes[b]!.rwyT);
  return { nodes, standNode, runwayNodes };
}
