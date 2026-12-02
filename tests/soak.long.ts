import { it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { StrategyBot } from './strategy';
import type { ScenarioId } from '../src/sim/data/scenarios';

/**
 * Partida larga acelerada: por defecto 30 días de juego (= 24 h de juego real a x1).
 * Detecta desequilibrios económicos, bloqueos de tráfico (aviones parados demasiado tiempo),
 * crecimiento de memoria de la simulación y progresión de fases.
 */
const DAYS = Number(process.env.SOAK_DAYS ?? 30);
const SCEN = (process.env.SOAK_SCENARIO ?? 'valle') as ScenarioId;

it(`soak ${SCEN} ${DAYS} días`, () => {
  const sim = Sim.create(SCEN, 777);
  const bot = new StrategyBot(sim); bot.start();
  const ticksPerDay = 1440 / 0.05;
  const stuck = new Map<number, { state: string; since: number; x: number; z: number }>();
  let worstStuck = 0; const stuckReports: string[] = [];
  let maxFlights = 0; let simMs = 0;
  for (let i = 0; i < DAYS * ticksPerDay; i++) {
    bot.tick(i);
    const t0 = performance.now(); sim.tick(); simMs += performance.now() - t0;
    if (i % 200 === 0) {
      for (const f of sim.w.flights) {
        if (!['rollout', 'taxiIn', 'pushback', 'taxiOut', 'lineup', 'vacated', 'holding'].includes(f.state)) { stuck.delete(f.id); continue; }
        const prev = stuck.get(f.id);
        if (!prev || prev.state !== f.state || Math.hypot(prev.x - f.x, prev.z - f.z) > 3) stuck.set(f.id, { state: f.state, since: sim.w.t, x: f.x, z: f.z });
        else { const dur = sim.w.t - prev.since; worstStuck = Math.max(worstStuck, dur); if (dur > 180 && stuckReports.length < 10) stuckReports.push(`${f.cs} ${f.state} ${f.wait} ${dur.toFixed(0)} min`); }
      }
      maxFlights = Math.max(maxFlights, sim.w.flights.length);
    }
  }
  const h = sim.w.stats.history;
  const rows = h.map((d) => `d${d.day} pax ${d.pax} mov ${d.movements} otp ${(d.onTime * 100).toFixed(0)}% inc ${d.income} exp ${d.expense} rep ${d.rep} ga ${d.goArounds}`);
  console.info(rows.join('\n'));
  console.info(bot.log.join('\n'));
  process.stdout.write(`\n${rows.slice(-6).join("\n")}\nfinal: fase ${sim.w.phase} dinero ${Math.round(sim.w.money)} rep ${sim.w.reputation.toFixed(1)} puestos ${sim.w.layout.stands.length} vuelos máx en memoria ${maxFlights} sim ${(simMs / (DAYS * ticksPerDay) * 1000).toFixed(1)} µs/tick peor parada ${worstStuck.toFixed(0)} min\n`);
  process.stdout.write(`${stuckReports.join("\n")}\n`);
  // Ningún tramo largo sin tráfico una vez arrancado (detecta horarios imposibles o aerolíneas perdidas para siempre).
  const deadDays = h.filter((d) => d.day > 70 && d.movements === 0).length;
  process.stdout.write(`días sin vuelos: ${deadDays} · pax máx ${Math.max(0, ...h.map((d) => d.pax))}\n`);
  expect(deadDays).toBeLessThanOrEqual(3);
  expect(worstStuck).toBeLessThan(240);           // nada bloqueado 4 h de juego
  expect(maxFlights).toBeLessThan(600);            // sin fugas de entidades
  expect(sim.w.phase).toBeGreaterThanOrEqual(2);   // progresa
  expect(sim.w.money).toBeGreaterThan(-500000);    // economía viable
});
