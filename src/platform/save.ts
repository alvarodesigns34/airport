import type { SaveSummary } from '../sim/protocol';

/**
 * Guardado en IndexedDB: ranuras con resumen, datos comprimidos (gzip con CompressionStream
 * cuando existe) y copia previa para recuperarse de un cierre brusco a mitad de escritura.
 */
const DB = 'holdline'; const STORE = 'saves';
export interface SaveRecord { slot: string; summary: SaveSummary; savedAt: number; format: 'gz' | 'json'; data: ArrayBuffer | string; version: string }

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'slot' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}

async function gzip(s: string): Promise<ArrayBuffer | null> {
  if (typeof CompressionStream === 'undefined') return null;
  const cs = new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'));
  return await new Response(cs).arrayBuffer();
}
async function gunzip(b: ArrayBuffer): Promise<string> {
  const ds = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(ds).text();
}

function tx<T>(db: IDBDatabase, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { const t = db.transaction(STORE, mode); const r = fn(t.objectStore(STORE)); t.oncomplete = () => res(r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
}

export async function writeSave(slot: string, json: string, summary: SaveSummary): Promise<void> {
  const db = await open();
  const gz = await gzip(json);
  const rec: SaveRecord = { slot, summary, savedAt: Date.now(), format: gz ? 'gz' : 'json', data: gz ?? json, version: __APP_VERSION__ };
  // Copia de seguridad de la versión anterior (si la escritura nueva se interrumpe, queda la previa).
  const prev = await tx<SaveRecord | undefined>(db, 'readonly', (s) => s.get(slot) as IDBRequest<SaveRecord | undefined>);
  if (prev) await tx(db, 'readwrite', (s) => s.put({ ...prev, slot: `${slot}.bak` }));
  await tx(db, 'readwrite', (s) => s.put(rec));
  db.close();
}

export async function readSave(slot: string): Promise<{ json: string; summary: SaveSummary } | null> {
  const db = await open();
  const tryRead = async (key: string) => {
    const r = await tx<SaveRecord | undefined>(db, 'readonly', (s) => s.get(key) as IDBRequest<SaveRecord | undefined>);
    if (!r) return null;
    const json = r.format === 'gz' ? await gunzip(r.data as ArrayBuffer) : (r.data as string);
    JSON.parse(json); // valida
    return { json, summary: r.summary };
  };
  try { const a = await tryRead(slot); if (a) { db.close(); return a; } } catch (err) { console.warn('Guardado dañado, usando copia', err); }
  try { const b = await tryRead(`${slot}.bak`); db.close(); return b; } catch { db.close(); return null; }
}

export async function listSaves(): Promise<SaveRecord[]> {
  const db = await open();
  const all = await tx<SaveRecord[]>(db, 'readonly', (s) => s.getAll() as IDBRequest<SaveRecord[]>);
  db.close();
  return all.filter((r) => !r.slot.endsWith('.bak')).sort((a, b) => b.savedAt - a.savedAt);
}

export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}

/** Exporta la partida como archivo descargable (.holdline = JSON comprimido). */
export async function exportSave(json: string, name: string): Promise<void> {
  const gz = await gzip(json);
  const blob = new Blob([gz ?? json], { type: 'application/octet-stream' });
  const file = new File([blob], `${name}.holdline`, { type: 'application/octet-stream' });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch { /* cancelado: se descarga */ } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export async function importFile(f: File): Promise<string> {
  const buf = await f.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 2));
  const json = head[0] === 0x1f && head[1] === 0x8b ? await gunzip(buf) : new TextDecoder().decode(buf);
  const w = JSON.parse(json) as { scenario?: string; layout?: unknown };
  if (!w.scenario || !w.layout) throw new Error('invalid');
  return json;
}
