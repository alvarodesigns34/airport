import { clamp } from '../../core/math';
import { AIRLINE_BY_ID } from '../data/airlines';
import { SCENARIOS } from '../data/scenarios';
import type { Ctx } from '../ctx';
import type { EventKind, Flight, GameEvent } from '../types';
import { isNight } from '../world';

function addEvent(ctx: Ctx, kind: EventKind, dur: number, cause: string, causeArgs: GameEvent['causeArgs'], options: string[], data: GameEvent['data'] = {}): GameEvent {
  const w = ctx.w;
  const e: GameEvent = { id: w.nextEventId++, kind, start: w.t, end: w.t + dur, cause, causeArgs, choice: options.length ? null : 'none', options, data };
  w.events.push(e);
  ctx.notice(`ev.${kind}`, causeArgs, kind === 'festival' || kind === 'vip' ? 'good' : 'warn');
  ctx.events.push({ k: 'event', s: kind });
  return e;
}

const active = (ctx: Ctx, kind: EventKind) => ctx.w.events.some((e) => e.kind === kind && e.end > ctx.w.t);

/** Tirada diaria de eventos sistémicos: cada uno tiene una causa legible. */
export function dailyEvents(ctx: Ctx): void {
  const w = ctx.w; if (!w.sandbox.events) return;
  const sc = SCENARIOS[w.scenario];
  // Huelga: moral baja + salario bajo.
  const morale = w.staff.length ? w.staff.reduce((s, x) => s + x.morale, 0) / w.staff.length : 0.7;
  if (w.phase >= 3 && morale < 0.45 && !active(ctx, 'strike') && ctx.rng.chance(0.35)) {
    addEvent(ctx, 'strike', 1440, 'cause.morale', { morale: Math.round(morale * 100) }, ['negotiate', 'resist']);
  }
  // Festival / congreso: pico de demanda anunciado.
  if (ctx.rng.chance(0.06 * sc.demand) && !active(ctx, 'festival')) {
    const name = ctx.rng.chance(0.5) ? 'fest.marea' : 'fest.congreso';
    const e = addEvent(ctx, 'festival', 2880, 'cause.festival', { name }, []); e.start = w.t + 1440; e.end = e.start + 2880;
  }
  // Crisis de combustible
  if (w.phase >= 2 && ctx.rng.chance(0.025) && !active(ctx, 'fuelcrisis')) addEvent(ctx, 'fuelcrisis', 2880, 'cause.market', {}, ['ration', 'buy']);
  // Quiebra de aerolínea: aerolíneas con satisfacción muy baja y poca ocupación.
  for (const a of w.airlines) {
    if (!a.active || a.leftDay >= 0) continue;
    const def = AIRLINE_BY_ID[a.id]!;
    if (def.kind === 'lowcost' || def.kind === 'regional') {
      if (a.sat < 20 && ctx.rng.chance(0.08)) {
        a.active = false; a.leftDay = w.stats.day;
        w.contracts = w.contracts.filter((c) => c.airline !== a.id);
        w.flights = w.flights.filter((f) => f.airline !== a.id || f.state !== 'scheduled');
        addEvent(ctx, 'bankruptcy', 60, 'cause.bankrupt', { airline: def.name }, []);
      }
    }
  }
  // Inspección: si hay mucho mantenimiento diferido (edificios antiguos y reputación baja).
  if (w.reputation < 40 && ctx.rng.chance(0.15) && !active(ctx, 'inspection')) addEvent(ctx, 'inspection', 600, 'cause.reputation', { rep: Math.round(w.reputation) }, ['comply', 'appeal']);
  // Quejas por ruido: operaciones nocturnas cerca del pueblo.
  if (w.stats.noiseDay > 140 * (1.2 - sc.noiseSensitivity) && ctx.rng.chance(0.4) && !active(ctx, 'noise')) {
    addEvent(ctx, 'noise', 1440, 'cause.noise', { town: sc.town.name }, ['curfew', 'compensate', 'ignore']);
  }
  // Visita VIP (premium)
  if (w.phase >= 2 && ctx.rng.chance(w.spec.primary === 'premium' ? 0.12 : 0.03)) addEvent(ctx, 'vip', 600, 'cause.vip', {}, ['redcarpet', 'standard']);
}

