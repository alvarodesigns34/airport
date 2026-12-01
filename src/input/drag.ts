import { AIRCRAFT } from '../sim/data/aircraft';
import { projectOnSegment } from '../sim/layout';
import { cmd, session } from '../game/session';
import { ui } from '../ui/store';

export interface DropTarget { kind: 'runway' | 'stand' | 'none'; stand?: number; ok: boolean; label: string }

/** Determina el destino de soltar una aeronave en un punto de pantalla. */
export function resolveTarget(flightId: number, sx: number, sy: number): DropTarget {
  const g = session.game; const s = g?.client.ui; const L = g?.client.layout;
  if (!g || !s || !L) return { kind: 'none', ok: false, label: '' };
  const f = s.flights.find((x) => x.id === flightId); if (!f) return { kind: 'none', ok: false, label: '' };
  // Etiqueta de puesto bajo el dedo
  const el = document.elementFromPoint(sx, sy) as HTMLElement | null;
  const tagStand = el?.closest('[data-stand]')?.getAttribute('data-stand');
  const p = g.engine.groundAt(sx, sy);
  let standId = tagStand ? Number(tagStand) : -1;
  if (standId < 0 && p) {
    let bd = 40;
    for (const st of s.stands) { const d = Math.hypot(st.x - p.x, st.z - p.z); if (d < bd) { bd = d; standId = st.id; } }
  }
  if (standId >= 0) {
    const st = s.stands.find((x) => x.id === standId)!;
    const ok = st.size >= AIRCRAFT[f.fam].standSize && (st.busy === 0 || st.busy === f.id) && ['holdingStack', 'approach', 'goaround', 'landing', 'rollout', 'vacated'].includes(f.state);
    return { kind: 'stand', stand: standId, ok, label: `▣ ${st.name}` };
  }
  if (p) for (const r of L.runways) {
    if (projectOnSegment(p.x, p.z, r.ax, r.az, r.bx, r.bz).d < r.width / 2 + 45) {
      const ok = ((f.state === 'approach' || f.state === 'holdingStack') && !f.cleared.land) || f.state === 'holding' || f.state === 'ready';
      return { kind: 'runway', ok, label: s.runway.name };
    }
  }
  return { kind: 'none', ok: false, label: '' };
}

export async function applyDrop(flightId: number, tg: DropTarget): Promise<void> {
  const f = session.game?.client.ui?.flights.find((x) => x.id === flightId); if (!f) return;
  if (tg.kind === 'stand' && tg.stand !== undefined) await cmd({ t: 'assignStand', id: flightId, stand: tg.stand });
  else if (tg.kind === 'runway') {
    if (f.state === 'holding') await cmd({ t: 'clearTakeoff', id: flightId });
    else if (f.state === 'ready') await cmd({ t: 'clearTaxi', id: flightId });
    else await cmd({ t: 'clearLanding', id: flightId });
  }
}

/** Arrastre de una ficha o una aeronave: arrastrar a pista o puesto; si no se mueve, es un toque. */
export function startDrag(e: PointerEvent, flightId: number, onTap: () => void): void {
  const x0 = e.clientX, y0 = e.clientY; let moved = false;
  const id = e.pointerId;
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) moved = true;
    if (moved) {
      const tg = resolveTarget(flightId, ev.clientX, ev.clientY);
      ui.set({ dragging: { id: flightId, x: ev.clientX, y: ev.clientY, target: tg.label, ok: tg.ok } });
    }
  };
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    if (moved) { const tg = resolveTarget(flightId, ev.clientX, ev.clientY); ui.set({ dragging: null }); if (tg.kind !== 'none') void applyDrop(flightId, tg); }
    else onTap();
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}
