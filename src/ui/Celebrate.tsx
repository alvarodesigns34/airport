import { useEffect, useState } from 'preact/hooks';
import { getSettings } from '../platform/settings';

interface Burst { id: number; title: string; sub: string; big: boolean }
let id = 1;
const subs = new Set<(b: Burst) => void>();
/** Lanza una celebración: confeti + cartel. `big` para subidas de fase. */
export function celebrate(title: string, sub: string, big = false): void { const b = { id: id++, title, sub, big }; for (const s of subs) s(b); }

const COLORS = ['#FF8A1F', '#2F9BFF', '#3FD17A', '#FFC83D', '#FF5B5B', '#7B5CFF'];

export function Celebrate() {
  const [b, setB] = useState<Burst | null>(null);
  useEffect(() => { const f = (x: Burst) => { setB(x); setTimeout(() => setB((cur) => (cur?.id === x.id ? null : cur)), x.big ? 4200 : 2400); }; subs.add(f); return () => { subs.delete(f); }; }, []);
  if (!b) return null;
  const n = getSettings().reduceMotion ? 0 : b.big ? 90 : 40;
  return (
    <div class="celebrate" key={b.id}>
      {Array.from({ length: n }, (_, i) => {
        const x = (i * 37) % 100, d = 0.9 + ((i * 13) % 10) / 10, delay = ((i * 7) % 10) / 25, rot = (i * 53) % 360;
        return <i key={i} style={{ left: `${x}%`, background: COLORS[i % COLORS.length], animationDuration: `${d + (b.big ? 1.2 : 0.6)}s`, animationDelay: `${delay}s`, transform: `rotate(${rot}deg)` }} />;
      })}
      <div class={`banner ${b.big ? 'big' : ''}`}><div class="stars">★ ★ ★</div><div class="title">{b.title}</div><div class="sub">{b.sub}</div></div>
    </div>
  );
}
