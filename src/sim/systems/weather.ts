import { angDiff, clamp, lerp } from '../../core/math';
import { SCENARIOS } from '../data/scenarios';
import type { Ctx } from '../ctx';
import { GAME_MIN_PER_TICK, type Front } from '../types';
import { dayOf, minuteOfDay, monthOf } from '../world';

/** Temperatura base por estación y hora. */
export function baseTemp(scenario: keyof typeof SCENARIOS, t: number): number {
  const c = SCENARIOS[scenario].climate;
  const doy = dayOf(t) % 365;
  const season = (1 - Math.cos(((doy - 15) / 365) * Math.PI * 2)) / 2; // 0 enero, 1 julio
  const diurnal = Math.sin(((minuteOfDay(t) - 9 * 60) / 1440) * Math.PI * 2) * 5;
  return lerp(c.tempJan, c.tempJul, season) + diurnal;
}

/** Planifica frentes para los próximos 3 días según el clima del escenario. */
export function planWeather(ctx: Ctx): void {
  const w = ctx.w; const c = SCENARIOS[w.scenario].climate;
  const horizon = (dayOf(w.t) + 3) * 1440;
  const last = w.weather.forecast.length ? w.weather.forecast[w.weather.forecast.length - 1]!.end : w.t;
  let t = Math.max(last, w.t);
  while (t < horizon) {
    const gap = ctx.rng.range(300, 1500);
    const start = t + gap;
    const temp = baseTemp(w.scenario, start);
    const roll = ctx.rng.next();
    const weights: Array<[Front['kind'], number]> = [
      ['clear', 1.2], ['rain', c.rain], ['fog', c.fog], ['snow', temp < 2 ? c.snow : 0], ['storm', c.storm * (temp > 12 ? 1.2 : 0.3)], ['sand', c.sand], ['wind', 0.25],
    ];
    const total = weights.reduce((s, [, v]) => s + v, 0);
    let acc = 0; let kind: Front['kind'] = 'clear';
    for (const [k, v] of weights) { acc += v / total; if (roll <= acc) { kind = k; break; } }
    const dur = kind === 'fog' ? ctx.rng.range(120, 360) : kind === 'storm' ? ctx.rng.range(60, 200) : ctx.rng.range(240, 900);
    // La niebla aparece típicamente al amanecer.
    let s = start;
    if (kind === 'fog') s = dayOf(start) * 1440 + ctx.rng.range(4 * 60, 7 * 60) + (start % 1440 > 7 * 60 ? 1440 : 0);
    const f: Front = { kind, start: s, end: s + dur, intensity: ctx.rng.range(0.4, 1), windFrom: c.windFrom + ctx.rng.gauss(0, c.windVar * 1.6) };
    w.weather.forecast.push(f);
    t = f.end;
  }
  w.weather.forecast = w.weather.forecast.filter((f) => f.end > w.t - 60);
}

export function updateWeather(ctx: Ctx): void {
  const w = ctx.w; const wx = w.weather; const c = SCENARIOS[w.scenario].climate;
  const front = wx.forecast.find((f) => f.start <= w.t && f.end > w.t) ?? null;
  wx.front = front;
  const ramp = front ? clamp(Math.min(w.t - front.start, front.end - w.t) / 45, 0, 1) * front.intensity : 0;
  const k = front?.kind;
  const rate = GAME_MIN_PER_TICK / 20;
  const toward = (cur: number, target: number) => cur + (target - cur) * Math.min(1, rate * 3);
  wx.temp = toward(wx.temp, baseTemp(w.scenario, w.t) - (k === 'rain' || k === 'storm' ? 3 * ramp : 0) - (k === 'snow' ? 2 : 0));
  const snowing = k === 'snow' || (k === 'rain' && wx.temp < 1);
  wx.rain = toward(wx.rain, (k === 'rain' && !snowing) || k === 'storm' ? ramp : 0);
  wx.snow = toward(wx.snow, snowing ? ramp : 0);
  wx.storm = toward(wx.storm, k === 'storm' ? ramp : 0);
  wx.sand = toward(wx.sand, k === 'sand' ? ramp : 0);
  wx.cloud = toward(wx.cloud, front && k !== 'clear' && k !== 'wind' && k !== 'sand' ? 0.6 + ramp * 0.4 : 0.15 + (monthOf(w.t) % 6) * 0.04);
  const fogVis = k === 'fog' ? lerp(6000, 120 + (1 - front!.intensity) * 600, ramp) : 9999;
  const precipVis = 9999 - wx.rain * 5500 - wx.snow * 8200 - wx.sand * 9000;
  wx.vis = toward(wx.vis, Math.max(80, Math.min(fogVis, precipVis)));
  const targetWindFrom = front ? front.windFrom : c.windFrom;
  wx.windFrom = wx.windFrom + angDiff(wx.windFrom, targetWindFrom) * Math.min(1, rate);
  const targetKt = c.windKt * (k === 'wind' ? 1.9 : k === 'storm' ? 1.7 : k === 'sand' ? 1.6 : k === 'fog' ? 0.25 : 1) * (0.8 + 0.4 * Math.sin(w.t / 97));
  wx.windKt = toward(wx.windKt, targetKt);
  wx.gustKt = (k === 'storm' || k === 'wind') ? wx.windKt * 0.5 * ramp : wx.windKt * 0.15;
  // Nieve acumulada: crece con nevada, baja con quitanieves y temperatura.
  const plows = w.vehicles.filter((v) => v.kind === 'snow').length;
  wx.snowCover = clamp(wx.snowCover + GAME_MIN_PER_TICK * (wx.snow * 0.004 - plows * 0.003 - Math.max(0, wx.temp) * 0.0008 - 0.0002), 0, 1);
}

/** Cierres de pista por tormenta eléctrica (con causa legible). */
export function stormClosures(ctx: Ctx): void {
  const w = ctx.w;
  if (w.weather.storm > 0.7 && w.t > w.runwayClosedUntil && ctx.rng.chance(0.0015)) {
    w.runwayClosedUntil = w.t + 20;
    ctx.notice('n.lightning', {}, 'warn');
  }
}
