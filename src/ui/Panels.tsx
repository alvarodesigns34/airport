import { useState } from 'preact/hooks';
import { fmtMoney, fmtMoneyShort, fmtNum, t, type Key } from '../i18n';
import { AIRCRAFT } from '../sim/data/aircraft';
import { AIRLINE_BY_ID } from '../sim/data/airlines';
import { BUILDINGS, INFRA, MODULES, STAND_COST, type BuildingKind, type InfraId, type TerminalModule } from '../sim/data/buildings';
import { SCENARIOS } from '../sim/data/scenarios';
import type { UiState } from '../sim/uistate';
import type { SpecId, StaffRole } from '../sim/types';
import { cmd, session } from '../game/session';
import { IcDemolish, IcRedo, IcRotate, IcStand, IcTaxiway, IcTerminal, IcUndo } from './Icons';
import { Settings } from './Settings';
import { Portrait, lookFromSeed } from './Characters';
import { ACHIEVEMENTS } from '../sim/systems/achievements';
import { ui, useStore, type BuildTool } from './store';

function Panel({ title, children }: { title: string; children: preact.ComponentChildren }) {
  return (
    <div class="panel">
      <div class="ph"><h2>{title}</h2><button class="x" onClick={() => ui.set({ panel: null, mode: 'play', tool: null })}>×</button></div>
      <div class="pb">{children}</div>
    </div>
  );
}

const lm = (s: UiState) => SCENARIOS[s.scenario].landCost;

function BuildPanel({ s }: { s: UiState }) {
  const u = useStore(ui);
  const [tab, setTab] = useState<'tw' | 'st' | 'bd' | 'in'>('tw');
  const pick = (tool: BuildTool) => ui.set({ tool, mode: 'build' });
  const is = (tool: BuildTool) => JSON.stringify(u.tool) === JSON.stringify(tool);
  return (
    <Panel title={t('b.title')}>
      <div class="tabs">
        {([['tw', 'b.taxiway'], ['st', 'b.stand'], ['bd', 'b.buildings'], ['in', 'b.infra']] as const).map(([k, l]) => <button key={k} class={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t(l)}</button>)}
      </div>
      {tab === 'tw' && <>
        <button class={`tile ${is({ kind: 'taxiway' }) ? 'on' : ''}`} onClick={() => pick({ kind: 'taxiway' })}><span class="ic"><IcTaxiway /></span><span class="grow"><div class="t1">{t('b.taxiway')}</div><div class="t2">{t('b.drawHint')}</div></span><span class="price">{fmtMoney(70 * lm(s))}/m</span></button>
        <button class={`tile ${is({ kind: 'demolish' }) ? 'on' : ''}`} onClick={() => pick({ kind: 'demolish' })}><span class="ic"><IcDemolish /></span><span class="grow"><div class="t1">{t('b.demolish')}</div><div class="t2">{t('b.demolishHint')}</div></span></button>
      </>}
      {tab === 'st' && ([1, 2, 3, 4] as const).map((sz) => {
        const locked = sz >= 3 && s.phase < sz;
        return <button key={sz} disabled={locked} class={`tile ${is({ kind: 'stand', size: sz }) ? 'on' : ''}`} onClick={() => pick({ kind: 'stand', size: sz })}><span class="ic"><IcStand /></span><span class="grow"><div class="t1">{t('b.stand')} {['S', 'M', 'L', 'XL'][sz - 1]}</div><div class="t2">{locked ? t('g.locked', { p: sz }) : t(`b.size.${sz}` as Key)}</div></span><span class="price">{fmtMoneyShort(STAND_COST[sz] * lm(s))}</span></button>;
      })}
      {tab === 'bd' && (Object.keys(BUILDINGS) as BuildingKind[]).map((k) => {
        const def = BUILDINGS[k]; const locked = def.phase > s.phase; const spec = def.spec && s.spec.primary !== def.spec && s.spec.secondary !== def.spec;
        return <button key={k} disabled={locked || !!spec} class={`tile ${is({ kind: 'building', building: k }) ? 'on' : ''}`} onClick={() => pick({ kind: 'building', building: k })}><span class="ic"><IcTerminal /></span><span class="grow"><div class="t1">{t(`bk.${k}` as Key)}</div><div class="t2">{locked ? t('g.locked', { p: def.phase }) : spec ? t('why.spec') : t(`bkd.${k}` as Key)}</div></span><span class="price">{fmtMoneyShort(def.cost * lm(s))}</span></button>;
      })}
      {tab === 'in' && (Object.keys(INFRA) as InfraId[]).map((k) => {
        const def = INFRA[k]; const owned = !!s.infra[k]; const locked = def.phase > s.phase;
        // Mismo cálculo que la simulación: pistas y obras de pista pagan el coste del suelo del escenario.
        const cost = Math.round(def.cost * (k.startsWith('runway') || k === 'second_runway' ? lm(s) : 1));
        return <div key={k} class="card"><div class="row"><div class="grow"><div class="t1">{t(`inf.${k}` as Key)}</div><div class="t2">{t(`infd.${k}` as Key)}</div></div>
          {owned ? <span style={{ color: 'var(--green)' }}>{t('g.owned')}</span> : <button class="btn small primary" disabled={locked || s.money < cost} onClick={() => void cmd({ t: 'build', cmd: { t: 'infra', id: k } })}>{locked ? t('g.locked', { p: def.phase }) : fmtMoneyShort(cost)}</button>}</div></div>;
      })}
    </Panel>
  );
}

