import type { Lang } from '../i18n';
import type { Backend } from '../render/Engine';
import type { PresetId } from '../render/quality';

export interface Settings {
  lang: Lang; preset: PresetId | null; backend: Backend; dynres: boolean; showFps: boolean;
  vol: { master: number; music: number; sfx: number; radio: number; ambience: number };
  camSpeed: number; invertTilt: boolean; leftHanded: boolean; inertia: boolean;
  uiScale: number; colorblind: boolean; reduceMotion: boolean; subtitles: boolean;
  campaignUnlocked: number; perks: string[]; calibratedAt: number;
}

const KEY = 'holdline.settings.v1';
export const DEFAULTS: Settings = {
  lang: (navigator.language || 'es').toLowerCase().startsWith('es') ? 'es' : 'en', preset: null, backend: 'auto', dynres: true, showFps: false,
  vol: { master: 0.8, music: 0.5, sfx: 0.8, radio: 0.7, ambience: 0.6 },
  camSpeed: 1, invertTilt: false, leftHanded: false, inertia: true,
  uiScale: 1, colorblind: false, reduceMotion: false, subtitles: true,
  campaignUnlocked: 0, perks: [], calibratedAt: 0,
};

let current: Settings = load();
const subs = new Set<(s: Settings) => void>();

function load(): Settings {
  try { const raw = localStorage.getItem(KEY); if (raw) return { ...DEFAULTS, ...JSON.parse(raw), vol: { ...DEFAULTS.vol, ...(JSON.parse(raw).vol ?? {}) } }; } catch { /* almacenamiento no disponible */ }
  return { ...DEFAULTS, vol: { ...DEFAULTS.vol } };
}
export function getSettings(): Settings { return current; }
export function updateSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch, vol: { ...current.vol, ...(patch.vol ?? {}) } };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* modo privado */ }
  for (const s of subs) s(current);
}
export function onSettings(fn: (s: Settings) => void): () => void { subs.add(fn); return () => subs.delete(fn); }
