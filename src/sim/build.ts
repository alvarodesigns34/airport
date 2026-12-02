import { BUILDINGS, INFRA, MODULES, STAND_COST, TAXIWAY_COST_PER_M, DEMOLISH_REFUND, type BuildingKind, type InfraId, type TerminalModule } from './data/buildings';
import type { StandSize } from './data/aircraft';
import { SCENARIOS } from './data/scenarios';
import type { Ctx } from './ctx';
import { GRID, obbOverlap, projectOnSegment, segmentOBB, snap, type BuildingL, type Layout, type OBB, type StandL, type TaxiwayL } from './layout';
import { isWater } from './terrain';

export type BuildCmd =
  | { t: 'taxiway'; pts: Array<[number, number]> }
  | { t: 'stand'; x: number; z: number; size: StandSize }
  | { t: 'building'; kind: BuildingKind; x: number; z: number; rot: number }
  | { t: 'demolish'; id: number }
  | { t: 'module'; module: TerminalModule; delta: 1 | -1 }
  | { t: 'infra'; id: InfraId };

export interface Validation { ok: boolean; cost: number; reason?: string; segs?: Array<{ ok: boolean }>; stand?: StandL }

const STAND_DIM: Record<StandSize, [number, number]> = { 1: [16, 16], 2: [32, 34], 3: [40, 46], 4: [72, 76] };
export const standDims = (s: StandSize) => STAND_DIM[s];

function inBounds(ctx: Ctx, x: number, z: number): boolean {
  const b = SCENARIOS[ctx.w.scenario].bounds;
  return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && !isWater(SCENARIOS[ctx.w.scenario].terrain, x, z);
}

function runwayOBBs(L: Layout): OBB[] { return L.runways.map((r) => segmentOBB(r.ax, r.az, r.bx, r.bz, r.width + 60, 30)); }
function buildingOBB(b: { x: number; z: number; w: number; d: number; rot: number }, pad = 0): OBB { return { x: b.x, z: b.z, hw: b.w / 2 + pad, hd: b.d / 2 + pad, rot: b.rot }; }
function standOBB(s: { x: number; z: number; size: StandSize; heading: number }): OBB { const [w, d] = STAND_DIM[s.size]; return { x: s.x, z: s.z, hw: w / 2, hd: d / 2, rot: s.heading }; }

const landMult = (ctx: Ctx) => SCENARIOS[ctx.w.scenario].landCost;

export function validateTaxiway(ctx: Ctx, raw: Array<[number, number]>): Validation {
  const L = ctx.w.layout;
  const pts = raw.map(([x, z]) => [snap(x), snap(z)] as [number, number]).filter((p, i, a) => i === 0 || p[0] !== a[i - 1]![0] || p[1] !== a[i - 1]![1]);
  if (pts.length < 2) return { ok: false, cost: 0, reason: 'tooShort', segs: [] };
  const segs: Array<{ ok: boolean }> = [];
  let len = 0, allOk = true;
  const bOBBs = L.buildings.map((b) => buildingOBB(b, 6));
  const sOBBs = L.stands.map(standOBB);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!;
    const l = Math.hypot(bx - ax, bz - az); len += l;
    let ok = l >= GRID && inBounds(ctx, ax, az) && inBounds(ctx, bx, bz) && inBounds(ctx, (ax + bx) / 2, (az + bz) / 2);
    const o = segmentOBB(ax, az, bx, bz, 18);
    if (ok && bOBBs.some((b) => obbOverlap(o, b))) ok = false;
    // Puede tocar puestos solo por su punto de conexión; no puede atravesar la huella.
    if (ok && sOBBs.some((s) => obbOverlap(segmentOBB(ax, az, bx, bz, 4), { ...s, hw: s.hw * 0.7, hd: s.hd * 0.7 }))) ok = false;
    // Ángulo con pista: solo puede cruzar/tocar la pista de forma casi perpendicular u oblicua (≥ 30º).
    for (const r of L.runways) {
      const rx = r.bx - r.ax, rz = r.bz - r.az; const rl = Math.hypot(rx, rz);
      const cos = Math.abs((rx * (bx - ax) + rz * (bz - az)) / (rl * l));
      const near = Math.min(projectOnSegment(ax, az, r.ax, r.az, r.bx, r.bz).d, projectOnSegment(bx, bz, r.ax, r.az, r.bx, r.bz).d);
      if (cos > 0.87 && near < 120) ok = false;
    }
    segs.push({ ok }); allOk &&= ok;
  }
  const cost = Math.round(len * TAXIWAY_COST_PER_M * landMult(ctx));
  return { ok: allOk && ctx.w.money >= cost, cost, reason: !allOk ? 'blocked' : ctx.w.money < cost ? 'money' : undefined, segs };
}