export function BuildBar({ s }: { s: UiState }) {
  const u = useStore(ui);
  if (u.mode !== 'build') return null;
  const hint = !u.tool ? t('b.placeHint') : u.tool.kind === 'taxiway' ? t('b.drawHint') : u.tool.kind === 'demolish' ? t('b.demolishHint') : t('b.placeHint');
  return (
    <div class="buildbar">
      <button class="btn small" disabled={!s.canUndo} onClick={() => void cmd({ t: 'undo' })} aria-label={t('b.undo')}><IcUndo />{t('b.undo')}</button>
      <button class="btn small" disabled={!s.canRedo} onClick={() => void cmd({ t: 'redo' })} aria-label={t('b.redo')}><IcRedo /></button>
      {u.tool?.kind === 'building' && <button class="btn small" onClick={() => ui.set({ rot: (u.rot + Math.PI / 2) % (Math.PI * 2) })}><IcRotate />{t('b.rotate')}</button>}
      <span class="hint">{hint}</span>
      {u.preview && <span class={`cost ${u.preview.ok ? 'ok' : 'bad'}`}>{fmtMoneyShort(u.preview.cost)}{!u.preview.ok && u.preview.reason ? ` · ${t(`why.${u.preview.reason}` as Key)}` : ''}</span>}
      <button class="btn small primary" onClick={() => ui.set({ mode: 'play', tool: null, panel: null, preview: null })}>{t('g.ok')}</button>
    </div>
  );
}

function TerminalPanel({ s }: { s: UiState }) {
  const m = s.terminal;
  const Q = ({ k, v, max }: { k: Key; v: number; max: number }) => <div class="row"><span class="grow t2">{t(k)}</span><div class="bar2"><i style={{ width: `${Math.min(100, v / Math.max(1, max) * 100)}%`, background: v > max * 0.8 ? 'var(--red)' : 'var(--cyan)' }} /></div><span class="num" style={{ width: '54px', textAlign: 'right' }}>{fmtNum(v)}</span></div>;
  return (
    <Panel title={t('p.terminal')}>
      <div class="sec">{t('p.queues')}</div>
      <div class="card">
        <Q k="p.checkinQ" v={m.checkinQ} max={80} />
        {s.phase >= 2 && <Q k="p.securityQ" v={m.securityQ} max={80} />}
        <Q k="p.lounge" v={m.lounge} max={m.seats} />
        <div class="kv"><span class="k">{t('p.seats')}</span><span>{fmtNum(m.seats)}</span></div>
        <div class="kv"><span class="k">{t('p.clean')}</span><span>{Math.round(m.cleanliness * 100)}%</span></div>
      </div>
      {(Object.keys(MODULES) as TerminalModule[]).map((k) => {
        const def = MODULES[k]; const locked = def.phase > s.phase;
        return <div key={k} class="card"><div class="row">
          <div class="grow"><div class="t1">{t(`mod.${k}` as Key)}</div><div class="t2">{locked ? t('g.locked', { p: def.phase }) : `${fmtMoneyShort(def.cost)} · ${fmtMoneyShort(def.upkeep)}/d`}</div></div>
          <div class="stepper"><button disabled={locked || m.modules[k] <= 0} onClick={() => void cmd({ t: 'build', cmd: { t: 'module', module: k, delta: -1 } })}>−</button><span class="v">{m.modules[k]}</span><button disabled={locked || s.money < def.cost} onClick={() => void cmd({ t: 'build', cmd: { t: 'module', module: k, delta: 1 } })}>+</button></div>
        </div></div>;
      })}
    </Panel>
  );
}

