import { describe, it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { buildGraph } from '../src/sim/ground/graph';
import { initialLayout } from '../src/sim/world';
import { findPath } from '../src/sim/ground/astar';
import { hashString } from '../src/core/rng';
import { botStep, botBuildBasics } from './bot';

describe('grafo de tierra', () => {
  it('crea nodos de pista, puestos y puntos de espera', () => {
    const g = buildGraph(initialLayout());
    expect(g.standNode.size).toBe(2);
    expect(g.nodes.some((n) => n.hold)).toBe(true);
    expect(g.runwayNodes.values().next().value!.length).toBeGreaterThanOrEqual(3);
  });
  it('A* conecta punto de espera y puesto sin pasar por pista', () => {
    const g = buildGraph(initialLayout());
    const hold = g.nodes.find((n) => n.hold)!;
    const stand = g.standNode.values().next().value!;
    const p = findPath(g, hold.id, stand)!;
    expect(p).not.toBeNull();
    expect(p.every((n) => g.nodes[n]!.kind !== 'rwy')).toBe(true);
  });
});

function run(seed: number, minutes: number, bot = true): Sim {
  const sim = Sim.create('valle', seed);
  if (bot) botBuildBasics(sim);
  for (let i = 0; i < minutes * 20; i++) { if (bot && i % 5 === 0) botStep(sim); sim.tick(); }
  return sim;
}

describe('simulación', () => {
  it('es determinista con la misma semilla y comandos', () => {
    const a = run(123, 300), b = run(123, 300);
    expect(hashString(a.serialize())).toBe(hashString(b.serialize()));
  });
  it('un día completo con jugador automático: aterrizan, hacen escala y despegan', () => {
    const sim = run(7, 1440);
    const h = sim.w.stats.history;
    expect(h.length).toBeGreaterThanOrEqual(1);
    const total = h.reduce((s, d) => s + d.movements, 0) + sim.w.stats.movementsDay;
    expect(total).toBeGreaterThanOrEqual(8);
    // Ningún vuelo atascado en rodaje más de 60 min.
    for (const f of sim.w.flights) {
      if (['taxiIn', 'taxiOut', 'pushback', 'rollout', 'lineup'].includes(f.state)) expect(sim.w.t - f.st).toBeLessThan(60);
    }
  });
  it('sin jugador, los vuelos acaban en motor y al aire y desvío', () => {
    const sim = run(9, 200, false);
    const ga = sim.w.stats.goAroundsDay + sim.w.stats.history.reduce((s, d) => s + d.goArounds, 0);
    expect(ga).toBeGreaterThan(0);
  });
  it('guardar y cargar conserva el estado', () => {
    const a = run(5, 400);
    const json = a.serialize();
    const b = Sim.load(json);
    for (let i = 0; i < 600; i++) { a.tick(); b.tick(); }
    expect(hashString(a.serialize())).toBe(hashString(b.serialize()));
  });
  it('las ventajas de campaña se aplican solo en campaña', () => {
    expect(Sim.create('isla', 1, 'campaign', ['seasonal_staffing']).w.achievements).toContain('perk_seasonal');
    expect(Sim.create('isla', 1, 'sandbox', ['seasonal_staffing']).w.achievements).not.toContain('perk_seasonal');
  });
  it('un guardado dañado o de una versión futura lanza error (el worker lo convierte en loadFailed)', () => {
    expect(() => Sim.load('{no es json')).toThrow();
    const future = JSON.parse(Sim.create('valle', 1).serialize()) as { version: number }; future.version = 999;
    expect(() => Sim.load(JSON.stringify(future))).toThrow();
  });
});
