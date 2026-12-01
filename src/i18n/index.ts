import { es, type Key } from './es';
import { en } from './en';

export type Lang = 'es' | 'en';
const DICTS: Record<Lang, Record<Key, string>> = { es, en };
let lang: Lang = 'es';
const subs = new Set<() => void>();

export function setLang(l: Lang): void { lang = l; document.documentElement.lang = l; for (const s of subs) s(); }
export function getLang(): Lang { return lang; }
export function onLang(fn: () => void): () => void { subs.add(fn); return () => subs.delete(fn); }
export function hasKey(k: string): k is Key { return k in es; }

/** Traduce una clave con interpolación {var}. Los argumentos que son claves se traducen también. */
export function t(key: Key | string, args: Record<string, string | number> = {}): string {
  const d = DICTS[lang];
  let s = (d as Record<string, string>)[key] ?? (es as Record<string, string>)[key] ?? key;
  for (const [k, v] of Object.entries(args)) {
    const val = typeof v === 'string' && hasKey(v) ? (d as Record<string, string>)[v] ?? v : v;
    s = s.replaceAll(`{${k}}`, typeof val === 'number' ? fmtNum(val) : String(val));
  }
  return s;
}

export const locale = (): string => (lang === 'es' ? 'es-ES' : 'en-GB');
export const fmtNum = (v: number): string => new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }).format(v);
export const fmtMoney = (v: number): string => new Intl.NumberFormat(locale(), { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v);
export const fmtMoneyShort = (v: number): string => {
  const a = Math.abs(v); const sgn = v < 0 ? '−' : '';
  if (a >= 1e6) return `${sgn}${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)} M€`;
  if (a >= 1e4) return `${sgn}${Math.round(a / 1e3)} k€`;
  return `${sgn}${fmtNum(a)} €`;
};
export const fmtTime = (gameMin: number): string => { const m = ((Math.floor(gameMin) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export type { Key };