function AirlinesPanel({ s }: { s: UiState }) {
  const offers = s.contracts.filter((c) => !c.accepted); const active = s.contracts.filter((c) => c.accepted);
  const C = ({ c }: { c: (typeof s.contracts)[number] }) => {
    const al = AIRLINE_BY_ID[c.airline]!;
    return <div class="card" style={{ borderLeft: `4px solid ${al.livery.tail}` }}>
      <div class="row"><div class="grow"><div class="t1">{al.name}</div><div class="t2">{t(`fam.${c.fam}` as Key)} · {t('c.perDay', { n: c.perDay })} · {t('c.fee', { p: Math.round(c.feeMult * 100) })} · {c.days < 0 ? t('c.indef') : t('c.days', { d: c.days })}</div><div class="t2">{t(c.reason as Key)} · {t('c.minStand', { s: ['S', 'M', 'L', 'XL'][c.minStand - 1]! })} · {AIRCRAFT[c.fam].seats} pax</div></div></div>
      {c.accepted && c.airline !== 'aeroclub' && <div class="actions"><button class="btn small danger" onClick={() => void cmd({ t: 'cancelContract', id: c.id })}>{t('c.cancel')}</button></div>}
      {!c.accepted && <div class="actions"><button class="btn small primary" onClick={() => void cmd({ t: 'acceptContract', id: c.id })}>{t('c.accept')}</button><button class="btn small" onClick={() => void cmd({ t: 'declineContract', id: c.id })}>{t('c.decline')}</button><span class="t2" style={{ alignSelf: 'center' }}>{t('c.expires', { d: Math.max(0, c.offerExpires - s.day) })}</span></div>}
    </div>;
  };
  return (
    <Panel title={t('c.title')}>
      <div class="card"><div class="row"><span class="grow"><div class="t1">{t('c.capacity')}</div><div class="t2">{t('c.capacityD', { m: s.capacity.sep })}</div></span><span class="num" style={{ fontWeight: 800 }}>{s.capacity.used}/{s.capacity.slots}</span></div><div class="bar2"><i style={{ width: `${Math.min(100, s.capacity.used / Math.max(1, s.capacity.slots) * 100)}%`, background: s.capacity.used > s.capacity.slots * 0.9 ? 'var(--amber)' : 'var(--cyan)' }} /></div></div>
      <div class="sec">{t('c.offers')}</div>
      {offers.length ? offers.map((c) => <C key={c.id} c={c} />) : <div class="t2">{t('c.none')}</div>}
      <div class="sec">{t('c.active')}</div>
      {active.map((c) => <C key={c.id} c={c} />)}
      <div class="sec">{t('c.sat')}</div>
      {s.airlines.filter((a) => a.active).map((a) => <div class="row" key={a.id}><span class="grow">{AIRLINE_BY_ID[a.id]!.name}</span><div class="bar2"><i style={{ width: `${a.sat}%`, background: a.sat < 30 ? 'var(--red)' : a.sat < 55 ? 'var(--amber)' : 'var(--green)' }} /></div><span class="num" style={{ width: '40px', textAlign: 'right' }}>{a.sat}</span></div>)}
      <div class="sec">{t('c.rival', { name: s.rival.name })}</div>
      <div class="card"><div class="kv"><span class="k">{t('c.share', { p: Math.round(s.rival.share * 100) })}</span><span>{t(s.rival.lastMove || 'rv.hold' as Key)}</span></div></div>
    </Panel>
  );
}

