import { setLang, t } from '../i18n';
import { SCENARIOS, SCENARIO_ORDER, type ScenarioId } from '../sim/data/scenarios';
import type { SimEvent } from '../sim/ctx';
import { readSave, requestPersistence, writeSave } from '../platform/save';
import { getSettings, onSettings, updateSettings, type Settings } from '../platform/settings';
import { applyUpdate, onUpdateAvailable } from '../platform/sw';
import { logError, soak } from '../platform/diag';
import { BuildController } from '../input/build';
import { Input } from '../input/Input';
import { audio } from '../audio/Audio';
import { flyCoins, spawnFloat } from '../ui/Overlay';
import { say } from '../ui/Advisor';
import { advisorReact } from '../ui/Advisor';
import { celebrate } from '../ui/Celebrate';
import { ui } from '../ui/store';
import { fmtMoneyShort } from '../i18n';
import { Game } from './Game';
import { session, toast } from './session';
import type { PresetId } from '../render/quality';

let input: Input | null = null;
let autosaveTimer = 0;
let wakeLock: { release(): Promise<void> } | null = null;
let currentScenario: ScenarioId | null = null;
let demo = true;

export function applySettingsToDom(s: Settings): void {
  const root = document.documentElement;
  root.classList.toggle('cb', s.colorblind);
  root.classList.toggle('rm', s.reduceMotion);
  root.style.setProperty('--scale', String(s.uiScale));
  document.getElementById('app')?.classList.toggle('lh', s.leftHanded);
  setLang(s.lang);
  const g = session.game;
  if (g) {
    g.engine.rig.reduceMotion = s.reduceMotion;
    g.engine.fixedScale = s.dynres ? null : g.engine.quality.scaleMax;
  }
  audio.setVolumes(s.vol);
  const rt = document.getElementById('rotate-title'); if (rt) rt.textContent = t('rotate.title');
  const rs = document.getElementById('rotate-sub'); if (rs) rs.textContent = t('rotate.sub');
}

/** Calibración automática: mide una escena representativa y elige el preset inicial. */
async function calibrate(g: Game): Promise<PresetId> {
  ui.set({ loading: 'load.calib', loadPct: 0.7 });
  const times: number[] = [];
  await new Promise<void>((res) => {
    let last = 0; let n = 0;
    const hook = (now: number) => { if (last) times.push(now - last); last = now; if (++n > 90 || performance.now() - start > 4500) { g.frameHooks.delete(hook); res(); } };
    const start = performance.now();
    g.frameHooks.add(hook);
  });
  times.sort((a, b) => a - b);
  const med = times[Math.floor(times.length / 2)] ?? 50;
  // Se mide con el preset Equilibrado: si va sobrado → Alto; si no llega a 30 fps → Ahorro.
  const preset: PresetId = med < 13 ? 'high' : med < 28 ? 'balanced' : 'saver';
  updateSettings({ preset, calibratedAt: Date.now() });
  return preset;
}

export async function boot(canvas: HTMLCanvasElement, params: URLSearchParams): Promise<void> {
  const st = getSettings();
  applySettingsToDom(st);
  onSettings(applySettingsToDom);
  const preset = (params.get('preset') as PresetId) || st.preset || 'balanced';
  const g = new Game(canvas, preset);
  session.game = g;
  ui.set({ loading: 'load.engine', loadPct: 0.15 });
  await g.init((params.get('backend') as Settings['backend']) || st.backend);
  g.engine.onLost = (reason) => { logError('gpu', reason); void saveNow().then(() => location.reload()); };
  g.client.onError = (m) => logError('sim', m);
  g.client.eventSubs.add(onSimEvents);
  onUpdateAvailable((apply) => ui.set({ update: apply }));
  input = new Input(canvas);
  g.frameHooks.add((_now, dt) => { input?.frame(dt); soak.frame(dt * 1000); audio.frame(g, dt); followCamera(); });
  ui.set({ loading: 'load.sim', loadPct: 0.35 });
  // Mundo de fondo del menú: el primer escenario con piloto automático.
  await startScenario('valle', 4242, 'sandbox', null, true);
  if (!st.preset && !params.get('preset')) {
    const p = await calibrate(g);
    if (p !== preset) g.engine.setPreset(p);
    toast(t('calib.result', { p: t(`preset.${p}`) }), 'info');
  }
  ui.set({ screen: 'menu', loadPct: 1 });
  document.getElementById('splash')?.classList.add('hide');
  void requestPersistence();
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', () => { void saveNow(); });
}