/** Busca el segmento de rodaje más cercano para conectar un puesto. */
function nearestTaxi(L: Layout, x: number, z: number): { x: number; z: number; d: number; ux: number; uz: number } | null {
  let best: { x: number; z: number; d: number; ux: number; uz: number } | null = null;
  for (const t of L.taxiways) {
    const p = projectOnSegment(x, z, t.ax, t.az, t.bx, t.bz);
    if (!best || p.d < best.d) { const l = Math.hypot(t.bx - t.ax, t.bz - t.az) || 1; best = { x: p.x, z: p.z, d: p.d, ux: (t.bx - t.ax) / l, uz: (t.bz - t.az) / l }; }
  }
  return best;
}

export function validateStand(ctx: Ctx, x0: number, z0: number, size: StandSize): Validation {
  const L = ctx.w.layout;
  const t = nearestTaxi(L, x0, z0);
  const cost = Math.round(STAND_COST[size] * landMult(ctx));
  if (!t || t.d > 110) return { ok: false, cost, reason: 'noTaxiway' };
  // El puesto se orienta perpendicular a la calle de rodaje, con el morro alejándose de ella.
  const [, depth] = STAND_DIM[size];
  let nx = -t.uz, nz = t.ux; if ((x0 - t.x) * nx + (z0 - t.z) * nz < 0) { nx = -nx; nz = -nz; }
  const lx = snap(t.x), lz = snap(t.z);
  const dist = depth / 2 + 18;
  const x = lx + nx * dist, z = lz + nz * dist;
  const heading = Math.atan2(nx, nz);
  const stand: StandL = { id: -1, name: String(L.stands.length + 1), x, z, heading, size, contact: false, lx, lz };
  const o = standOBB(stand);
  let ok = inBounds(ctx, x, z) && Math.abs(lx - t.x) < GRID && Math.abs(lz - t.z) < GRID;
  if (ok && L.stands.some((s) => obbOverlap(o, standOBB(s)))) ok = false;
  if (ok && L.buildings.some((b) => obbOverlap(o, buildingOBB(b, 2)))) ok = false;
  if (ok && runwayOBBs(L).some((r) => obbOverlap(o, r))) ok = false;
  if (ok && L.taxiways.some((tw) => obbOverlap({ ...o, hw: o.hw * 0.8, hd: o.hd * 0.8 }, segmentOBB(tw.ax, tw.az, tw.bx, tw.bz, 12)))) ok = false;
  // Lead-in: no puede cruzar otros puestos
  const terminalNear = L.buildings.some((b) => b.kind === 'terminal' && Math.hypot(b.x - x, b.z - z) < 160);
  stand.contact = terminalNear && size >= 3;
  return { ok: ok && ctx.w.money >= cost, cost, reason: !ok ? 'blocked' : ctx.w.money < cost ? 'money' : undefined, stand };
}

export function validateBuilding(ctx: Ctx, kind: BuildingKind, x0: number, z0: number, rot: number): Validation {
  const L = ctx.w.layout; const def = BUILDINGS[kind];
  const cost = Math.round(def.cost * landMult(ctx));
  if (def.phase > ctx.w.phase) return { ok: false, cost, reason: 'locked' };
  if (def.unique && L.buildings.some((b) => b.kind === kind)) return { ok: false, cost, reason: 'unique' };
  if (def.spec && ctx.w.spec.primary !== def.spec && ctx.w.spec.secondary !== def.spec) return { ok: false, cost, reason: 'spec' };
  const x = snap(x0), z = snap(z0);
  const o = buildingOBB({ x, z, w: def.w, d: def.d, rot }, 1);
  let ok = true;
  for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]] as const) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const lx = cx * def.w / 2, lz = cz * def.d / 2;
    if (!inBounds(ctx, x + lx * c + lz * s, z - lx * s + lz * c)) ok = false;
  }
  if (ok && runwayOBBs(L).some((r) => obbOverlap(o, r))) ok = false;
  if (ok && L.buildings.some((b) => obbOverlap(o, buildingOBB(b, 3)))) ok = false;
  if (ok && L.stands.some((s) => obbOverlap(o, standOBB(s)))) ok = false;
  if (ok && L.taxiways.some((t) => obbOverlap(o, segmentOBB(t.ax, t.az, t.bx, t.bz, 20)))) ok = false;
  return { ok: ok && ctx.w.money >= cost, cost, reason: !ok ? 'blocked' : ctx.w.money < cost ? 'money' : undefined };
}

