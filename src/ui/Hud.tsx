import { useEffect, useRef, useState } from 'preact/hooks';
import { fmtMoneyShort, fmtNum, fmtTime, t, type Key } from '../i18n';
import { AIRLINE_BY_ID } from '../sim/data/airlines';
import type { UiFlight, UiState } from '../sim/uistate';
import { cmd, session } from '../game/session';
import { startDrag } from '../input/drag';
import { IcAirline, IcMedal, IcBuild, IcFinance, IcLayers, IcPause, IcSettings, IcSpec, IcStaff, IcTerminal, IcWind } from './Icons';
import { ui, useStore, type Panel } from './store';

export function useSim(): UiState | null {
  const [s, setS] = useState<UiState | null>(session.game?.client.ui ?? null);
  useEffect(() => session.game?.client.subscribe(setS), []);
  return s;
}

function Ticker({ value, fmt }: { value: number; fmt: (v: number) => string }) {
  const prev = useRef(value); const [k, setK] = useState(0);
  useEffect(() => { if (fmt(prev.current) !== fmt(value)) setK((x) => x + 1); prev.current = value; }, [value]);
  return <span key={k} class="tick">{fmt(value)}</span>;
}

export function TopBar({ s }: { s: UiState }) {
  const wx = s.weather;
  const front = wx.front !== 'clear' ? t(`wx.${wx.front}` as Key) : '';
  const rep = s.reputation;
  return (
    <div class="topbar">
      <div class="chip"><div><div class="lbl">{t('hud.day', { d: s.day % 365 + 1 })}</div><div class="clock num">{fmtTime(s.t)}</div></div></div>
      <div class="chip"><IcWind deg={(wx.windFrom * 180 / Math.PI) + 180} /><div><div class="lbl">{t('hud.wind')} · {t('hud.runway')} {s.runway.name}</div><div class="val num">{Math.round(wx.windKt)} kt · {Math.round(wx.temp)}°{front ? ` · ${front}` : ''}{wx.vis < 5000 ? ` · ${t('hud.vis')} ${wx.vis < 1000 ? Math.round(wx.vis) + ' m' : (wx.vis / 1000).toFixed(1) + ' km'}` : ''}</div></div></div>
      {s.t < s.runway.closedUntil && <div class="chip" style={{ borderColor: 'var(--red)' }}><div class="val" style={{ color: 'var(--red)' }}>{t('hud.closed')}</div></div>}
      <div class="spacer" />
      {s.streak >= 2 && <div class="chip streak" key={s.streak}><svg class="flame" viewBox="0 0 24 24" width="26" height="26"><path d="M12 2c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z" fill="#FFE14D" stroke="#fff" stroke-width="1.5" stroke-linejoin="round" /></svg><div><div class="lbl">{t('streak.label')}</div><div class="val">x{s.streak}</div></div></div>}
      <div class="chip"><div><div class="lbl">{t('hud.paxDay')}</div><div class="val num"><Ticker value={s.stats.paxDay} fmt={fmtNum} /></div></div></div>
      <div class="chip"><div><div class="lbl">{t('hud.rep')} {Math.round(rep)}</div><div class="repbar"><i style={{ transform: `scaleX(${rep / 100})` }} /></div></div></div>
      <div class={`chip money ${s.money < 0 ? 'neg' : ''}`}><div><div class="lbl">{t('hud.money')}</div><div class="val num"><Ticker value={s.money} fmt={fmtMoneyShort} /></div></div></div>
      <div class="chip"><span class="phase-badge">{t('hud.phase', { p: s.phase })}</span><span style={{ fontWeight: 650 }}>{t(`phase.${s.phase}` as Key)}</span></div>
    </div>
  );
}

const ARR = ['scheduled', 'holdingStack', 'approach', 'goaround', 'landing', 'rollout', 'vacated', 'taxiIn'];
const GND = ['turnaround', 'ready', 'pushback', 'taxiOut'];
const DEP = ['holding', 'lineup', 'takeoff', 'climb'];

function Ring({ v }: { v: number }) {
  const C = 2 * Math.PI * 13;
  return <svg class="ring" viewBox="0 0 34 34"><circle class="bg" cx="17" cy="17" r="13" /><circle class="fg" cx="17" cy="17" r="13" stroke-dasharray={C} stroke-dashoffset={C * (1 - Math.max(0, Math.min(1, v)))} /></svg>;
}

