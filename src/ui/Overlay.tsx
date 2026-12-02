import { useEffect, useRef, useState } from 'preact/hooks';
import { fmtMoneyShort, t } from '../i18n';
import { AIRCRAFT } from '../sim/data/aircraft';
import { SPECS } from '../render/procedural/aircraftGeo';
import { cmd, session } from '../game/session';
import { ui, useStore } from './store';

interface Float { id: number; x: number; y: number; z: number; text: string; born: number; color: string }
let floatId = 1;
export const floats: Float[] = [];
export function spawnFloat(x: number, z: number, text: string, color = 'var(--green)', y = 12): void {
  floats.push({ id: floatId++, x, y, z, text, born: performance.now(), color });
  if (floats.length > 24) floats.shift();
}

/** Monedas que vuelan desde un punto de pantalla hasta el contador de caja. */
export function flyCoins(sx: number, sy: number, n = 5): void {
  const target = document.querySelector('.chip.money') as HTMLElement | null; if (!target) return;
  const r = target.getBoundingClientRect(); const tx = r.left + 24, ty = r.top + r.height / 2;
  for (let i = 0; i < n; i++) {
    const el = document.createElement('div'); el.className = 'coin';
    el.style.transform = `translate3d(${sx}px, ${sy}px, 0)`;
    document.getElementById('app')!.appendChild(el);
    const delay = i * 55;
    setTimeout(() => {
      el.style.transition = `transform .75s cubic-bezier(.5,-0.4,.7,1), opacity .2s ${0.65}s`;
      el.style.transform = `translate3d(${tx + (Math.random() - 0.5) * 10}px, ${ty}px, 0) scale(.7)`;
      el.style.opacity = '0';
    }, 30 + delay);
    setTimeout(() => { el.remove(); target.classList.remove('bump'); void target.offsetWidth; target.classList.add('bump'); }, 820 + delay);
  }
}

