import { useEffect, useState } from 'preact/hooks';
import { t, type Key } from '../i18n';
import { getSettings, onSettings, updateSettings, type Settings as S } from '../platform/settings';
import { swStatus } from '../platform/sw';
import { exportSave, importFile } from '../platform/save';
import { loadFromJson, saveNow, toMenu } from '../game/flow';
import { session, toast } from '../game/session';
import type { PresetId } from '../render/quality';

function useSettings(): S { const [s, set] = useState(getSettings()); useEffect(() => onSettings(set), []); return s; }

const Toggle = ({ on, set }: { on: boolean; set: (v: boolean) => void }) => <button class={`toggle ${on ? 'on' : ''}`} onClick={() => set(!on)} role="switch" aria-checked={on}><i /></button>;
const Row = ({ label, children }: { label: string; children: preact.ComponentChildren }) => <div class="row"><span class="grow">{label}</span>{children}</div>;

export function Settings({ inGame }: { inGame?: boolean }) {
  const s = useSettings();
  const [tab, setTab] = useState<'g' | 'a' | 'c' | 'x' | 'p' | 'i'>('g');
  const [sw, setSw] = useState<{ controlled: boolean; caches: string[] } | null>(null);
  useEffect(() => { void swStatus().then(setSw); }, [tab]);
  const g = session.game;
  const vol = (k: keyof S['vol']) => <Row label={t(`s.${k}` as Key)}><input type="range" min="0" max="1" step="0.05" value={s.vol[k]} onInput={(e) => updateSettings({ vol: { ...s.vol, [k]: Number((e.target as HTMLInputElement).value) } })} style={{ width: '160px' }} /></Row>;
  return (
    <div>
      <div class="tabs">
        {([['g', 's.graphics'], ['a', 's.audio'], ['c', 's.controls'], ['x', 's.access'], ['p', 's.game'], ['i', 's.about']] as const).map(([k, l]) => <button key={k} class={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t(l)}</button>)}
      </div>
      {tab === 'g' && <div class="card">
        <div class="t2">{t('s.preset')}</div>
        <div class="seg" style={{ margin: '6px 0 12px' }}>{(['saver', 'balanced', 'high'] as PresetId[]).map((p) => <button key={p} class={(s.preset ?? 'balanced') === p ? 'on' : ''} onClick={() => { updateSettings({ preset: p }); g?.engine.setPreset(p); }}>{t(`preset.${p}` as Key)}</button>)}</div>
        <div class="t2">{t('s.engine')} · {t('s.backendNow')}: {g?.engine.backend.toUpperCase()}</div>
        <div class="seg" style={{ margin: '6px 0 6px' }}>{(['auto', 'webgpu', 'webgl2'] as const).map((b) => <button key={b} class={s.backend === b ? 'on' : ''} onClick={() => updateSettings({ backend: b })}>{t(`engine.${b}` as Key)}</button>)}</div>
        <div class="row"><span class="grow t2">{t('s.engineRestart')}</span><button class="btn small" onClick={() => void saveNow().then(() => location.reload())}>{t('s.restartNow')}</button></div>
        <Row label={t('s.dynres')}><Toggle on={s.dynres} set={(v) => updateSettings({ dynres: v })} /></Row>
        <Row label={t('s.fpsShow')}><Toggle on={s.showFps} set={(v) => updateSettings({ showFps: v })} /></Row>
        <button class="btn full" onClick={() => { updateSettings({ preset: null }); void saveNow().then(() => location.reload()); }}>{t('s.recalibrate')}</button>
      </div>}
      {tab === 'a' && <div class="card">{vol('master')}{vol('music')}{vol('sfx')}{vol('radio')}{vol('ambience')}<Row label={t('s.subtitles')}><Toggle on={s.subtitles} set={(v) => updateSettings({ subtitles: v })} /></Row></div>}
      {tab === 'c' && <div class="card">
        <Row label={t('s.camSpeed')}><input type="range" min="0.5" max="2" step="0.1" value={s.camSpeed} onInput={(e) => updateSettings({ camSpeed: Number((e.target as HTMLInputElement).value) })} style={{ width: '160px' }} /></Row>
        <Row label={t('s.invertTilt')}><Toggle on={s.invertTilt} set={(v) => updateSettings({ invertTilt: v })} /></Row>
        <Row label={t('s.edgePan')}><Toggle on={s.inertia} set={(v) => updateSettings({ inertia: v })} /></Row>
        <Row label={t('s.leftHanded')}><Toggle on={s.leftHanded} set={(v) => updateSettings({ leftHanded: v })} /></Row>
      </div>}
      {tab === 'x' && <div class="card">
        <div class="t2">{t('s.language')}</div>
        <div class="seg" style={{ margin: '6px 0 12px' }}><button class={s.lang === 'es' ? 'on' : ''} onClick={() => updateSettings({ lang: 'es' })}>Español</button><button class={s.lang === 'en' ? 'on' : ''} onClick={() => updateSettings({ lang: 'en' })}>English</button></div>
        <Row label={t('s.uiScale')}><div class="seg">{[0.9, 1, 1.15, 1.3].map((v) => <button key={v} class={s.uiScale === v ? 'on' : ''} onClick={() => updateSettings({ uiScale: v })}>{Math.round(v * 100)}%</button>)}</div></Row>
        <Row label={t('s.colorblind')}><Toggle on={s.colorblind} set={(v) => updateSettings({ colorblind: v })} /></Row>
        <Row label={t('s.reduceMotion')}><Toggle on={s.reduceMotion} set={(v) => updateSettings({ reduceMotion: v })} /></Row>
        <Row label={t('s.subtitles')}><Toggle on={s.subtitles} set={(v) => updateSettings({ subtitles: v })} /></Row>
      </div>}
      {tab === 'p' && <div class="card">
        {inGame && <button class="btn full" style={{ marginBottom: '8px' }} onClick={() => void saveNow().then((ok) => ok && toast(t('menu.saved'), 'good'))}>{t('s.save')}</button>}
        {inGame && <button class="btn full" style={{ marginBottom: '8px' }} onClick={() => void (async () => { const r = await session.game?.client.save(); if (r) { await exportSave(r.data, `holdline-${r.summary.scenario}-d${r.summary.day}`); toast(t('s.exported'), 'good'); } })()}>{t('s.export')}</button>}
        <label class="btn full" style={{ marginBottom: '8px' }}>{t('s.importF')}<input type="file" accept=".holdline,application/octet-stream,application/json" style={{ display: 'none' }} onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void importFile(f).then((json) => { toast(t('s.imported'), 'good'); return loadFromJson(json); }).catch(() => toast(t('s.importError'), 'bad')); }} /></label>
        {inGame && <button class="btn full danger" onClick={() => void toMenu()}>{t('s.mainMenu')}</button>}
      </div>}
      {tab === 'i' && <div class="card">
        <div class="kv"><span class="k">{t('s.version')}</span><span>v{__APP_VERSION__}</span></div>
        <div class="kv"><span class="k">{t('s.build')}</span><span>{__BUILD_HASH__} · {__BUILD_DATE__.slice(0, 16).replace('T', ' ')}</span></div>
        <div class="kv"><span class="k">{t('s.backendNow')}</span><span>{g?.engine.backend.toUpperCase()}</span></div>
        <div class="kv"><span class="k">{t('s.sw')}</span><span>{sw?.controlled ? t('s.swOk') : t('s.swNo')}</span></div>
        <button class="btn full" style={{ marginTop: '8px' }} onClick={() => void navigator.serviceWorker?.getRegistration().then((r) => r?.update()).then(() => toast(t('upd.none'), 'info'))}>{t('s.checkUpdate')}</button>
        <p class="t2" style={{ marginTop: '10px' }}>{t('s.credits')}</p>
      </div>}
    </div>
  );
}
