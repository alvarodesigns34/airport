import type { Rng } from '../core/rng';
import type { Graph } from './ground/graph';
import type { Notice, World } from './types';

/** Evento puntual de simulación para audio, partículas y números flotantes. */
export interface SimEvent { k: string; id?: number; x?: number; z?: number; v?: number; s?: string }

/** Reservas de nodos del grafo de tierra: nodo → id de vuelo (o vehículo negativo). */
export class Reservations {
  owner = new Map<number, number>();
  isFree(node: number, who: number): boolean { const o = this.owner.get(node); return o === undefined || o === who; }
  /** Reserva todos o ninguno. Los nodos de pista se ignoran (los gobierna el bloqueo de pista). */
  reserveAll(nodes: number[], who: number, isRunway: (n: number) => boolean): boolean {
    for (const n of nodes) if (!isRunway(n) && !this.isFree(n, who)) return false;
    for (const n of nodes) if (!isRunway(n)) this.owner.set(n, who);
    return true;
  }
  release(node: number, who: number): void { if (this.owner.get(node) === who) this.owner.delete(node); }
  releaseAll(who: number): void { for (const [n, o] of this.owner) if (o === who) this.owner.delete(n); }
  clear(): void { this.owner.clear(); }
}

export interface Ctx {
  w: World;
  rng: Rng;
  g: Graph;
  res: Reservations;
  events: SimEvent[];
  notice: (key: string, args?: Notice['args'], level?: Notice['level'], focus?: [number, number]) => void;
  earn: (cat: string, amount: number, x?: number, z?: number) => void;
  /** Gasta dinero. Con `purchase` (compras del jugador) falla si no hay caja; los gastos recurrentes pueden dejarla en negativo. */
  spend: (cat: string, amount: number, purchase?: boolean) => boolean;
  rebuildGraph: () => void;
}
