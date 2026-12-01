import type { Ctx } from '../ctx';
import { runwayExits, runwayGeo, alongRunway } from '../runway';
import type { Objective, World } from '../types';

interface ObjDef { id: string; kind: Objective['kind']; target: (w: World) => number; value: (w: World) => number; reward: number; phase?: number }

const pax = (w: World) => Math.max(w.stats.paxDay, w.stats.paxYesterday);
const accepted = (w: World) => w.contracts.filter((c) => c.accepted).length;

export const TUTORIAL: ObjDef[] = [
  { id: 't.land', kind: 'tutorial', target: () => 1, value: (w) => w.flags.tLand ?? 0, reward: 5000 },
  { id: 't.stand', kind: 'tutorial', target: () => 1, value: (w) => w.flags.tStand ?? 0, reward: 5000 },
  { id: 't.taxi', kind: 'tutorial', target: () => 1, value: (w) => w.flags.tTaxi ?? 0, reward: 5000 },
  { id: 't.takeoff', kind: 'tutorial', target: () => 1, value: (w) => w.flags.tTakeoff ?? 0, reward: 10000 },
  { id: 't.depot', kind: 'tutorial', target: () => 1, value: (w) => (w.layout.buildings.some((b) => b.kind === 'fuel_depot') ? 1 : 0), reward: 15000 },
  { id: 't.checkin', kind: 'tutorial', target: () => 4, value: (w) => w.terminal.modules.checkin, reward: 10000 },
  { id: 't.stand3', kind: 'tutorial', target: () => 3, value: (w) => w.layout.stands.length, reward: 15000 },
  { id: 't.contract', kind: 'tutorial', target: () => 3, value: accepted, reward: 20000 },
  { id: 't.endTwy', kind: 'tutorial', target: () => 1, value: (w) => (w.flags.endConnector ?? 0), reward: 25000 },
];

export const PHASE_REQ: Record<number, ObjDef[]> = {
  1: [
    { id: 'p.pax', kind: 'phase', target: () => 300, value: pax, reward: 0 },
    { id: 'p.rep', kind: 'phase', target: () => 45, value: (w) => Math.round(w.reputation), reward: 0 },
    { id: 'p.delivered', kind: 'phase', target: () => 12, value: (w) => w.contracts.reduce((s, c) => s + c.delivered, 0), reward: 0 },
  ],
  2: [
    { id: 'p.pax', kind: 'phase', target: () => 600, value: pax, reward: 0 },
    { id: 'p.rep', kind: 'phase', target: () => 55, value: (w) => Math.round(w.reputation), reward: 0 },
    { id: 'p.ils', kind: 'phase', target: () => 2, value: (w) => (w.infra.ils_cat1 ? 1 : 0) + (w.infra.runway_lights ? 1 : 0), reward: 0 },
  ],
  3: [
    { id: 'p.pax', kind: 'phase', target: () => 2500, value: pax, reward: 0 },
    { id: 'p.rep', kind: 'phase', target: () => 65, value: (w) => Math.round(w.reputation), reward: 0 },
    { id: 'p.spec', kind: 'phase', target: () => 1, value: (w) => (w.spec.primary ? 1 : 0), reward: 0 },
  ],
  4: [
    { id: 'p.pax', kind: 'phase', target: () => 8000, value: pax, reward: 0 },
    { id: 'p.rep', kind: 'phase', target: () => 72, value: (w) => Math.round(w.reputation), reward: 0 },
  ],
  5: [],
};

const DAILY: ObjDef[] = [
  { id: 'd.noGa', kind: 'daily', target: () => 1, value: (w) => (w.stats.goAroundsDay === 0 && w.stats.movementsDay >= 6 ? 1 : 0), reward: 8000 },
  { id: 'd.otp', kind: 'daily', target: () => 90, value: (w) => { const d = w.stats.onTimeDay + w.stats.lateDay; return d >= 4 ? Math.round(w.stats.onTimeDay / d * 100) : 0; }, reward: 10000 },
  { id: 'd.pax', kind: 'daily', target: (w) => Math.max(60, Math.round(w.stats.paxYesterday * 1.15)), value: (w) => Math.round(w.stats.paxDay), reward: 12000 },
  { id: 'd.sat', kind: 'daily', target: () => 75, value: (w) => (w.stats.satCount > 50 ? Math.round(w.stats.satDay / w.stats.satCount) : 0), reward: 9000 },
];

/** Comprueba si existe una conexión de rodaje cerca de un extremo de pista. */
export function updateEndConnector(ctx: Ctx): void {
  const r = ctx.w.layout.runways[0]; if (!r) return;
  const geo = runwayGeo(r, 0);
  const has = runwayExits(ctx.g, r.id).some((e) => { const n = ctx.g.nodes[e.rwy]!; const d = alongRunway(geo, n.x, n.z); return d < geo.len * 0.12 || d > geo.len * 0.88; });
  ctx.w.flags.endConnector = has ? 1 : 0;
}

export function refreshObjectives(ctx: Ctx): void {
  const w = ctx.w;
  const tut = TUTORIAL.find((d) => !(w.flags[`done_${d.id}`] ?? 0));
  const list: Objective[] = [];
  if (tut && w.mode === 'campaign' && w.phase === 1) {
    const v = tut.value(w), t = tut.target(w);
    if (v >= t) {
      w.flags[`done_${tut.id}`] = 1; w.money += tut.reward;
      ctx.notice('n.objDone', { obj: `obj.${tut.id}`, reward: tut.reward }, 'good');
      ctx.events.push({ k: 'objective', s: tut.id, v: tut.reward });
    }
    list.push({ id: tut.id, kind: 'tutorial', done: v >= t, progress: Math.min(v, t), target: t, reward: tut.reward });
  }
  for (const d of PHASE_REQ[w.phase] ?? []) {
    const v = d.value(w), t = d.target(w);
    list.push({ id: d.id, kind: 'phase', done: v >= t, progress: Math.min(v, t), target: t, reward: 0 });
  }
  const di = w.flags.dailyObj ?? 0; const dd = DAILY[di % DAILY.length]!;
  const dv = dd.value(w), dt = dd.target(w);
  const doneKey = `daily_${w.stats.day}`;
  if (dv >= dt && !(w.flags[doneKey] ?? 0)) {
    w.flags[doneKey] = 1; w.money += dd.reward;
    ctx.notice('n.objDone', { obj: `obj.${dd.id}`, reward: dd.reward }, 'good');
    ctx.events.push({ k: 'objective', s: dd.id, v: dd.reward });
  }
  list.push({ id: dd.id, kind: 'daily', done: (w.flags[doneKey] ?? 0) > 0, progress: Math.min(dv, dt), target: dt, reward: dd.reward });
  w.objectives = list;
}

export function phaseReady(w: World): boolean {
  const req = PHASE_REQ[w.phase] ?? [];
  return w.phase < 5 && req.length > 0 && req.every((d) => d.value(w) >= d.target(w));
}

export function rollDailyObjective(ctx: Ctx): void { ctx.w.flags.dailyObj = ctx.rng.int(0, DAILY.length - 1); }
