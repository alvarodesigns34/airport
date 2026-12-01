import type { Graph } from './graph';

export interface PathOptions {
  /** Devuelve true si el nodo no puede usarse (reservado por otro). */
  blocked?: (node: number) => boolean;
  /** Permitir rodar por pista (si no, las aristas de pista se excluyen salvo inicio/fin en pista). */
  allowRunway?: boolean;
  /** Penalización por metro en pista (desincentiva rodar por pista si hay alternativa). */
  runwayCost?: number;
}

/** Montículo binario mínimo para A*. */
class Heap {
  private ids: number[] = []; private keys: number[] = [];
  get size() { return this.ids.length; }
  push(id: number, key: number) {
    const ids = this.ids, keys = this.keys; let i = ids.length; ids.push(id); keys.push(key);
    while (i > 0) { const p = (i - 1) >> 1; if (keys[p]! <= key) break; ids[i] = ids[p]!; keys[i] = keys[p]!; i = p; }
    ids[i] = id; keys[i] = key;
  }
  pop(): number {
    const ids = this.ids, keys = this.keys; const top = ids[0]!; const lastId = ids.pop()!; const lastKey = keys.pop()!;
    if (ids.length > 0) {
      let i = 0; const n = ids.length;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && keys[c + 1]! < keys[c]!) c++; if (keys[c]! >= lastKey) break; ids[i] = ids[c]!; keys[i] = keys[c]!; i = c; }
      ids[i] = lastId; keys[i] = lastKey;
    }
    return top;
  }
}

/** A* con penalización por giros cerrados. Devuelve lista de nodos o null. */
export function findPath(g: Graph, from: number, to: number, opt: PathOptions = {}): number[] | null {
  if (from === to) return [from];
  const nodes = g.nodes; const N = nodes.length;
  const gScore = new Float64Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const goal = nodes[to]!;
  const h = (i: number) => Math.hypot(nodes[i]!.x - goal.x, nodes[i]!.z - goal.z);
  const heap = new Heap();
  gScore[from] = 0; heap.push(from, h(from));
  const rwyCost = opt.runwayCost ?? 1.5;
  while (heap.size) {
    const cur = heap.pop();
    if (cur === to) break;
    if (closed[cur]) continue; closed[cur] = 1;
    const cn = nodes[cur]!; const prev = came[cur]!;
    for (const e of cn.edges) {
      const nb = e.to;
      if (closed[nb]) continue;
      if (nb !== to && opt.blocked?.(nb)) continue;
      if (e.runway >= 0 && !opt.allowRunway) continue;
      let cost = e.len * (e.runway >= 0 ? rwyCost : 1);
      if (prev >= 0) {
        const pn = nodes[prev]!, nn = nodes[nb]!;
        const ax = cn.x - pn.x, az = cn.z - pn.z, bx = nn.x - cn.x, bz = nn.z - cn.z;
        const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
        if (la > 0 && lb > 0) {
          const cos = (ax * bx + az * bz) / (la * lb);
          if (cos < -0.5) cost += 400; // giro de más de 120º (cambio de sentido)
          else if (cos < 0.3) cost += 25;
        }
      }
      const tentative = gScore[cur]! + cost;
      if (tentative < gScore[nb]!) { gScore[nb] = tentative; came[nb] = cur; heap.push(nb, tentative + h(nb)); }
    }
  }
  if (!Number.isFinite(gScore[to]!)) return null;
  const path: number[] = [];
  for (let c = to; c !== -1; c = came[c]!) path.push(c);
  return path.reverse();
}
