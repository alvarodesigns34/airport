import type { Sim } from '../src/sim/sim';
import { pickStand } from '../src/sim/systems/atc';
import { distToThreshold } from '../src/sim/systems/flights';

/** Jugador automático: toma las decisiones de torre y rampa como haría un jugador atento. */
export function botStep(sim: Sim): void {
  const w = sim.w;
  const runwayBusy = w.flights.some((o) => ['landing', 'rollout', 'lineup', 'takeoff'].includes(o.state));
  const approaches = w.flights.filter((o) => o.state === 'approach').sort((a, b) => distToThreshold(a) - distToThreshold(b));
  for (const f of approaches) {
    if (f.cleared.land) continue;
    const ahead = approaches.filter((o) => o !== f && o.cleared.land && distToThreshold(o) < distToThreshold(f));
    if (ahead.length === 0 && distToThreshold(f) < 3200) sim.command({ t: 'clearLanding', id: f.id });
  }
  for (const f of w.flights) {
    if (f.stand < 0 && ['approach', 'landing', 'rollout', 'vacated'].includes(f.state) && f.cleared.land) {
      const s = pickStand(sim.ctx, f, 5); if (s >= 0) sim.command({ t: 'assignStand', id: f.id, stand: s });
    }
    if (f.state === 'ready') sim.command({ t: 'clearTaxi', id: f.id });
    if (f.state === 'holding' && !runwayBusy) {
      const landing = approaches.some((o) => o.cleared.land && distToThreshold(o) < 3400);
      if (!landing) sim.command({ t: 'clearTakeoff', id: f.id });
    }
  }
}

/** Construcciones que haría un jugador en la primera sesión (conectores en cabeceras). */
export function botBuildBasics(sim: Sim): string[] {
  const out: string[] = [];
  for (const pts of [[[-600, 0], [-600, 120], [-90, 120]], [[600, 0], [600, 120], [90, 120]]] as Array<Array<[number, number]>>) {
    const r = sim.command({ t: 'build', cmd: { t: 'taxiway', pts } }); out.push(`${r.ok}:${r.reason ?? ''}`);
  }
  for (const x of [-80, 80]) { const r = sim.command({ t: 'build', cmd: { t: 'stand', x, z: 160, size: 2 } }); out.push(`stand ${r.ok}:${r.reason ?? ''}`); }
  const d = sim.command({ t: 'build', cmd: { t: 'building', kind: 'fuel_depot', x: 160, z: 200, rot: 0 } }); out.push(`depot ${d.ok}:${d.reason ?? ''}`);
  return out;
}
