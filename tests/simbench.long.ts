// Coste de la simulación con el aeropuerto más cargado disponible (partida de muestra «bahia», fase 3+).
// Presupuesto: ≤ 4 ms por paso en A16 asumiendo ×4 más lento que este contenedor ⇒ ≤ 1 ms aquí.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Sim } from '../src/sim/sim';
import { botStep } from './bot';

describe('rendimiento de la simulación', () => {
  it('paso medio y p99 dentro de presupuesto', () => {
    const sim = Sim.load(readFileSync('shots/saves/bahia.json', 'utf8'));
    for (let i = 0; i < 2000; i++) sim.tick();
    const times: number[] = []; let maxFlights = 0;
    for (let i = 0; i < 20000; i++) {
      if (i % 5 === 0) botStep(sim);
      const t0 = performance.now(); sim.tick(); times.push(performance.now() - t0);
      maxFlights = Math.max(maxFlights, sim.w.flights.length);
    }
    times.sort((a, b) => a - b);
    const mean = times.reduce((s, x) => s + x, 0) / times.length, p99 = times[Math.floor(times.length * 0.99)]!;
    process.stdout.write(`\nsim: media ${mean.toFixed(3)} ms · p99 ${p99.toFixed(3)} ms · máx ${times[times.length - 1]!.toFixed(2)} ms · vuelos ${maxFlights}\n`);
    expect(mean).toBeLessThan(1);
    expect(p99).toBeLessThan(4);
  });
});
