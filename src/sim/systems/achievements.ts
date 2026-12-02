import type { Ctx } from '../ctx';
import type { World } from '../types';

/** Logros con recompensa jugable (dinero o ventaja). Se comprueban periódicamente. */
export interface AchDef { id: string; tier: 1 | 2 | 3; reward: number; perk?: string; check: (w: World) => boolean }

export const ACHIEVEMENTS: AchDef[] = [
  { id: 'a.firstLanding', tier: 1, reward: 3000, check: (w) => w.stats.movementsTotal >= 1 },
  { id: 'a.firstPerfect', tier: 1, reward: 4000, check: (w) => (w.stats.bestStreak ?? 0) >= 1 },
  { id: 'a.streak5', tier: 2, reward: 15000, perk: 'perk_ramp', check: (w) => (w.stats.bestStreak ?? 0) >= 5 },
  { id: 'a.streak15', tier: 3, reward: 60000, check: (w) => (w.stats.bestStreak ?? 0) >= 15 },
  { id: 'a.pax1k', tier: 1, reward: 8000, check: (w) => w.stats.paxTotal >= 1000 },
  { id: 'a.pax50k', tier: 2, reward: 40000, check: (w) => w.stats.paxTotal >= 50000 },
  { id: 'a.pax1m', tier: 3, reward: 300000, check: (w) => w.stats.paxTotal >= 1000000 },
  { id: 'a.fiveStands', tier: 1, reward: 10000, check: (w) => w.layout.stands.length >= 5 },
  { id: 'a.nightOps', tier: 2, reward: 20000, check: (w) => !!w.infra.runway_lights },
  { id: 'a.cleanDay', tier: 2, reward: 15000, check: (w) => w.stats.history.some((d) => d.goArounds === 0 && d.movements >= 12) },
  { id: 'a.threeStarDay', tier: 2, reward: 25000, perk: 'perk_rep', check: (w) => w.stats.history.some((d) => (d.stars ?? 0) >= 3 && d.movements >= 10) },
  { id: 'a.phase3', tier: 2, reward: 50000, check: (w) => w.phase >= 3 },
  { id: 'a.phase5', tier: 3, reward: 250000, check: (w) => w.phase >= 5 },
  { id: 'a.millionaire', tier: 2, reward: 0, perk: 'perk_loan', check: (w) => w.money >= 1_000_000 },
  { id: 'a.loyal', tier: 2, reward: 30000, check: (w) => w.airlines.some((a) => a.active && a.sat >= 90) },
  { id: 'a.widebody', tier: 3, reward: 80000, check: (w) => w.contracts.some((c) => c.accepted && (c.fam === 'widebody' || c.fam === 'superjumbo')) },
];

export function checkAchievements(ctx: Ctx): void {
  const w = ctx.w;
  for (const a of ACHIEVEMENTS) {
    if (w.achievements.includes(a.id) || !a.check(w)) continue;
    w.achievements.push(a.id);
    if (a.perk && !w.achievements.includes(a.perk)) w.achievements.push(a.perk);
    if (a.reward) ctx.earn('achievements', a.reward);
    ctx.events.push({ k: 'achievement', s: a.id, v: a.tier });
  }
}
