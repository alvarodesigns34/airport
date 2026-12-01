import { describe, it, expect } from 'vitest';
import { es } from '../src/i18n/es';
import { en } from '../src/i18n/en';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const placeholders = (s: string) => (s.match(/\{[a-z]+\}/gi) ?? []).sort().join(',');
describe('i18n', () => {
  it('es y en tienen las mismas claves y marcadores', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
    for (const k of Object.keys(es) as Array<keyof typeof es>) expect(placeholders(en[k]), k).toBe(placeholders(es[k]));
  });
  it('toda clave literal usada en la simulación existe', () => {
    const files: string[] = [];
    const walk = (p: string) => { for (const f of readdirSync(p)) { const q = join(p, f); if (statSync(q).isDirectory()) walk(q); else if (q.endsWith('.ts')) files.push(q); } };
    walk('src/sim');
    const keys = new Set<string>();
    for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/'((?:n|ev|cause|r|rv|w|fest)\.[a-zA-Z]+)'/g)) keys.add(m[1]!);
    for (const k of keys) expect(es, k).toHaveProperty([k]);
  });
});