function followCamera(): void {
  const g = session.game; const id = ui.get().followId;
  if (!g || id < 0) { if (g && g.engine.rig.follow && id < 0) g.engine.rig.follow = null; return; }
  g.engine.rig.follow = () => { const p = g.world?.aircraft.poses.find((q) => q.id === id); return p ? [p.x, p.y, p.z] : null; };
}

/** Arranca (o cambia de) escenario. Si `load` trae datos, se carga la partida. */
export async function startScenario(scenario: ScenarioId, seed: number, mode: 'campaign' | 'sandbox', load: string | null, isDemo = false, opts?: { infiniteMoney?: boolean; events?: boolean; phase?: number }): Promise<void> {
  const g = session.game!; demo = isDemo;
  if (currentScenario !== scenario && g.world) { g.world.dispose(); g.world = null; }
  currentScenario = scenario;
  await new Promise<void>((res, rej) => {
    g.client.onLoadFailed = (msg) => { g.client.onReady = null; g.client.onLoadFailed = null; rej(new Error(msg)); };
    g.client.onReady = () => {
      g.client.onLoadFailed = null;
      g.startWorld(scenario);
      if (!input!.build) input!.build = new BuildController();
      g.start();
      res();
    };
    if (load) g.client.load(load); else g.client.newGame(scenario, seed, mode, mode === 'campaign' ? getSettings().perks : []);
  });
  if (isDemo) { void g.client.command({ t: 'autopilot', on: true }); g.client.setSpeed(2); g.engine.rig.focus(0, 140, 620); g.engine.rig.tYaw = -0.6; g.engine.rig.tPitch = 0.5; }
  else {
    g.client.setSpeed(1);
    if (mode === 'sandbox' && opts) await g.client.command({ t: 'sandbox', ...opts });
    g.engine.rig.focus(0, 120, 760); g.engine.rig.tPitch = 0.72;
    session.slot = mode;
    clearInterval(autosaveTimer);
    autosaveTimer = window.setInterval(() => { void saveNow(); }, 60000);
    void requestWakeLock();
    audio.unlock();
  }
}

export async function newGame(scenario: ScenarioId, mode: 'campaign' | 'sandbox', opts?: { infiniteMoney?: boolean; events?: boolean; phase?: number }): Promise<void> {
  ui.set({ screen: 'game', selected: -1, panel: null, mode: 'play' });
  await startScenario(scenario, Math.floor(Math.random() * 1e9), mode, null, false, opts);
  if (mode === 'campaign') toast(t('tut.welcome'), 'info', undefined, 9000);
}

export async function continueGame(slot: 'campaign' | 'sandbox'): Promise<boolean> {
  const r = await readSave(slot); if (!r) return false;
  ui.set({ screen: 'game', selected: -1, panel: null, mode: 'play' });
  try { await startScenario(r.summary.scenario, 0, r.summary.mode as 'campaign' | 'sandbox', r.json); } catch (err) { await loadFailed(err); return false; }
  return true;
}

/** La partida no se pudo cargar: avisar y volver al menú con el aeropuerto de fondo (sin guardar nada). */
async function loadFailed(err: unknown): Promise<void> {
  logError('load', String(err));
  toast(t('menu.loadError'), 'bad', undefined, 9000);
  clearInterval(autosaveTimer);
  ui.set({ screen: 'menu', panel: null, mode: 'play', selected: -1 });
  await startScenario('valle', 4242, 'sandbox', null, true);
}

export async function loadFromJson(json: string): Promise<void> {
  let w: { scenario: ScenarioId; mode: 'campaign' | 'sandbox' };
  try { w = JSON.parse(json) as typeof w; if (!SCENARIOS[w.scenario]) throw new Error('scenario'); } catch (err) { toast(t('menu.loadError'), 'bad', undefined, 9000); logError('load', String(err)); return; }
  ui.set({ screen: 'game' });
  try { await startScenario(w.scenario, 0, w.mode, json); } catch (err) { await loadFailed(err); }
}

/** Guardados en serie: visibilitychange, pagehide y el autoguardado pueden coincidir; un estado antiguo nunca pisa a uno nuevo. */
let saveChain: Promise<boolean> = Promise.resolve(true);
export function saveNow(): Promise<boolean> {
  saveChain = saveChain.catch(() => false).then(saveOnce);
  return saveChain;
}

async function saveOnce(): Promise<boolean> {
  const g = session.game; if (!g || demo || ui.get().screen !== 'game') return false;
  try { const { data, summary } = await g.client.save(); await writeSave(session.slot, data, summary); return true; }
  catch (err) { logError('save', String(err)); return false; }
}

