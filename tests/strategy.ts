import type { Sim } from '../src/sim/sim';
import { INFRA, MODULES, type InfraId, type TerminalModule } from '../src/sim/data/buildings';
import { botStep, botBuildBasics } from './bot';
import { SCENARIOS } from '../src/sim/data/scenarios';
import { AIRCRAFT } from '../src/sim/data/aircraft';

/**
 * Jugador automático estratégico: amplía plataforma y terminal, acepta contratos, compra
 * infraestructura por fases, contrata plantilla y delega. Se usa para partidas largas
 * (equilibrio económico, bloqueos de tráfico, progresión de fases).
 */
export class StrategyBot {
  private apronLen = 90;
  log: string[] = [];
  constructor(private sim: Sim) {}

  start(): void { botBuildBasics(this.sim); }

  private money(): number { return this.sim.w.money; }

  hourly(): void {
    const s = this.sim; const w = s.w;
    // Contratos: aceptar si hay capacidad de puestos razonable
    const accepted = w.contracts.filter((c) => c.accepted).reduce((a, c) => a + c.perDay, 0);
    for (const c of w.contracts.filter((k) => !k.accepted)) {
      // Con slots escasos (fase 3+), no se gastan en aviones de menos de 60 plazas.
      if (w.phase >= 3 && AIRCRAFT[c.fam].seats < 60) continue;
      const capLeft = (w.flags.capacity ?? 20) - (accepted * 2);
      if (accepted + c.perDay <= w.layout.stands.length * 3.2 && c.perDay * 2 <= capLeft) { s.command({ t: 'acceptContract', id: c.id }); }
    }
    // Rescindir contratos de avioneta cuando faltan slots (los ocupan aviones de 4 plazas)
    if (w.phase >= 3 && (w.flags.capUsed ?? 0) >= (w.flags.capacity ?? 99) * 0.75) { const ga = w.contracts.find((c) => c.accepted && c.fam === 'piston' && c.airline !== 'aeroclub'); if (ga) s.command({ t: 'cancelContract', id: ga.id }); }
    // Fase
    if (s.ui().phaseReady) { const r = s.command({ t: 'advancePhase' }); if (r.ok) this.log.push(`día ${w.stats.day}: fase ${w.phase}`); }
    // Especialización
    if (w.phase >= 3 && !w.spec.primary) s.command({ t: 'spec', spec: 'hub', slot: 'primary' });
    // Infraestructura por fases
    const wish: InfraId[] = ['runway_lights', 'ils_cat1', 'runway_ext_1', 'apron_lights', 'runway_ext_2', 'runway_ext_3', 'jet_bridges', 'second_runway', 'runway_reinforce', 'ils_cat3'];
    for (const id of wish) if (!w.infra[id] && INFRA[id].phase <= w.phase && this.money() > INFRA[id].cost * (id.startsWith("runway") || id === "second_runway" ? SCENARIOS[w.scenario].landCost : 1) * 1.3) { const r = s.command({ t: 'build', cmd: { t: 'infra', id } }); if (r.ok) this.log.push(`día ${w.stats.day}: ${id}`); break; }
    // Edificios útiles
    const want: Array<[Parameters<Sim['command']>[0] & { t: 'build' }, number]> = [];
    const has = (k: string) => w.layout.buildings.some((b) => b.kind === k);
    if (!has('fuel_depot')) want.push([{ t: 'build', cmd: { t: 'building', kind: 'fuel_depot', x: 160, z: 200, rot: 0 } }, 1]);
    if (w.phase >= 2 && !has('ground_depot')) want.push([{ t: 'build', cmd: { t: 'building', kind: 'ground_depot', x: -170, z: 210, rot: 0 } }, 2]);
    if (w.phase >= 2 && !has('fire_station')) want.push([{ t: 'build', cmd: { t: 'building', kind: 'fire_station', x: 230, z: 210, rot: 0 } }, 2]);
    if (w.phase >= 3 && !has('tower')) want.push([{ t: 'build', cmd: { t: 'building', kind: 'tower', x: -250, z: 200, rot: 0 } }, 3]);
    // Como un jugador: si el sitio preferido no vale, prueba alrededor.
    for (const [c] of want) {
      if (c.cmd.t !== 'building') continue;
      const b = c.cmd;
      for (const [dx, dz] of [[0, 0], [60, 0], [-60, 0], [120, 0], [-120, 0], [0, 70], [60, 70], [-60, 70], [180, 0], [-180, 0], [0, 140]] as const) {
        if (s.command({ t: 'build', cmd: { ...b, x: b.x + dx, z: b.z + dz } }).ok) { this.log.push(`día ${w.stats.day}: ${b.kind}`); break; }
      }
    }
    // Salidas rápidas: conectores pista ↔ calle de plataforma (lo que haría un jugador al ver la pista saturada)
    if (w.phase >= 2) this.addExits();
    // Puestos: si la ocupación es alta, ampliar plataforma y añadir puesto
    const busy = s.ui().stands.filter((x) => x.busy).length;
    const roomForContracts = w.layout.stands.length * 3.2 < (w.flags.capacity ?? 0) / 2 + 4;
    if ((busy >= w.layout.stands.length - 1 || (roomForContracts && this.money() > 800000)) && this.money() > 60000) this.addStand();
    // Terminal
    const T = s.ui().terminal;
    const add = (m: TerminalModule) => { if (this.money() > MODULES[m].cost * 2) s.command({ t: 'build', cmd: { t: 'module', module: m, delta: 1 } }); };
    if (T.checkinQ > 25) add('checkin');
    if (T.lounge > T.seats * 0.85) add('seats');
    if (w.phase >= 2 && T.securityQ > 25) add('security');
    if (T.modules.cafe < Math.ceil(T.lounge / 60)) add('cafe');
    if (T.modules.wc < Math.ceil(T.lounge / 80)) add('wc');
    if (w.phase >= 2 && T.modules.shop < Math.ceil(T.lounge / 90)) add('shop');
    if (w.phase >= 2 && T.modules.baggage < 1 + Math.floor(w.stats.paxYesterday / 3000)) add('baggage');
    if (w.phase >= 4 && T.modules.customs < 2 + Math.floor(w.stats.paxYesterday / 2500)) add('customs');
    if (w.phase >= 4 && T.modules.dutyfree < 2) add('dutyfree');
    // Plantilla: a partir de fase 3 se delega
    if (w.phase >= 2 && !w.staff.some((p) => p.role === 'ramp') && this.money() > 20000) s.command({ t: 'hire', role: 'ramp', skill: 3 });
    if (w.phase >= 3) for (const role of ['tower', 'ground'] as const) if (!w.staff.some((p) => p.role === role) && this.money() > 30000) s.command({ t: 'hire', role, skill: 4 });
    if (this.money() < -50000 && w.loans.length < 2) s.command({ t: 'loan', size: 1 });
  }

