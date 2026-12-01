import type { World } from './types';
import { SAVE_VERSION } from './world';

type AnyWorld = Record<string, unknown> & { version?: number };

/** Migraciones encadenadas del formato de guardado: vN → vN+1. */
const MIGRATIONS: Record<number, (w: AnyWorld) => AnyWorld> = {
  // 0 → 1: partidas sin versión (prototipos) reciben los campos nuevos con valores por defecto.
  0: (w) => ({ ...w, version: 1, sandbox: w.sandbox ?? { infiniteMoney: false, events: true }, achievements: w.achievements ?? [] }),
};

export function migrate(raw: AnyWorld): World {
  let w = raw;
  let v = typeof w.version === 'number' ? w.version : 0;
  if (v > SAVE_VERSION) throw new Error(`save-from-future:${v}`);
  while (v < SAVE_VERSION) {
    const m = MIGRATIONS[v];
    if (!m) throw new Error(`no-migration:${v}`);
    w = m(w); v = w.version as number;
  }
  return w as unknown as World;
}
