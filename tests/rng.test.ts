import { describe, it, expect } from 'vitest';
import { Rng, hashString } from '../src/core/rng';

describe('Rng', () => {
  it('es determinista con la misma semilla', () => {
    const a = new Rng(42), b = new Rng(42);
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });
  it('restaura desde estado serializado', () => {
    const a = new Rng(7); a.next(); a.next();
    const b = new Rng(a.s);
    expect(b.next()).toBe(a.next());
  });
  it('produce valores en [0,1)', () => {
    const r = new Rng(1);
    for (let i = 0; i < 10000; i++) { const v = r.next(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
  it('hash estable', () => { expect(hashString('holdline')).toBe(hashString('holdline')); });
});