  private exits = new Set<number>();
  private addExits(): void {
    const s = this.sim; const r = s.w.layout.runways[0]!; const half = Math.abs(r.bx - r.ax) / 2;
    for (const x of [-700, 700, -350, 350, -1050, 1050]) {
      if (this.exits.has(x) || Math.abs(x) > half - 150 || Math.abs(x) > this.apronLen || this.money() < 150000) continue;
      const c = { t: 'taxiway' as const, pts: [[x, 0], [x, 120]] as Array<[number, number]> };
      if (s.validate(c).ok && s.command({ t: 'build', cmd: c }).ok) { this.exits.add(x); this.log.push(`día ${s.w.stats.day}: salida ${x}`); }
      return;
    }
  }

  /** Amplía la calle de plataforma y coloca un puesto en el primer hueco válido. */
  private addStand(): void {
    const s = this.sim; const w = s.w;
    const size = w.phase >= 4 ? 4 : w.phase >= 3 ? 3 : 2;
    for (let tries = 0; tries < 2; tries++) {
      for (const side of [1, -1]) for (let x = 40; x <= this.apronLen; x += 20) for (const dz of [60, -55]) {
        const v = s.validate({ t: 'stand', x: side * x, z: 120 + dz, size });
        if (v.ok) { s.command({ t: 'build', cmd: { t: 'stand', x: side * x, z: 120 + dz, size } }); return; }
      }
      // Sin hueco: alargar la calle de plataforma por ambos lados
      const next = this.apronLen + 120;
      if (next > 1100) return;
      for (const side of [1, -1]) s.command({ t: 'build', cmd: { t: 'taxiway', pts: [[side * this.apronLen, 120], [side * next, 120]] } });
      this.apronLen = next;
    }
  }

  tick(i: number): void {
    const w = this.sim.w;
    const delegated = w.staff.some((p) => p.role === 'tower') && w.staff.some((p) => p.role === 'ground');
    if (!delegated && i % 5 === 0) botStep(this.sim);
    if (i % 1200 === 0) this.hourly();
  }
}