function primaryAction(f: UiFlight): { key: Key; run: () => void; urgent: boolean } | null {
  if ((f.state === 'approach' || f.state === 'holdingStack') && !f.cleared.land) return { key: 'act.land', run: () => void cmd({ t: 'clearLanding', id: f.id }), urgent: f.state === 'approach' && f.dist < 2700 };
  if (f.stand < 0 && f.cleared.land && ['approach', 'landing', 'rollout', 'vacated'].includes(f.state)) return { key: 'act.stand', run: () => ui.set({ selected: f.id, followId: -1 }), urgent: f.state === 'vacated' };
  if (f.state === 'ready') return { key: 'act.taxi', run: () => void cmd({ t: 'clearTaxi', id: f.id }), urgent: true };
  if (f.state === 'holding') return { key: 'act.takeoff', run: () => void cmd({ t: 'clearTakeoff', id: f.id }), urgent: true };
  return null;
}

function Strip({ f, s, sel }: { f: UiFlight; s: UiState; sel: boolean }) {
  const al = AIRLINE_BY_ID[f.airline];
  const act = primaryAction(f);
  const turn = f.state === 'turnaround' ? (f.turn[0] + f.turn[1] * 0.5 + f.turn[2] * 0.5 + f.turn[3]) / 3 : -1;
  const delay = Math.max(0, Math.round(s.t - (ARR.includes(f.state) ? f.sta : f.std)));
  const meta: Array<{ text: string; cls?: string }> = [{ text: t(`st.${f.state}` as Key) }];
  if (f.state === 'approach') meta.push({ text: t('info.dist', { d: (f.dist / 1000).toFixed(1) }), cls: f.dist < 2200 && !f.cleared.land ? 'bad' : f.dist < 2900 && !f.cleared.land ? 'warn' : '' });
  if (f.state === 'scheduled' || f.state === 'holdingStack') meta.push({ text: t('info.eta', { t: fmtTime(f.sta) }) });
  if (GND.includes(f.state) || f.state === 'taxiIn') meta.push({ text: t('info.std', { t: fmtTime(f.std) }) });
  if (f.standName) meta.push({ text: `▣ ${f.standName}` });
  if (delay > 15 && !['done', 'climb'].includes(f.state)) meta.push({ text: t('info.delay', { m: delay }), cls: 'warn' });
  if (f.wait) meta.push({ text: t(f.wait as Key), cls: 'warn' });
  if (f.emergency) meta.push({ text: '⚠', cls: 'bad' });
  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('.act')) return;
    startDrag(e, f.id, () => { ui.set({ selected: f.id }); session.game?.engine.rig.focus(f.x, f.z); });
  };
  return (
    <div class={`strip ${sel ? 'sel' : ''} ${act?.urgent ? 'urgent' : ''}`} onPointerDown={onDown} data-flight={f.id}>
      <div class="bar" style={{ background: al?.livery.tail ?? '#555' }} />
      <div style={{ minWidth: 0 }}>
        <div class="cs">{f.cs} <span style={{ fontSize: '12px', color: 'var(--muted)', fontWeight: 500 }}>{t(`fam.${f.fam}` as Key)}</span></div>
        <div class="meta">{meta.map((m, i) => <span key={i} class={m.cls}>{m.text}</span>)}</div>
      </div>
      {act ? <button class={`act ${act.key === 'act.stand' ? 'ghost' : ''}`} onClick={act.run}>{t(act.key)}</button> : turn >= 0 ? <Ring v={turn} /> : null}
    </div>
  );
}

