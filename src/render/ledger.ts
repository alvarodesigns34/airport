/**
 * Contabilidad propia de memoria (Safari no expone performance.memory).
 * Cada recurso GPU creado se registra con su tamaño estimado en bytes.
 */
import type { BufferGeometry, Texture } from 'three';

class MemoryLedger {
  private items = new Map<string, number>();
  private created = 0;
  add(key: string, bytes: number): void { this.items.set(key, (this.items.get(key) ?? 0) + bytes); this.created++; }
  set(key: string, bytes: number): void { this.items.set(key, bytes); }
  remove(key: string): void { this.items.delete(key); }
  geometry(key: string, g: BufferGeometry): void {
    let b = 0;
    for (const name of Object.keys(g.attributes)) { const a = g.attributes[name]!; b += (a.array as ArrayLike<number> & { byteLength: number }).byteLength; }
    if (g.index) b += (g.index.array as unknown as { byteLength: number }).byteLength;
    this.set(`geo:${key}`, b);
  }
  texture(key: string, t: Texture, w: number, h: number, bpp = 4, mips = true): void { void t; this.set(`tex:${key}`, w * h * bpp * (mips ? 1.34 : 1)); this.created++; }
  total(prefix = ''): number { let s = 0; for (const [k, v] of this.items) if (k.startsWith(prefix)) s += v; return s; }
  breakdown(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, v] of this.items) { const cat = k.split(':')[0]!; out[cat] = (out[cat] ?? 0) + v; }
    return out;
  }
  get creations(): number { return this.created; }
}

export const ledger = new MemoryLedger();