export interface UndoEntry { redo: BuildCmd; undo: () => void; cost: number }

/** Aplica un comando de construcción. Devuelve la entrada de deshacer o un motivo de rechazo. */
export function applyBuild(ctx: Ctx, cmd: BuildCmd): { ok: true; entry: UndoEntry } | { ok: false; reason: string } {
  const w = ctx.w; const L = w.layout;
  const id = () => L.nextId++;
  switch (cmd.t) {
    case 'taxiway': {
      const v = validateTaxiway(ctx, cmd.pts);
      if (!v.ok) return { ok: false, reason: v.reason ?? 'blocked' };
      const pts = cmd.pts.map(([x, z]) => [snap(x), snap(z)] as [number, number]).filter((p, i, a) => i === 0 || p[0] !== a[i - 1]![0] || p[1] !== a[i - 1]![1]);
      const added: TaxiwayL[] = [];
      for (let i = 0; i + 1 < pts.length; i++) added.push({ id: id(), ax: pts[i]![0], az: pts[i]![1], bx: pts[i + 1]![0], bz: pts[i + 1]![1] });
      L.taxiways.push(...added); ctx.spend('construction', v.cost); ctx.rebuildGraph();
      return { ok: true, entry: { redo: cmd, cost: v.cost, undo: () => { L.taxiways = L.taxiways.filter((t) => !added.includes(t)); w.money += v.cost; ctx.rebuildGraph(); } } };
    }
    case 'stand': {
      const v = validateStand(ctx, cmd.x, cmd.z, cmd.size);
      if (!v.ok || !v.stand) return { ok: false, reason: v.reason ?? 'blocked' };
      const s = { ...v.stand, id: id() };
      L.stands.push(s); ctx.spend('construction', v.cost); ctx.rebuildGraph();
      return { ok: true, entry: { redo: cmd, cost: v.cost, undo: () => { L.stands = L.stands.filter((x) => x !== s); w.money += v.cost; ctx.rebuildGraph(); } } };
    }
    case 'building': {
      const v = validateBuilding(ctx, cmd.kind, cmd.x, cmd.z, cmd.rot);
      if (!v.ok) return { ok: false, reason: v.reason ?? 'blocked' };
      const def = BUILDINGS[cmd.kind];
      const b: BuildingL = { id: id(), kind: cmd.kind, x: snap(cmd.x), z: snap(cmd.z), rot: cmd.rot, w: def.w, d: def.d };
      if (cmd.kind === 'terminal') b.modules = {};
      L.buildings.push(b); ctx.spend('construction', v.cost);
      return { ok: true, entry: { redo: cmd, cost: v.cost, undo: () => { L.buildings = L.buildings.filter((x) => x !== b); w.money += v.cost; } } };
    }
    case 'demolish': {
      const tw = L.taxiways.find((t) => t.id === cmd.id);
      const st = L.stands.find((s) => s.id === cmd.id);
      const bd = L.buildings.find((b) => b.id === cmd.id);
      if (st && w.flights.some((f) => f.stand === st.id && !['done', 'climb', 'takeoff', 'lineup', 'holding', 'taxiOut', 'cancelled', 'diverted', 'scheduled'].includes(f.state))) return { ok: false, reason: 'inUse' };
      if (tw && ctx.res.owner.size > 0) {
        // No se puede demoler un tramo reservado.
        const busy = [...ctx.res.owner.keys()].some((n) => { const nd = ctx.g.nodes[n]!; return projectOnSegment(nd.x, nd.z, tw.ax, tw.az, tw.bx, tw.bz).d < 1; });
        if (busy) return { ok: false, reason: 'inUse' };
      }
      if (bd?.kind === 'terminal' && L.buildings.filter((b) => b.kind === 'terminal').length <= 1) return { ok: false, reason: 'lastTerminal' };
      const refund = tw ? Math.hypot(tw.bx - tw.ax, tw.bz - tw.az) * TAXIWAY_COST_PER_M * DEMOLISH_REFUND : st ? STAND_COST[st.size] * DEMOLISH_REFUND : bd ? BUILDINGS[bd.kind].cost * DEMOLISH_REFUND : 0;
      if (!tw && !st && !bd) return { ok: false, reason: 'notFound' };
      if (tw) L.taxiways = L.taxiways.filter((t) => t !== tw);
      if (st) L.stands = L.stands.filter((s) => s !== st);
      if (bd) L.buildings = L.buildings.filter((b) => b !== bd);
      w.money += refund; ctx.rebuildGraph();
      return { ok: true, entry: { redo: cmd, cost: -refund, undo: () => { if (tw) L.taxiways.push(tw); if (st) L.stands.push(st); if (bd) L.buildings.push(bd); w.money -= refund; ctx.rebuildGraph(); } } };
    }
    case 'module': {
      const def = MODULES[cmd.module];
      if (def.phase > w.phase) return { ok: false, reason: 'locked' };
      const cur = w.terminal.modules[cmd.module];
      const terminals = L.buildings.filter((b) => b.kind === 'terminal').length;
      if (cmd.delta > 0) {
        if (cur >= def.max * terminals) return { ok: false, reason: 'max' };
        if (!ctx.spend('construction', def.cost, true)) return { ok: false, reason: 'money' };
        w.terminal.modules[cmd.module] = cur + 1;
        return { ok: true, entry: { redo: cmd, cost: def.cost, undo: () => { w.terminal.modules[cmd.module]--; w.money += def.cost; } } };
      }
      if (cur <= 0) return { ok: false, reason: 'min' };
      w.terminal.modules[cmd.module] = cur - 1; const refund = def.cost * DEMOLISH_REFUND; w.money += refund;
      return { ok: true, entry: { redo: cmd, cost: -refund, undo: () => { w.terminal.modules[cmd.module]++; w.money -= refund; } } };
    }
    case 'infra': {
      const def = INFRA[cmd.id];
      if (w.infra[cmd.id]) return { ok: false, reason: 'owned' };
      if (def.phase > w.phase) return { ok: false, reason: 'locked' };
      if (cmd.id === 'second_runway') {
        const z = Math.min(700, SCENARIOS[w.scenario].bounds.z1 - 110); const r0 = L.runways[0]!;
        const strip = segmentOBB(r0.ax, z, r0.bx, z, 45 + 60, 30);
        if (L.buildings.some((b) => obbOverlap(strip, buildingOBB(b))) || L.stands.some((st) => obbOverlap(strip, standOBB(st)))) return { ok: false, reason: 'blocked' };
      }
      const cost = Math.round(def.cost * (cmd.id.startsWith('runway') || cmd.id === 'second_runway' ? landMult(ctx) : 1));
      if (!ctx.spend('construction', cost, true)) return { ok: false, reason: 'money' };
      w.infra[cmd.id] = true;
      const ext = applyInfraLayout(ctx, cmd.id);
      return { ok: true, entry: { redo: cmd, cost, undo: () => { w.infra[cmd.id] = false; w.money += cost; ext?.(); } } };
    }
  }
}