export async function toMenu(): Promise<void> {
  await saveNow(); clearInterval(autosaveTimer);
  ui.set({ screen: 'menu', panel: null, mode: 'play', selected: -1 });
  await startScenario('valle', 4242, 'sandbox', null, true);
}

export async function applyUpdateSafely(): Promise<void> {
  toast(t('upd.saving'), 'info');
  await saveNow();
  applyUpdate();
}

async function requestWakeLock(): Promise<void> {
  try { const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock; if (wl) wakeLock = await wl.request('screen'); } catch { /* no soportado */ }
}

function onVisibility(): void {
  const g = session.game; if (!g) return;
  if (document.visibilityState === 'hidden') { g.client.pause(true); audio.suspend(); void saveNow(); }
  else { g.client.pause(false); audio.resume(); if (!demo) void requestWakeLock(); }
  void wakeLock;
}

/** Eventos de simulación → números flotantes, avisos, audio, informe diario, campaña. */
function onSimEvents(events: SimEvent[]): void {
  const g = session.game!; const s = g.client.ui;
  advisorReact(events, s);
  for (const e of events) {
    audio.event(e, g);
    if (demo) continue;
    if (e.k === 'money' && e.x !== undefined && e.z !== undefined && (e.v ?? 0) >= 50) {
      spawnFloat(e.x, e.z, `+${fmtMoneyShort(e.v!)}`);
      if ((e.v ?? 0) >= 300) { const [px, py, vis] = g.engine.project(e.x, 10, e.z); if (vis) flyCoins(px, py, Math.min(8, 2 + Math.floor((e.v ?? 0) / 600))); }
    }
    if (e.k === 'rating' && e.x !== undefined && e.z !== undefined) {
      const stars = e.v ?? 1; const [streak, bonus] = (e.s ?? '0:0').split(':').map(Number) as [number, number];
      spawnFloat(e.x, e.z, `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} ${t(`rate.${stars}`)}`, stars === 3 ? '#FFC83D' : stars === 2 ? '#7fd0ff' : '#AFC0EE', 26);
      if (bonus > 0) { spawnFloat(e.x, e.z, t('streak.bonus', { n: streak, m: fmtMoneyShort(bonus) }), '#FF8A1F', 42); const [px, py, vis] = g.engine.project(e.x, 30, e.z); if (vis) flyCoins(px, py, 8); }
      if (streak === 3 || streak === 5 || streak === 10) say('marga', 'wow', t('adv.streak', { n: streak }), 4500);
    }
    if (e.k === 'objective') { spawnFloat(g.engine.rig.target.x, g.engine.rig.target.z, `★ +${fmtMoneyShort(e.v ?? 0)}`, 'var(--amber)', 30); celebrate(t('cel.objective'), `+${fmtMoneyShort(e.v ?? 0)}`); }
    if (e.k === 'achievement' && e.s) { celebrate(t(`ach.${e.s}`), `${t('ach.unlocked')} · ${t(`achd.${e.s}`)}`); }
    if (e.k === 'dayReport') { ui.set({ report: e.v ?? 0 }); checkCampaign(); }
    if (e.k === 'phase') { celebrate(t('hud.phase', { p: e.v ?? 2 }), t(`phase.${e.v ?? 2}`), true); ui.set({ report: null }); window.dispatchEvent(new CustomEvent('holdline-phase', { detail: e.v })); checkCampaign(); }
    if (e.k === 'touchdown') g.engine.rig.shake = Math.min(0.6, (e.v ?? 20) / 200) * (g.engine.rig.distance < 300 ? 1 : 0);
  }
  void s;
}

function checkCampaign(): void {
  const s = session.game?.client.ui; if (!s || s.mode !== 'campaign') return;
  const i = SCENARIO_ORDER.indexOf(s.scenario);
  const st = getSettings();
  const goal = SCENARIOS[s.scenario].goal;
  const reached = s.phase >= goal.phase && Math.max(s.stats.paxDay, s.stats.paxYesterday) >= goal.paxPerDay && s.reputation >= goal.reputation;
  if (i >= st.campaignUnlocked && reached) updateSettings({ campaignUnlocked: Math.min(4, i + 1), perks: Array.from(new Set([...st.perks, ...(i === 0 ? ['crosswind_veterans'] : i === 1 ? ['seasonal_staffing'] : i === 2 ? ['heat_ops'] : i === 3 ? ['deicing_crew'] : [])])) });
}

export function isDemo(): boolean { return demo; }
