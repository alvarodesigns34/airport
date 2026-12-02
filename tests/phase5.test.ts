import { describe, it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { botStep } from './bot';

describe('fase 5 en modo libre', () => {
  it('dos pistas segregadas, puestos XL y aviones de dos pisos operan sin bloqueos', () => {
    const sim = Sim.create('bahia', 99, 'sandbox');
    expect(sim.command({ t: 'sandbox', infiniteMoney: true, phase: 5 }).ok).toBe(true);
    for (const id of ['runway_lights', 'ils_cat1', 'runway_ext_1', 'runway_ext_2', 'runway_ext_3', 'runway_reinforce', 'second_runway'] as const) expect(sim.command({ t: 'build', cmd: { t: 'infra', id } }).ok, id).toBe(true);
    expect(sim.w.layout.runways.length).toBe(2);
    // Plataforma ampliada con puestos XL
    expect(sim.command({ t: 'build', cmd: { t: 'taxiway', pts: [[90, 120], [500, 120]] } }).ok).toBe(true);
    let xl = 0; for (let x = 140; x <= 460 && xl < 4; x += 20) if (sim.command({ t: 'build', cmd: { t: 'stand', x, z: 200, size: 4 } }).ok) xl++;
    expect(xl).toBeGreaterThanOrEqual(3);
    sim.w.contracts.push({ id: 900, airline: 'atlantica', fam: 'superjumbo', perDay: 3, feeMult: 1, days: -1, minStand: 4, accepted: true, offerExpires: 0, delivered: 0, dayFlights: 0, dayOnTime: 0, reason: 'r.growth' });
    const al = sim.w.airlines.find((a) => a.id === 'atlantica')!; al.active = true;
    const usedArr = new Set<number>(), usedDep = new Set<number>();
    let worst = 0; const seen = new Map<number, [string, number, number, number]>();
    for (let i = 0; i < 3 * 28800; i++) {
      if (i % 5 === 0) botStep(sim);
      sim.tick();
      for (const f of sim.w.flights) {
        if (f.fam === 'superjumbo' && (f.state === 'landing' || f.state === 'rollout')) usedArr.add(f.runway);
        if (f.fam === 'superjumbo' && (f.state === 'takeoff' || f.state === 'climb')) usedDep.add(f.runway);
        if (i % 200 === 0) { const p = seen.get(f.id); if (!p || p[0] !== f.state || Math.hypot(p[1] - f.x, p[2] - f.z) > 3) seen.set(f.id, [f.state, f.x, f.z, sim.w.t]); else if (['taxiIn', 'taxiOut', 'pushback', 'rollout', 'lineup'].includes(f.state)) worst = Math.max(worst, sim.w.t - p[3]); }
      }
    }
    const [r0, r1] = sim.w.layout.runways;
    expect([...usedArr]).toContain(r0!.id);   // llegadas por la pista principal
    expect([...usedDep]).toContain(r1!.id);   // salidas por la paralela
    expect(worst).toBeLessThan(120);
  });
});
