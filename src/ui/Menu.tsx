import { useEffect, useState } from 'preact/hooks';
import { fmtMoneyShort, t, type Key } from '../i18n';
import { SCENARIOS, SCENARIO_ORDER, type ScenarioId } from '../sim/data/scenarios';
import { listSaves, type SaveRecord } from '../platform/save';
import { getSettings } from '../platform/settings';
import { continueGame, newGame } from '../game/flow';
import { Settings } from './Settings';
import { MARGA, NADIA, TITO, Portrait } from './Characters';
import { ScenarioArt } from './ScenarioArt';

export function Menu() {
  const [view, setView] = useState<'main' | 'campaign' | 'sandbox' | 'settings'>('main');
  const [saves, setSaves] = useState<SaveRecord[]>([]);
  const [pick, setPick] = useState<ScenarioId>('valle');
  const [sb, setSb] = useState({ infiniteMoney: false, events: true, phase: 1 });
  const [confirm, setConfirm] = useState<SaveRecord | null>(null);
  useEffect(() => { void listSaves().then(setSaves).catch(() => setSaves([])); }, [view]);
  const unlocked = getSettings().campaignUnlocked;
  const last = saves[0];
  const start = () => newGame(pick, view === 'campaign' ? 'campaign' : 'sandbox', view === 'sandbox' ? sb : undefined);
  return (
    <div class="menu">
      <div class="left">
        <div class="hl"><span /><span /><span class="d" /></div>
        <div class="logo">HOLDLINE</div>
        <div class="logo-sub">{t('app.sub')}</div>
        {view === 'main' && <>
          {last && <button class="mbtn primary" onClick={() => void continueGame(last.slot as 'campaign' | 'sandbox')}>{t('menu.continue')}<small>{t(`sc.${last.summary.scenario}` as Key)} · {t('hud.day', { d: last.summary.day % 365 + 1 })} · {fmtMoneyShort(last.summary.money)}</small></button>}
          <button class={`mbtn ${last ? '' : 'primary'}`} onClick={() => setView('campaign')}>{t('menu.campaign')}<small>{t('menu.campaignDesc').split('.')[0]}</small></button>
          <button class="mbtn" onClick={() => setView('sandbox')}>{t('menu.sandbox')}<small>{t('menu.sandboxDesc').split('.')[0]}</small></button>
          <button class="mbtn" onClick={() => setView('settings')}>{t('menu.settings')}</button>
        </>}
        {(view === 'campaign' || view === 'sandbox') && <>
          <div class="scen">
            {SCENARIO_ORDER.map((id, i) => {
              const locked = view === 'campaign' && i > unlocked;
              return <button key={id} disabled={locked} class={pick === id ? 'on' : ''} onClick={() => setPick(id)}><ScenarioArt id={id} />{view === 'campaign' && <span class="cstars">{i < unlocked ? '★★★' : locked ? '—' : '☆☆☆'}</span>}<span class="n">{t(`sc.${id}` as Key)}</span><span class="d">{locked ? t('menu.locked') : t(`sc.${id}.d` as Key)}</span></button>;
            })}
          </div>
          <div class="card" style={{ maxWidth: '760px' }}>
            <div class="t2">{t('menu.goal')}: {t('hud.phase', { p: SCENARIOS[pick].goal.phase })} · {SCENARIOS[pick].goal.paxPerDay} pax · {t('hud.rep')} {SCENARIOS[pick].goal.reputation}</div>
            {view === 'campaign' && <div class="t2">{t(`perk.${SCENARIOS[pick].perk}` as Key)}</div>}
            {view === 'sandbox' && <div class="seg" style={{ marginTop: '8px' }}>
              <button class={sb.infiniteMoney ? 'on' : ''} onClick={() => setSb({ ...sb, infiniteMoney: !sb.infiniteMoney })}>{t('menu.sbMoney')}</button>
              <button class={sb.events ? 'on' : ''} onClick={() => setSb({ ...sb, events: !sb.events })}>{t('menu.sbEvents')}</button>
              {[1, 2, 3, 4, 5].map((p) => <button key={p} class={sb.phase === p ? 'on' : ''} onClick={() => setSb({ ...sb, phase: p })}>{t('menu.sbPhase')} {p}</button>)}
            </div>}
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button class="mbtn primary" style={{ flex: 1 }} onClick={() => {
              // La ranura de guardado es el modo: avisar antes de sustituir una partida existente.
              const existing = saves.find((s) => s.slot === view);
              if (existing) setConfirm(existing); else void start();
            }}>{t('menu.start')}</button>
            <button class="mbtn" onClick={() => setView('main')}>{t('menu.back')}</button>
          </div>
        </>}
        {view === 'settings' && <div style={{ maxWidth: '480px' }} class="pe"><Settings /><button class="mbtn" style={{ marginTop: '10px' }} onClick={() => setView('main')}>{t('menu.back')}</button></div>}
      </div>
      <div />
      {view === 'main' && <div class="menu-cast"><Portrait look={TITO} mood="happy" size={110} ring="#FF8A1F" /><Portrait look={MARGA} mood="talk" size={150} ring="#2F9BFF" /><Portrait look={NADIA} mood="happy" size={110} ring="#7B5CFF" /></div>}
      {confirm && <div class="modal-bg" onClick={() => setConfirm(null)}><div class="modal" onClick={(e) => e.stopPropagation()}>
        <h2>{t('menu.newGame')}</h2>
        <p class="lead">{t('menu.confirmNew', { sc: t(`sc.${confirm.summary.scenario}` as Key), d: confirm.summary.day % 365 + 1 })}</p>
        <div style={{ display: 'flex', gap: '10px' }}><button class="btn primary" style={{ flex: 1 }} onClick={() => { setConfirm(null); void start(); }}>{t('menu.replace')}</button><button class="btn" onClick={() => setConfirm(null)}>{t('menu.back')}</button></div>
      </div></div>}
      <div class="version">v{__APP_VERSION__} · {__BUILD_HASH__}</div>
    </div>
  );
}
