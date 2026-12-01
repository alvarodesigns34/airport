export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2;
/** Diferencia angular normalizada a (-PI, PI]. */
export function angDiff(a: number, b: number): number { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d <= -Math.PI) d += TAU; return d; }
export function lerpAngle(a: number, b: number, t: number): number { return a + angDiff(a, b) * t; }
export const dist2 = (ax: number, az: number, bx: number, bz: number): number => { const dx = bx - ax, dz = bz - az; return dx * dx + dz * dz; };
export const dist = (ax: number, az: number, bx: number, bz: number): number => Math.sqrt(dist2(ax, az, bx, bz));
/** Rumbo (rad) del vector (dx,dz) en el plano XZ; 0 = +Z, crece hacia +X. */
export const headingOf = (dx: number, dz: number): number => Math.atan2(dx, dz);
export const fmtMoney = (v: number, locale: string): string => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v);