/** Etiquetas sobre aeronaves y puestos, números flotantes, ficha arrastrada y menú radial. */
export function Overlay() {
  const u = useStore(ui);
  const root = useRef<HTMLDivElement>(null);
  const [radial, setRadial] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const h = (e: Event) => setRadial((e as CustomEvent<{ x: number; y: number }>).detail);
    window.addEventListener('holdline-radial', h); return () => window.removeEventListener('holdline-radial', h);
  }, []);
  useEffect(() => {
    const g = session.game; if (!g) return;
    const pool = new Map<string, HTMLDivElement>();
    const get = (key: string, cls: string) => {
      let el = pool.get(key);
      if (!el) { el = document.createElement('div'); el.className = cls; root.current!.appendChild(el); pool.set(key, el); }
      if (el.className !== cls) el.className = cls;
      return el;
    };
    const hook = () => {
      const s = g.client.ui; const w = g.world; if (!s || !w || !root.current) return;
      const seen = new Set<string>();
      const sel = ui.get().selected; const dragging = ui.get().dragging;
      const camD = g.engine.rig.distance;
      // Etiquetas de aeronaves (siempre las que piden acción; el resto solo de cerca)
      for (const p of w.aircraft.poses) {
        const f = s.flights.find((x) => x.id === p.id); if (!f) continue;
        const need = (f.state === 'approach' && !f.cleared.land) || f.state === 'ready' || f.state === 'holding' || (f.state === 'vacated' && f.stand < 0);
        if (!need && camD > 1400 && f.id !== sel) continue;
        const [sx, sy, vis] = g.engine.project(p.x, p.y + SPECS[p.fam].height * 2 + 4, p.z); if (!vis) continue;
        const key = `a${p.id}`; seen.add(key);
        const el = get(key, `tag pe ${need ? 'need' : ''} ${f.id === sel ? 'sel' : ''}`);
        const txt = f.cs; if (el.textContent !== txt) el.textContent = txt;
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        el.onpointerdown = (e) => { e.stopPropagation(); ui.set({ selected: f.id }); };
      }
      // Puestos: visibles al arrastrar o con un avión seleccionado que necesita puesto
      const fSel = s.flights.find((x) => x.id === (dragging?.id ?? sel));
      const showStands = !!fSel && fSel.stand < 0 && ['holdingStack', 'approach', 'goaround', 'landing', 'rollout', 'vacated'].includes(fSel.state);
      if (showStands) for (const st of s.stands) {
        const [sx, sy, vis] = g.engine.project(st.x, 2, st.z); if (!vis) continue;
        const key = `s${st.id}`; seen.add(key);
        const fits = st.size >= AIRCRAFT[fSel!.fam].standSize;
        const busy = st.busy !== 0 && st.busy !== fSel!.id;
        const el = get(key, `standtag ${busy || !fits ? 'busy' : ''}`);
        el.dataset.stand = String(st.id);
        if (el.textContent !== st.name) el.textContent = st.name;
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        el.onpointerdown = (e) => { e.stopPropagation(); if (!busy && fits) void cmd({ t: 'assignStand', id: fSel!.id, stand: st.id }); };
      }
      // Números flotantes
      const now = performance.now();
      for (const f of floats) {
        const age = (now - f.born) / 1000; if (age > 1.6) continue;
        const [sx, sy, vis] = g.engine.project(f.x, f.y + age * 18, f.z); if (!vis) continue;
        const key = `f${f.id}`; seen.add(key);
        const el = get(key, 'float'); if (el.textContent !== f.text) { el.textContent = f.text; el.style.color = f.color; }
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        el.style.opacity = String(Math.min(1, (1.6 - age) * 2));
      }
      for (const [k, el] of pool) if (!seen.has(k)) { el.remove(); pool.delete(k); }
    };
    g.frameHooks.add(hook);
    return () => { g.frameHooks.delete(hook); for (const el of pool.values()) el.remove(); };
  }, []);
  const s = session.game?.client.ui;
  const fDrag = u.dragging ? s?.flights.find((f) => f.id === u.dragging!.id) : null;
  return (
    <>
      <div class="labels" ref={root} />
      {u.dragging && fDrag && (
        <div class={`ghost-strip ${u.dragging.target ? (u.dragging.ok ? 'ok' : 'bad') : ''}`} style={{ transform: `translate3d(${u.dragging.x + 16}px, ${u.dragging.y - 54}px, 0)` }}>
          {fDrag.cs}{u.dragging.target ? ` → ${u.dragging.target}` : ''}
          <div style={{ fontSize: '11px', fontWeight: 500, color: 'var(--muted)' }}>{t('act.dragHint')}</div>
        </div>
      )}
      {radial && <Radial x={radial.x} y={radial.y} close={() => setRadial(null)} />}
    </>
  );
}

function Radial({ x, y, close }: { x: number; y: number; close: () => void }) {
  const g = session.game; const s = g?.client.ui;
  const ground = g?.engine.groundAt(x, y);
  const near = s && ground ? s.flights.filter((f) => f.state !== 'scheduled' && f.state !== 'holdingStack').sort((a, b) => Math.hypot(a.x - ground.x, a.z - ground.z) - Math.hypot(b.x - ground.x, b.z - ground.z))[0] : undefined;
  const items: Array<[string, () => void]> = [];
  if (near && ground && Math.hypot(near.x - ground.x, near.z - ground.z) < 120) {
    if (near.state === 'approach') items.push([t('act.goAround'), () => void cmd({ t: 'goAround', id: near.id })], [t('act.divert'), () => void cmd({ t: 'divert', id: near.id })]);
    items.push([t('act.follow'), () => ui.set({ selected: near.id, followId: near.id })]);
  }
  items.push([t('b.title'), () => ui.set({ panel: 'build', mode: 'build' })]);
  if (ground) items.push(['⊙', () => g!.engine.rig.focus(ground.x, ground.z)]);
  return (
    <div class="modal-bg" style={{ background: 'transparent' }} onPointerDown={close}>
      <div class="radial" style={{ left: `${x}px`, top: `${y}px` }}>
        {items.map(([label, run], i) => {
          const a = -Math.PI / 2 + (i - (items.length - 1) / 2) * 0.85;
          return <button key={i} style={{ left: `${Math.cos(a) * 92}px`, top: `${Math.sin(a) * 92}px`, animationDelay: `${i * 30}ms` }} onPointerDown={(e) => { e.stopPropagation(); run(); close(); }}>{label}</button>;
        })}
      </div>
    </div>
  );
}

export { fmtMoneyShort };