/** Mejoras de infraestructura que cambian el layout (ampliaciones de pista, segunda pista). */
function applyInfraLayout(ctx: Ctx, id: InfraId): (() => void) | null {
  const L = ctx.w.layout; const r = L.runways[0]!;
  const ext: Partial<Record<InfraId, number>> = { runway_ext_1: 250, runway_ext_2: 350, runway_ext_3: 400 };
  const e = ext[id];
  if (e) {
    const before = { ax: r.ax, bx: r.bx, width: r.width };
    r.ax -= e; r.bx += e; if (id === 'runway_ext_2') r.width = 30; if (id === 'runway_ext_3') r.width = 45;
    ctx.rebuildGraph();
    return () => { r.ax = before.ax; r.bx = before.bx; r.width = before.width; ctx.rebuildGraph(); };
  }
  if (id === 'second_runway') {
    // Pista paralela al norte de la terminal (sin cruces con la de llegadas).
    const z = Math.min(700, SCENARIOS[ctx.w.scenario].bounds.z1 - 110);
    const nr = { ...r, id: L.nextId++, az: z, bz: z, width: Math.max(r.width, 45), name: ['09L', '27R'] as [string, string] };
    r.name = ['09R', '27L'];
    L.runways.push(nr); ctx.w.runwayLock[nr.id] = 0;
    const links: TaxiwayL[] = [
      { id: L.nextId++, ax: r.ax + 80, az: 120, bx: r.bx - 80, bz: 120 },
      { id: L.nextId++, ax: r.ax + 80, az: 120, bx: r.ax + 80, bz: z },
      { id: L.nextId++, ax: r.bx - 80, az: 120, bx: r.bx - 80, bz: z },
    ];
    L.taxiways.push(...links);
    ctx.rebuildGraph();
    return () => { L.runways = L.runways.filter((x) => x !== nr); r.name = ['09', '27']; L.taxiways = L.taxiways.filter((t) => !links.includes(t)); ctx.rebuildGraph(); };
  }
  return null;
}