function StaffPanel({ s }: { s: UiState }) {
  const [skill, setSkill] = useState(3);
  const roles: StaffRole[] = ['tower', 'ground', 'ramp', 'commercial'];
  const minPhase: Record<StaffRole, number> = { ramp: 2, tower: 2, ground: 2, commercial: 3 };
  const P = <K extends keyof UiState['policy']>({ k, opts }: { k: K; opts: Array<UiState['policy'][K]> }) => (
    <div class="card"><div class="t2" style={{ marginBottom: '6px' }}>{t(`pol.${k}` as Key)}</div><div class="seg">{opts.map((o) => <button key={o} class={s.policy[k] === o ? 'on' : ''} onClick={() => void cmd({ t: 'policy', policy: { [k]: o } })}>{t(`pol.${o}` as Key)}</button>)}</div></div>
  );
  return (
    <Panel title={t('p.staff')}>
      <div class="sec">{t('p.hire')} · {t('p.skill')} {skill}</div>
      <div class="seg" style={{ marginBottom: '8px' }}>{[1, 2, 3, 4, 5].map((k) => <button key={k} class={skill === k ? 'on' : ''} onClick={() => setSkill(k)}>{'★'.repeat(k)}</button>)}</div>
      {roles.map((r) => <div key={r} class="card"><div class="row"><div class="grow"><div class="t1">{t(`role.${r}` as Key)}</div><div class="t2">{s.phase < minPhase[r] ? t('g.locked', { p: minPhase[r] }) : t(`roled.${r}` as Key)}</div></div><button class="btn small primary" disabled={s.phase < minPhase[r]} onClick={() => void cmd({ t: 'hire', role: r, skill })}>{t('p.hire')}</button></div></div>)}
      {s.staff.length > 0 && <div class="sec">{t('p.staff')}</div>}
      {s.staff.map((p) => <div key={p.id} class="card"><div class="row"><Portrait look={lookFromSeed(p.id * 31 + p.skill, p.role)} size={52} mood={p.morale < 0.4 ? 'worried' : 'happy'} /><div class="grow"><div class="t1">{p.name} · {'★'.repeat(p.skill)}</div><div class="t2">{t(`role.${p.role}` as Key)} · {fmtMoneyShort(p.salary)}/d · {t('p.morale')} {Math.round(p.morale * 100)}%</div></div><button class="btn small danger" onClick={() => void cmd({ t: 'fire', id: p.id })}>{t('p.fire')}</button></div></div>)}
      <div class="sec">{t('p.policies')}</div>
      <P k="separation" opts={['safe', 'balanced', 'tight']} />
      <P k="priority" opts={['punctuality', 'fuel', 'noise']} />
      <P k="standPref" opts={['nearest', 'airline', 'exact']} />
      <P k="rampPriority" opts={['punctuality', 'cost']} />
    </Panel>
  );
}

function FinancePanel({ s }: { s: UiState }) {
  const inc = Object.entries(s.ledger.income).sort((a, b) => b[1] - a[1]);
  const exp = Object.entries(s.ledger.expense).sort((a, b) => b[1] - a[1]);
  const ti = inc.reduce((a, [, v]) => a + v, 0), te = exp.reduce((a, [, v]) => a + v, 0);
  const F = ({ k, f, step }: { k: Key; f: 'landing' | 'pax' | 'parking'; step: number }) => <div class="row"><span class="grow">{t(k)}</span><div class="stepper"><button onClick={() => void cmd({ t: 'fees', fees: { [f]: Math.max(0, s.fees[f] - step) } })}>−</button><span class="v">{s.fees[f]}</span><button onClick={() => void cmd({ t: 'fees', fees: { [f]: s.fees[f] + step } })}>+</button></div></div>;
  const hist = s.history.slice(-10); const maxV = Math.max(1, ...hist.map((h) => Math.max(h.income, h.expense)));
  return (
    <Panel title={t('p.finance')}>
      <div class="sec">{t('p.today')}</div>
      <div class="card">
        {inc.map(([k, v]) => <div class="kv" key={k}><span class="k">{t(`cat.${k}` as Key)}</span><span style={{ color: 'var(--green)' }}>+{fmtMoney(v)}</span></div>)}
        {exp.map(([k, v]) => <div class="kv" key={k}><span class="k">{t(`cat.${k}` as Key)}</span><span style={{ color: 'var(--red)' }}>−{fmtMoney(v)}</span></div>)}
        <div class="kv" style={{ borderTop: '1px solid var(--line)', marginTop: '4px', paddingTop: '8px' }}><span class="k">{t('p.balance')}</span><span style={{ fontWeight: 800 }}>{fmtMoney(ti - te)}</span></div>
        <div class="kv"><span class="k">{t('p.upkeep')}</span><span>{fmtMoney(s.upkeep)}</span></div>
      </div>
      {hist.length > 0 && <><div class="sec">{t('p.history')}</div><div class="card"><svg class="spark" viewBox={`0 0 ${hist.length * 20} 60`} preserveAspectRatio="none">
        {hist.map((h, i) => <g key={i}><rect x={i * 20 + 3} y={60 - h.income / maxV * 58} width="6" height={h.income / maxV * 58} fill="var(--green)" /><rect x={i * 20 + 10} y={60 - h.expense / maxV * 58} width="6" height={h.expense / maxV * 58} fill="var(--red)" /></g>)}
      </svg></div></>}
      <div class="sec">{t('p.fees')}</div>
      <div class="card"><F k="p.feeLanding" f="landing" step={1} /><F k="p.feePax" f="pax" step={1} /><F k="p.feeParking" f="parking" step={5} /></div>
      <div class="sec">{t('p.loans')}</div>
      <div class="card">
        <div class="seg">{([0, 1, 2] as const).map((k) => <button key={k} onClick={() => void cmd({ t: 'loan', size: k })}>{t('p.loan', { a: fmtMoneyShort([250000, 1000000, 4000000][k]!) })}</button>)}</div>
        {s.loans.map((l) => <div class="row" key={l.id}><span class="grow">{fmtMoneyShort(l.amount)} · {(l.rate * 100).toFixed(1)}% · {l.daysLeft} d</span><button class="btn small" onClick={() => void cmd({ t: 'repay', id: l.id })}>{t('p.repay')}</button></div>)}
      </div>
    </Panel>
  );
}

