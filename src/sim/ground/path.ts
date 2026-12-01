/**
 * Trayectoria suavizada (filetes en esquinas) recorrida por longitud de arco.
 * Serializable: solo arrays de números.
 */
export interface PathData {
  xs: number[]; zs: number[]; cum: number[]; // polilínea densa y longitudes acumuladas
  nodeS: number[]; nodes: number[];          // s de cada nodo del grafo a lo largo de la ruta
  length: number;
}

export function buildSmoothPath(pts: Array<[number, number]>, nodeIds: number[], radius = 22): PathData {
  const xs: number[] = [], zs: number[] = [];
  const nodeS: number[] = [];
  const push = (x: number, z: number) => {
    const n = xs.length;
    if (n > 0 && Math.abs(xs[n - 1]! - x) < 1e-6 && Math.abs(zs[n - 1]! - z) < 1e-6) return;
    xs.push(x); zs.push(z);
  };
  const cornerIdx: number[] = [];
  push(pts[0]![0], pts[0]![1]); cornerIdx.push(0);
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, pz] = pts[i - 1]!, [cx, cz] = pts[i]!, [nx, nz] = pts[i + 1]!;
    const l1 = Math.hypot(cx - px, cz - pz), l2 = Math.hypot(nx - cx, nz - cz);
    const ax = (cx - px) / (l1 || 1), az = (cz - pz) / (l1 || 1), bx = (nx - cx) / (l2 || 1), bz = (nz - cz) / (l2 || 1);
    const cos = ax * bx + az * bz;
    if (cos > 0.999 || l1 < 1 || l2 < 1) { push(cx, cz); cornerIdx.push(xs.length - 1); continue; }
    const r = Math.min(radius, l1 * 0.45, l2 * 0.45);
    const sx = cx - ax * r, sz = cz - az * r, ex = cx + bx * r, ez = cz + bz * r;
    push(sx, sz);
    const steps = 8;
    let mid = -1;
    for (let k = 1; k < steps; k++) {
      const t = k / steps, u = 1 - t;
      push(u * u * sx + 2 * u * t * cx + t * t * ex, u * u * sz + 2 * u * t * cz + t * t * ez);
      if (k === steps / 2) mid = xs.length - 1;
    }
    push(ex, ez);
    cornerIdx.push(mid);
  }
  push(pts[pts.length - 1]![0], pts[pts.length - 1]![1]); cornerIdx.push(xs.length - 1);
  const cum: number[] = [0];
  for (let i = 1; i < xs.length; i++) cum.push(cum[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!));
  for (const ci of cornerIdx) nodeS.push(cum[Math.max(0, ci)]!);
  return { xs, zs, cum, nodeS, nodes: nodeIds.slice(), length: cum[cum.length - 1]! };
}

/** Punto y rumbo a distancia s. `hint` acelera la búsqueda (índice de segmento previo). */
export function samplePath(p: PathData, s: number, out: { x: number; z: number; heading: number; seg: number }, hint = 0): void {
  const n = p.xs.length;
  if (n === 1) { out.x = p.xs[0]!; out.z = p.zs[0]!; out.seg = 0; return; }
  s = Math.max(0, Math.min(p.length, s));
  let i = Math.max(0, Math.min(n - 2, hint));
  while (i > 0 && p.cum[i]! > s) i--;
  while (i < n - 2 && p.cum[i + 1]! < s) i++;
  const l = p.cum[i + 1]! - p.cum[i]!;
  const t = l > 0 ? (s - p.cum[i]!) / l : 0;
  const dx = p.xs[i + 1]! - p.xs[i]!, dz = p.zs[i + 1]! - p.zs[i]!;
  out.x = p.xs[i]! + dx * t; out.z = p.zs[i]! + dz * t; out.seg = i;
  if (l > 1e-6) out.heading = Math.atan2(dx, dz);
}

/** Curvatura aproximada por delante (para limitar velocidad en giros). Devuelve cos del giro. */
export function lookaheadTurn(p: PathData, s: number, ahead: number): number {
  const a = { x: 0, z: 0, heading: 0, seg: 0 }, b = { x: 0, z: 0, heading: 0, seg: 0 };
  samplePath(p, s, a); samplePath(p, s + ahead, b);
  return Math.cos(b.heading - a.heading);
}