export function Strips({ s }: { s: UiState }) {
  const u = useStore(ui);
  const groups: Array<[Key, UiFlight[]]> = [
    ['strip.arrivals', s.flights.filter((f) => ARR.includes(f.state) && (f.state !== 'scheduled' || f.sta - s.t < 120)).sort((a, b) => (a.state === 'approach' ? a.dist : 9e9) - (b.state === 'approach' ? b.dist : 9e9) || a.sta - b.sta)],
    ['strip.ground', s.flights.filter((f) => GND.includes(f.state)).sort((a, b) => a.std - b.std)],
    ['strip.departures', s.flights.filter((f) => DEP.includes(f.state) && f.state !== 'climb')],
  ];
  const any = groups.some(([, l]) => l.length);
  const next = s.flights.filter((f) => f.state === 'scheduled').sort((a, b) => a.sta - b.sta)[0];
  return (
    <div class="strips">
      {groups.map(([k, list]) => list.length ? (
        <>
          <div class="strip-sec"><span>{t(k)}</span><span>{list.length}</span></div>
          <div class="strip-list" style={{ maxHeight: k === 'strip.arrivals' ? '42%' : '28%' }}>{list.map((f) => <Strip key={f.id} f={f} s={s} sel={u.selected === f.id} />)}</div>
        </>
      ) : null)}
      {!any && <div class="strip-sec">{next ? t('strip.next', { cs: next.cs, t: fmtTime(next.sta) }) : t('strip.empty')}</div>}
    </div>
  );
}

export function Rail({ s }: { s: UiState }) {
  const u = useStore(ui);
  const items: Array<[Panel, Key, () => preact.JSX.Element, boolean]> = [
    ['build', 'b.title', IcBuild, false], ['terminal', 'p.terminal', IcTerminal, s.terminal.checkinQ > 40],
    ['airlines', 'c.title', IcAirline, s.contracts.some((c) => !c.accepted)], ['staff', 'p.staff', IcStaff, false],
    ['finance', 'p.finance', IcFinance, false], ['layers', 'p.layers', IcLayers, false],
  ];
  if (s.phase >= 3) items.push(['spec', 'p.spec', IcSpec, !s.spec.primary]);
  items.push(['achievements', 'ach.panel', IcMedal, false]);
  items.push(['settings', 's.title', IcSettings, false]);
  const open = (p: Panel) => {
    const next = u.panel === p ? null : p;
    ui.set({ panel: next, mode: next === 'build' ? 'build' : 'play', tool: next === 'build' ? u.tool : null });
  };
  return (
    <div class="rail">
      {items.map(([p, k, Ic, dot]) => (
        <button key={p} class={`rbtn ${u.panel === p ? 'on' : ''}`} onClick={() => open(p)} aria-label={t(k)}>
          <Ic /><span>{t(k).split(' ')[0]}</span>{dot && <span class="dot" />}
        </button>
      ))}
    </div>
  );
}

export function TimeControls() {
  const [speed, setSpeed] = useState(session.game?.client.speed ?? 1);
  useEffect(() => {
    const h = (e: Event) => setSpeed((e as CustomEvent<number>).detail);
    window.addEventListener('holdline-speed', h); return () => window.removeEventListener('holdline-speed', h);
  }, []);
  const set = (v: number) => { session.game?.client.setSpeed(v); setSpeed(v); window.dispatchEvent(new CustomEvent('holdline-speed', { detail: v })); };
  return (
    <div class="time">
      <button class={speed === 0 ? 'on' : ''} onClick={() => set(0)} aria-label={t('hud.pause')}><IcPause /></button>
      {[1, 3, 10].map((v) => <button key={v} class={speed === v ? 'on' : ''} onClick={() => set(v)}>x{v}</button>)}
    </div>
  );
}

