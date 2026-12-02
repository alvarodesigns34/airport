import { it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Sim } from '../src/sim/sim';
import { StrategyBot } from './strategy';
import { SCENARIO_ORDER } from '../src/sim/data/scenarios';

/** Genera partidas "escaparate" deterministas (aeropuertos desarrollados) para las capturas de referencia. */
it('showcase saves', () => {
  mkdirSync('shots/saves', { recursive: true });
  for (const sc of SCENARIO_ORDER) {
    const sim = Sim.create(sc, 20261201); const bot = new StrategyBot(sim); bot.start();
    const days = Number(process.env.SHOWCASE_DAYS ?? 18);
    for (let i = 0; i < days * 28800; i++) { bot.tick(i); sim.tick(); }
    writeFileSync(`shots/saves/${sc}.json`, sim.serialize());
    console.info(sc, 'fase', sim.w.phase, 'puestos', sim.w.layout.stands.length, 'edificios', sim.w.layout.buildings.length);
  }
});