function LayersPanel() {
  const u = useStore(ui);
  const layers = ['none', 'congestion', 'flow', 'satisfaction', 'noise', 'profit'] as const;
  return <Panel title={t('p.layers')}>{layers.map((l) => <button key={l} class={`tile ${u.layer === l ? 'on' : ''}`} onClick={() => { ui.set({ layer: l }); session.game?.world?.setLayer(l); }}><span class="grow t1">{t(`layer.${l}` as Key)}</span></button>)}</Panel>;
}

function SpecPanel({ s }: { s: UiState }) {
  const specs: SpecId[] = ['hub', 'cargo', 'lowcost', 'premium', 'green'];
  return <Panel title={t('p.spec')}>{specs.map((k) => {
    const chosen = s.spec.primary === k || s.spec.secondary === k;
    const slot = s.spec.primary ? 'secondary' : 'primary';
    const can = !chosen && (slot === 'primary' ? s.phase >= 3 : s.phase >= 5);
    return <div class="card" key={k}><div class="row"><div class="grow"><div class="t1">{t(`spec.${k}` as Key)}</div><div class="t2">{t(`specd.${k}` as Key)}</div></div>
      {chosen ? <span style={{ color: 'var(--green)' }}>{t('spec.chosen')}</span> : <button class="btn small primary" disabled={!can} onClick={() => void cmd({ t: 'spec', spec: k, slot })}>{can ? t('spec.choose') : t('spec.locked')}</button>}</div></div>;
  })}</Panel>;
}

function AchievementsPanel({ s }: { s: UiState }) {
  const got = ACHIEVEMENTS.filter((a) => s.achievements.includes(a.id)).length;
  const medal = ['#CD7F32', '#C9D1DB', '#FFC83D'];
  return <Panel title={t('ach.panel')}>
    <div class="t2" style={{ margin: '2px 4px 10px' }}>{t('ach.progress', { n: got, t: ACHIEVEMENTS.length })}</div>
    <div class="achgrid">{ACHIEVEMENTS.map((a) => { const on = s.achievements.includes(a.id); return (
      <div key={a.id} class={`ach ${on ? 'on' : ''}`}>
        <div class="medal" style={{ background: on ? medal[a.tier - 1] : '#2E3A66' }}>{on ? '★' : '?'}</div>
        <div class="t1">{t(`ach.${a.id}` as Key)}</div><div class="t2">{t(`achd.${a.id}` as Key)}</div>
        {a.reward > 0 && <div class="price">+{fmtMoneyShort(a.reward)}</div>}
      </div>); })}</div>
  </Panel>;
}

export function Panels({ s }: { s: UiState }) {
  const u = useStore(ui);
  switch (u.panel) {
    case 'build': return <BuildPanel s={s} />;
    case 'terminal': return <TerminalPanel s={s} />;
    case 'airlines': return <AirlinesPanel s={s} />;
    case 'staff': return <StaffPanel s={s} />;
    case 'finance': return <FinancePanel s={s} />;
    case 'layers': return <LayersPanel />;
    case 'spec': return <SpecPanel s={s} />;
    case 'achievements': return <AchievementsPanel s={s} />;
    case 'settings': return <Panel title={t('s.title')}><Settings inGame /></Panel>;
    default: return null;
  }
}
