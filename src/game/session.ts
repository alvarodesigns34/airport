import { t, type Key } from '../i18n';
import type { Command } from '../sim/protocol';
import { ui } from '../ui/store';
import type { Game } from './Game';

/** Sesión global: acceso a la partida desde UI e input, con feedback inmediato. */
export const session: { game: Game | null; slot: string } = { game: null, slot: 'auto' };

let toastId = 1;
export function toast(text: string, level: 'info' | 'good' | 'warn' | 'bad' = 'info', focus?: [number, number], ms = 4200): void {
  const id = toastId++;
  const list = [...ui.get().toast, { id, text, level, focus }].slice(-4);
  ui.set({ toast: list });
  setTimeout(() => ui.set({ toast: ui.get().toast.filter((x) => x.id !== id) }), ms);
}

type Feedback = (ok: boolean, reason?: string) => void;
export const feedbackHooks = new Set<Feedback>();

/** Ejecuta un comando; si falla muestra el motivo traducido. */
export async function cmd(c: Command, quiet = false): Promise<boolean> {
  const g = session.game; if (!g) return false;
  const r = await g.client.command(c);
  for (const h of feedbackHooks) h(r.ok, r.reason);
  if (!r.ok && !quiet) toast(t(`why.${r.reason ?? 'badState'}` as Key), 'warn');
  if (r.ok && r.warn) toast(t(`why.${r.warn}` as Key), 'warn');
  return r.ok;
}