/** Eventos dentro del día (emergencias, apagones). */
export function tickEvents(ctx: Ctx): void {
  const w = ctx.w; if (!w.sandbox.events) return;
  // Emergencias en vuelos en aproximación: rara pero relevante.
  if (ctx.rng.chance(0.00012 * Math.min(3, w.phase))) {
    const cand = w.flights.filter((f) => f.state === 'holdingStack' && !f.emergency);
    if (cand.length) {
      const f = cand[Math.floor(ctx.rng.next() * cand.length)]!;
      const kind = ctx.rng.chance(0.6) ? 'medical' : 'engine';
      f.emergency = kind;
      addEvent(ctx, kind === 'medical' ? 'medical' : 'engine', 90, kind === 'medical' ? 'cause.medical' : 'cause.engine', { cs: f.cs }, []);
    }
  }
  // Impacto con aves en despegues/aterrizajes: menor con radar de aves.
  const radar = w.layout.buildings.some((b) => b.kind === 'bird_radar');
  for (const f of w.flights) {
    if ((f.state === 'landing' || f.state === 'takeoff') && f.st === w.t && ctx.rng.chance(radar ? 0.001 : 0.005)) {
      f.emergency = 'bird';
      w.runwayClosedUntil = Math.max(w.runwayClosedUntil, w.t + 25);
      w.stats.incidentsDay++;
      addEvent(ctx, 'birdstrike', 25, radar ? 'cause.birdRadar' : 'cause.birdNoRadar', { cs: f.cs }, []);
    }
  }
  // Apagón: con tormenta y sin generador, se apaga el balizamiento.
  if (w.weather.storm > 0.6 && !active(ctx, 'blackout') && ctx.rng.chance(0.0008)) {
    const gen = w.layout.buildings.some((b) => b.kind === 'generator');
    if (!gen) { addEvent(ctx, 'blackout', 45, 'cause.noGenerator', {}, []); if (isNight(w)) w.runwayClosedUntil = Math.max(w.runwayClosedUntil, w.t + 45); }
  }
  // Emergencia de motor: necesita bomberos; sin ellos es un incidente grave.
  for (const f of w.flights) {
    if (f.emergency === 'engine' && f.state === 'landing' && f.st === w.t) {
      const fire = w.layout.buildings.some((b) => b.kind === 'fire_station');
      if (!fire) { w.stats.incidentsDay += 3; w.reputation = clamp(w.reputation - 6, 0, 100); ctx.notice('n.noFire', { cs: f.cs }, 'bad'); }
      else { w.reputation = clamp(w.reputation + 1, 0, 100); ctx.notice('n.fireOk', { cs: f.cs }, 'good'); }
      w.runwayClosedUntil = Math.max(w.runwayClosedUntil, w.t + 15);
    }
    if (f.emergency === 'medical' && f.state === 'landing' && f.st === w.t) {
      const quick = w.t - f.sta < 40;
      w.reputation = clamp(w.reputation + (quick ? 2 : -1), 0, 100);
      ctx.notice(quick ? 'n.medicalOk' : 'n.medicalSlow', { cs: f.cs }, quick ? 'good' : 'warn');
    }
  }
  w.events = w.events.filter((e) => e.end > w.t - 600);
}

/** Decisiones del jugador en eventos con consecuencias económicas o morales. */
export function chooseEvent(ctx: Ctx, id: number, choice: string): boolean {
  const w = ctx.w; const e = w.events.find((x) => x.id === id);
  if (!e || e.choice || !e.options.includes(choice)) return false;
  e.choice = choice;
  switch (`${e.kind}:${choice}`) {
    case 'strike:negotiate': for (const s of w.staff) { s.salary = Math.round(s.salary * 1.12); s.morale = clamp(s.morale + 0.35, 0, 1); } break;
    case 'strike:resist': for (const s of w.staff) s.morale = clamp(s.morale - 0.1, 0, 1); w.reputation = clamp(w.reputation - 3, 0, 100); break;
    case 'fuelcrisis:ration': for (const a of w.airlines) if (a.active) a.sat = clamp(a.sat - 6, 0, 100); break;
    case 'fuelcrisis:buy': ctx.spend('events', 60000 * w.phase); break;
    case 'inspection:comply': ctx.spend('events', 40000 * w.phase); w.reputation = clamp(w.reputation + 4, 0, 100); break;
    case 'inspection:appeal': if (ctx.rng.chance(0.5)) { ctx.spend('events', 90000 * w.phase); w.reputation = clamp(w.reputation - 5, 0, 100); } break;
    case 'noise:curfew': w.flags.curfew = 1; break;
    case 'noise:compensate': ctx.spend('events', 30000 * w.phase); break;
    case 'noise:ignore': w.reputation = clamp(w.reputation - 5, 0, 100); break;
    case 'vip:redcarpet': ctx.spend('events', 15000); w.reputation = clamp(w.reputation + 3, 0, 100); ctx.earn('vip', 40000); break;
    default: break;
  }
  return true;
}

/** Desvío de vuelos que no pueden aterrizar (meteorología, pista cerrada, demasiadas esperas). */
export function checkDiversions(ctx: Ctx): void {
  const w = ctx.w;
  for (const f of w.flights) {
    const stuck = f.state === 'holdingStack' && w.t - f.st > 150;
    const tooManyGa = (f.state === 'approach' || f.state === 'goaround') && f.ga >= 3 && !f.cleared.land;
    if (stuck || tooManyGa) divertFlight(ctx, f, stuck ? 'holding' : 'goarounds');
  }
}

export function divertFlight(ctx: Ctx, f: Flight, reason: string): void {
  const w = ctx.w;
  ctx.res.releaseAll(f.id); f.owned = [];
  if (w.runwayLock[f.runway] === f.id) w.runwayLock[f.runway] = 0;
  f.state = 'diverted'; f.st = w.t;
  const al = w.airlines.find((a) => a.id === f.airline); if (al) al.sat = clamp(al.sat - 3, 0, 100);
  w.reputation = clamp(w.reputation - 0.6, 0, 100);
  ctx.notice('n.diverted', { cs: f.cs, reason: `why.${reason}` }, 'bad');
  ctx.events.push({ k: 'diverted', id: f.id });
}