export function Objectives({ s }: { s: UiState }) {
  const [collapsed, setCollapsed] = useState(false);
  const tut = s.objectives.find((o) => o.kind === 'tutorial');
  const phase = s.objectives.filter((o) => o.kind === 'phase');
  const daily = s.objectives.find((o) => o.kind === 'daily');
  const u = useStore(ui);
  if (u.mode === 'build' && u.tool) return null;
  return (
    <div class={`objectives ${collapsed ? 'collapsed' : ''}`} onClick={() => setCollapsed(!collapsed)}>
      {tut && collapsed && <div class="obj-now"><span class="k">{t('obj.short')}</span><span class="txt">{t(`obj.${tut.id}` as Key)}</span></div>}
      {!tut && collapsed && <div class="obj-now"><span class="k">{t('obj.title')}</span></div>}
      {!collapsed && <>
        {phase.length > 0 && <div class="sec" style={{ margin: '8px 0 0' }}>{t('obj.phase', { p: s.phase + 1 })}</div>}
        {phase.map((o) => (
          <div class="obj-row" key={o.id}><span>{t(`obj.${o.id}` as Key)}</span><div class={`prog ${o.done ? 'done' : ''}`}><i style={{ transform: `scaleX(${Math.min(1, o.progress / o.target)})` }} /></div><span class="num" style={{ textAlign: 'right' }}>{fmtNum(o.progress)}/{fmtNum(o.target)}</span></div>
        ))}
        {daily && <div class="obj-row"><span>{t('obj.daily')}: {t(`obj.${daily.id}` as Key)}</span><div class={`prog ${daily.done ? 'done' : ''}`}><i style={{ transform: `scaleX(${Math.min(1, daily.progress / Math.max(1, daily.target))})` }} /></div><span class="num" style={{ textAlign: 'right' }}>{fmtNum(daily.progress)}/{fmtNum(daily.target)}</span></div>}
        {s.phaseReady && <button class="advance" onClick={(e) => { e.stopPropagation(); void cmd({ t: 'advancePhase' }); }}>{t('obj.advance', { p: s.phase + 1 })}</button>}
      </>}
    </div>
  );
}

export function Toasts() {
  const u = useStore(ui);
  return <div class="toasts">{u.toast.map((x) => <div key={x.id} class={`toast ${x.level}`} onClick={() => x.focus && session.game?.engine.rig.focus(x.focus[0], x.focus[1], 400)}>{x.text}</div>)}</div>;
}

export function SelectionCard({ s }: { s: UiState }) {
  const u = useStore(ui);
  const f = s.flights.find((x) => x.id === u.selected);
  if (!f || u.mode === 'build') return null;
  const al = AIRLINE_BY_ID[f.airline];
  const act = primaryAction(f);
  const close = () => ui.set({ selected: -1, followId: -1 });
  return (
    <div class="selcard">
      <div class="hd">
        <div style={{ width: '6px', alignSelf: 'stretch', borderRadius: '3px', background: al?.livery.tail }} />
        <div><div class="cs">{f.cs}</div><div class="sub">{al?.name} · {t(`fam.${f.fam}` as Key)} · {t(`st.${f.state}` as Key)}</div></div>
        <button class="x" onClick={close}>×</button>
      </div>
      <div class="sub" style={{ marginTop: '6px' }}>
        {t('info.pax', { n: f.paxIn })} ⇣ · {t('info.pax', { n: f.paxOut })} ⇡ · {t('info.eta', { t: fmtTime(f.sta) })} · {t('info.std', { t: fmtTime(f.std) })}
        {f.ga > 0 && ` · ${t('info.ga', { n: f.ga })}`}{f.tankered && ` · ${t('info.tankered')}`}
      </div>
      {f.state === 'turnaround' && (
        <div class="turnbars">{(['turn.deb', 'turn.svc', 'turn.fuel', 'turn.brd'] as Key[]).map((k, i) => (
          <div key={k}><div class="t">{t(k)}</div><div class={`prog ${f.turn[i]! >= 1 ? 'done' : ''}`}><i style={{ transform: `scaleX(${f.turn[i]})` }} /></div></div>
        ))}</div>
      )}
      {f.wait && <div class="sub" style={{ color: 'var(--amber)', marginTop: '8px' }}>{t(f.wait as Key)}</div>}
      <div class="actions">
        {act && act.key !== 'act.stand' && <button class="btn primary" onClick={act.run}>{t(act.key)}</button>}
        {act?.key === 'act.stand' && <span class="sub" style={{ alignSelf: 'center' }}>{t('act.pickStand')}</span>}
        {f.state === 'approach' && <button class="btn danger" onClick={() => void cmd({ t: 'goAround', id: f.id })}>{t('act.goAround')}</button>}
        {(f.state === 'approach' || f.state === 'holdingStack') && <button class="btn" onClick={() => void cmd({ t: 'divert', id: f.id })}>{t('act.divert')}</button>}
        <button class={`btn ${u.followId === f.id ? 'primary' : ''}`} onClick={() => ui.set({ followId: u.followId === f.id ? -1 : f.id })}>{t('act.follow')}</button>
      </div>
    </div>
  );
}
