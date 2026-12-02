import { useEffect, useState } from 'preact/hooks';
import { t, type Key } from '../i18n';
import type { SimEvent } from '../sim/ctx';
import { session } from '../game/session';
import { isDemo } from '../game/flow';
import { CHARACTERS, Portrait, type CharId, type Mood } from './Characters';
import type { UiState } from '../sim/uistate';
import { ui, useStore } from './store';

interface Line { id: number; who: CharId; mood: Mood; text: string; ttl: number }
let nextId = 1;
const queue: Line[] = [];
const subs = new Set<() => void>();
export function say(who: CharId, mood: Mood, text: string, ttl = 6500): void {
  if (queue.some((l) => l.text === text)) return;
  queue.push({ id: nextId++, who, mood, text, ttl }); if (queue.length > 3) queue.shift();
  for (const s of subs) s();
}

/** Reacciones de los personajes a lo que pasa en la simulación. */
export function advisorReact(events: SimEvent[], s: UiState | null): void {
  if (isDemo()) return;
  for (const e of events) {
    const f = s?.flights.find((x) => x.id === e.id);
    if (e.k === 'goaround' && f) say('marga', 'worried', t(e.s === 'noClearance' ? 'adv.gaNoClear' : 'adv.gaBusy', { cs: f.cs }));
    else if (e.k === 'objective') say('marga', 'wow', t('adv.objective'), 4500);
    else if (e.k === 'phase') say('marga', 'wow', t('adv.phase', { p: e.v ?? 2 }), 8000);
    else if (e.k === 'diverted' && f) say('marga', 'worried', t('adv.diverted', { cs: f.cs }));
    else if (e.k === 'event' && e.s === 'strike') say('tito', 'worried', t('adv.strike'));
    else if (e.k === 'event' && (e.s === 'festival' || e.s === 'vip')) say('nadia', 'happy', t('adv.festival'));
    else if (e.k === 'ready' && f && (s?.phase ?? 1) <= 1) say('tito', 'talk', t('adv.ready', { cs: f.cs }), 4500);
  }
}

/** Burbuja de diálogo del personaje activo (abajo a la izquierda). */
export function Advisor({ s }: { s: UiState }) {
  const [, force] = useState(0);
  const u = useStore(ui);
  const [hiddenTut, setHiddenTut] = useState<string | null>(null);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  useEffect(() => {
    const i = setInterval(() => { const now = Date.now(); let ch = false; while (queue.length && (queue[0] as Line & { at?: number }).at && now - (queue[0] as Line & { at: number }).at > queue[0]!.ttl) { queue.shift(); ch = true; } if (ch) force((x) => x + 1); }, 500);
    return () => clearInterval(i);
  }, []);
  const offer = s.contracts.find((c) => !c.accepted);
  const tut = s.objectives.find((o) => o.kind === 'tutorial');
  let line: { who: CharId; mood: Mood; text: string; key?: string } | null = null;
  if (queue.length) { const q = queue[0] as Line & { at?: number }; q.at ??= Date.now(); line = q; }
  else if (tut && hiddenTut !== tut.id) line = { who: 'marga', mood: 'talk', text: t(`tut.${tut.id}` as Key), key: tut.id };
  else if (offer && s.mode === 'campaign' && hiddenTut !== `o${offer.id}`) line = { who: 'nadia', mood: 'happy', text: t('adv.offer'), key: `o${offer.id}` };
  // En construcción no tapa la barra de herramientas.
  if (!line || u.mode === 'build' || u.selected >= 0) return null;
  const ch = CHARACTERS[line.who];
  const dismiss = () => { if (queue.length) { queue.shift(); force((x) => x + 1); } else if (line?.key) setHiddenTut(line.key); };
  void session;
  return (
    <div class="advisor" onClick={dismiss} key={line.text}>
      <Portrait look={ch.look} mood={line.mood} size={84} ring={line.mood === 'worried' ? '#FF5B5B' : line.mood === 'wow' ? '#FFC83D' : '#2F9BFF'} />
      <div class="bubble"><div class="who">{ch.name} <span>{t(ch.role as Key)}</span></div><div class="say">{line.text}</div></div>
    </div>
  );
}
