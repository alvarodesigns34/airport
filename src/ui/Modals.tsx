import { useEffect, useState } from 'preact/hooks';
import { fmtMoney, fmtNum, t, type Key } from '../i18n';
import type { UiState } from '../sim/uistate';
import { cmd, session } from '../game/session';
import { applyUpdateSafely } from '../game/flow';
import { getSettings } from '../platform/settings';
import { Store, ui, useStore } from './store';

export function DayReport({ s }: { s: UiState }) {
  const u = useStore(ui);
  if (u.report === null) return null;
  const r = s.history.find((h) => h.day === u.report); if (!r) return null;
  const prev = s.history.find((h) => h.day === r.day - 1);
  const close = () => ui.set({ report: null });
  const net = r.income - r.expense;
  const next = s.objectives.find((o) => o.kind === 'tutorial') ?? s.objectives.find((o) => o.kind === 'phase' && !o.done);
  const d = (a: number, b?: number) => (b === undefined ? '' : a >= b ? ` ▲` : ` ▼`);
  return (
    <div class="modal-bg" onClick={close}>
      <div class="modal" onClick={(e) => e.stopPropagation()}>
        <h2>{t('rep.title', { d: r.day % 365 + 1 })}</h2>
        {r.stars ? <div class="daystars" aria-label={t('rep.stars')}>{[1, 2, 3].map((k) => <span key={k} class={k <= (r.stars ?? 0) ? 'on' : ''} style={{ animationDelay: `${0.15 + k * 0.22}s` }}>★</span>)}</div> : null}
        <p class="lead">{s.rival.lastMove ? `${s.rival.name}: ${t(s.rival.lastMove as Key)}` : ''}</p>
        <div class="stats">
          <div class="stat"><div class="k">{t('rep.pax')}</div><div class="v">{fmtNum(r.pax)}{d(r.pax, prev?.pax)}</div></div>
          <div class="stat"><div class="k">{t('rep.mov')}</div><div class="v">{r.movements}</div></div>
          <div class="stat"><div class="k">{t('rep.otp')}</div><div class="v">{Math.round(r.onTime * 100)}%</div></div>
          <div class="stat"><div class="k">{t('rep.sat')}</div><div class="v">{r.sat}</div></div>
          <div class="stat"><div class="k">{t('rep.rep')}</div><div class="v">{r.rep}{d(r.rep, prev?.rep)}</div></div>
          <div class="stat"><div class="k">{t('rep.ga')}</div><div class="v">{r.goArounds}</div></div>
        </div>
        <div class="kv"><span class="k">{t('p.income')}</span><span style={{ color: 'var(--green)' }}>{fmtMoney(r.income)}</span></div>
        <div class="kv"><span class="k">{t('p.expense')}</span><span style={{ color: 'var(--red)' }}>{fmtMoney(r.expense)}</span></div>
        <div class="kv"><span class="k">{t('rep.result')}</span><span style={{ fontWeight: 800, color: net >= 0 ? 'var(--green)' : 'var(--red)' }}>{fmtMoney(net)}</span></div>
        {next && <div class="card" style={{ marginTop: '12px' }}><div class="t2">{t('rep.hook')}</div><div class="t1">{t(`obj.${next.id}` as Key)}{next.kind === 'phase' ? ` · ${fmtNum(next.progress)}/${fmtNum(next.target)}` : ''}</div></div>}
        <button class="btn primary full" style={{ marginTop: '14px' }} onClick={close}>{t('rep.continue')}</button>
      </div>
    </div>
  );
}

export function EventModal({ s }: { s: UiState }) {
  const [dismissed, setDismissed] = useState<number[]>([]);
  const e = s.events.find((x) => x.options.length && !x.choice && !dismissed.includes(x.id));
  if (!e) return null;
  return (
    <div class="modal-bg">
      <div class="modal">
        <h2>{t(`ev.${e.kind}` as Key, e.causeArgs)}</h2>
        <p class="lead"><b>{t('ev.why')}:</b> {t(e.cause as Key, e.causeArgs)}</p>
        <div class="sec">{t('ev.decide')}</div>
        {e.options.map((o) => <button key={o} class="btn full" style={{ marginBottom: '8px' }} onClick={() => { void cmd({ t: 'eventChoice', id: e.id, choice: o }); setDismissed([...dismissed, e.id]); }}>{t(`opt.${o}` as Key)}</button>)}
      </div>
    </div>
  );
}

export function PhaseCelebration() {
  const [phase, setPhase] = useState<number | null>(null);
  useEffect(() => { const h = (e: Event) => setPhase((e as CustomEvent<number>).detail); window.addEventListener('holdline-phase', h); return () => window.removeEventListener('holdline-phase', h); }, []);
  useEffect(() => {
    if (phase === null) return;
    // Cámara cinemática: barrido orbital lento sobre el aeropuerto.
    const r = session.game?.engine.rig; if (r && !getSettings().reduceMotion) { r.focus(0, 120, 1100); r.tPitch = 0.45; r.tYaw += Math.PI * 0.6; }
  }, [phase]);
  if (phase === null) return null;
  return (
    <div class="modal-bg" onClick={() => setPhase(null)}>
      <div class="modal" style={{ textAlign: 'center' }}>
        <div class="phase-badge" style={{ display: 'inline-block', marginBottom: '10px' }}>{t('hud.phase', { p: phase })}</div>
        <h2>{t(`phase.${phase}` as Key)}</h2>
        <p class="lead">{t('n.phase', { phase })}</p>
        <button class="btn primary" onClick={() => setPhase(null)}>{t('g.ok')}</button>
      </div>
    </div>
  );
}

export function UpdateBanner() {
  const u = useStore(ui);
  if (!u.update) return null;
  return <div class="update-banner"><b>{t('upd.available')}</b><button class="btn small primary" onClick={() => void applyUpdateSafely()}>{t('upd.apply')}</button><button class="btn small" onClick={() => ui.set({ update: null })}>{t('upd.later')}</button></div>;
}

/** Subtítulos de radio: estado global (sobrevive a re-montajes del árbol de UI). */
const radioStore = new Store<{ text: string | null; id: number }>({ text: null, id: 0 });
let radioTimer = 0;
window.addEventListener('holdline-radio', (e) => {
  if (!getSettings().subtitles) return;
  const id = radioStore.get().id + 1;
  radioStore.set({ text: (e as CustomEvent<string>).detail, id });
  clearTimeout(radioTimer); radioTimer = window.setTimeout(() => { if (radioStore.get().id === id) radioStore.set({ text: null }); }, 3200);
});

export function Subtitles() {
  const r = useStore(radioStore);
  return r.text ? <div class="subtitle"><span style={{ color: 'var(--amber)', fontWeight: 700 }}>RADIO · </span>{r.text}</div> : null;
}
