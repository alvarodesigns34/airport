import { cmd, session } from '../game/session';
import { getSettings } from '../platform/settings';
import { ui } from '../ui/store';
import { startDrag } from './drag';
import type { BuildController } from './build';

interface Ptr { id: number; x: number; y: number; x0: number; y0: number; t0: number; type: string }

/**
 * Entrada multitáctil: un dedo desplaza o arrastra aviones; dos dedos desplazan, pellizcan (zoom),
 * giran y, con gesto vertical paralelo, inclinan. Doble toque centra; mantener pulsado abre el menú radial.
 * Extras: rueda/trackpad, teclado, mando y Apple Pencil.
 */
export class Input {
  private ptrs = new Map<number, Ptr>();
  private gesture: { mode: 'undecided' | 'pan' | 'tilt'; cx: number; cy: number; dist: number; ang: number; sx: number; sy: number; sd: number; ground: { x: number; z: number } | null } | null = null;
  private panAnchor: { x: number; z: number } | null = null;
  private longTimer = 0;
  private lastTap = { t: 0, x: 0, y: 0 };
  private keys = new Set<string>();
  build: BuildController | null = null;
  enabled = true;

  constructor(private el: HTMLElement) {
    el.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', (e) => this.up(e, true));
    el.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    // Bloquear zoom de página y gestos del sistema
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('touchmove', (e) => { if ((e.target as HTMLElement).closest('.strip-list,.pb,.modal,.diag')) return; e.preventDefault(); }, { passive: false });
    document.addEventListener('dblclick', (e) => e.preventDefault());
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private get rig() { return session.game!.engine.rig; }
  private ground(x: number, y: number) { return session.game!.engine.groundAt(x, y); }

  private down(e: PointerEvent): void {
    if (!this.enabled || !session.game) return;
    try { this.el.setPointerCapture?.(e.pointerId); } catch { /* puntero sintético o ya liberado */ }
    const p: Ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), type: e.pointerType };
    this.ptrs.set(e.pointerId, p);
    session.game.pointerActive = true;
    this.rig.stopInertia();
    if (this.ptrs.size === 2) { this.cancelLong(); this.build?.cancelStroke(); this.startGesture(); return; }
    if (this.ptrs.size > 2) {
      if (this.ptrs.size === 4) window.dispatchEvent(new CustomEvent('holdline-diag'));
      return;
    }
    // Un dedo
    const u = ui.get();
    if (u.mode === 'build' && u.tool && this.build) { this.build.begin(e.clientX, e.clientY, e.pointerType === 'pen'); return; }
    const hit = session.game.world?.aircraft.pick((x, y, z) => session.game!.engine.project(x, y, z), e.clientX, e.clientY, e.pointerType === 'mouse' ? 26 : 40) ?? -1;
    if (hit >= 0) {
      this.ptrs.delete(e.pointerId);
      startDrag(e, hit, () => { ui.set({ selected: hit }); });
      return;
    }
    this.panAnchor = this.groundPoint(e.clientX, e.clientY);
    this.longTimer = window.setTimeout(() => this.longPress(p), 520);
  }

  private groundPoint(x: number, y: number): { x: number; z: number } | null { const g = this.ground(x, y); return g ? { x: g.x, z: g.z } : null; }

  private startGesture(): void {
    const [a, b] = [...this.ptrs.values()] as [Ptr, Ptr];
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    const d0 = Math.hypot(b.x - a.x, b.y - a.y);
    this.gesture = { mode: 'undecided', cx, cy, dist: d0, ang: Math.atan2(b.y - a.y, b.x - a.x), sx: cx, sy: cy, sd: d0, ground: this.groundPoint(cx, cy) };
    this.panAnchor = null;
  }

  private move(e: PointerEvent): void {
    const p = this.ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(p.x - p.x0, p.y - p.y0) > 8) this.cancelLong();
    const u = ui.get();
    if (this.ptrs.size === 1 && u.mode === 'build' && u.tool && this.build?.active) { this.build.update(e.clientX, e.clientY); return; }
    if (this.ptrs.size === 1 && this.panAnchor) {
      // "Agarrar el suelo": el punto bajo el dedo sigue al dedo.
      const g = this.groundPoint(e.clientX, e.clientY);
      if (g) { const k = getSettings().camSpeed; this.rig.pan((this.panAnchor.x - g.x) * k, (this.panAnchor.z - g.z) * k); this.rig.target.copy(this.rig.tTarget); this.rig.apply(); }
      return;
    }
    if (this.ptrs.size === 2 && this.gesture) {
      const [a, b] = [...this.ptrs.values()] as [Ptr, Ptr];
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      const dist = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
      const G = this.gesture;
      if (G.mode === 'undecided') {
        // La decisión se toma con el desplazamiento acumulado desde el inicio del gesto.
        const mvY = cy - G.sy, mvX = cx - G.sx, dd = Math.abs(dist - G.sd);
        const sideBySide = Math.abs(b.x - a.x) > Math.abs(b.y - a.y) * 1.3;
        if (Math.hypot(mvX, mvY) > 14 || dd > 14) {
          G.mode = sideBySide && Math.abs(mvY) > Math.abs(mvX) * 2 && dd < 18 ? 'tilt' : 'pan';
        }
      }
      if (G.mode === 'tilt') {
        const inv = getSettings().invertTilt ? -1 : 1;
        this.rig.tilt(-(cy - G.cy) * 0.006 * inv);
      } else if (G.mode === 'pan') {
        this.rig.zoom(G.dist / Math.max(10, dist));
        let da = ang - G.ang; if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
        this.rig.rotate(-da);
        this.rig.target.copy(this.rig.tTarget); this.rig.distance = this.rig.tDistance; this.rig.yaw = this.rig.tYaw; this.rig.apply();
        if (G.ground) { const g = this.groundPoint(cx, cy); if (g) { this.rig.pan(G.ground.x - g.x, G.ground.z - g.z); this.rig.target.copy(this.rig.tTarget); this.rig.apply(); } }
      }
      G.cx = cx; G.cy = cy; G.dist = dist; G.ang = ang;
    }
    void dx; void dy;
  }

  private up(e: PointerEvent, cancelled = false): void {
    const p = this.ptrs.get(e.pointerId); if (!p) return;
    this.ptrs.delete(e.pointerId);
    this.cancelLong();
    const u = ui.get();
    if (u.mode === 'build' && u.tool && this.build?.active && this.ptrs.size === 0) { if (!cancelled) this.build.end(e.clientX, e.clientY); else this.build.cancelStroke(); }
    else if (this.ptrs.size === 0 && !this.gesture && !cancelled) {
      const moved = Math.hypot(p.x - p.x0, p.y - p.y0) > 10, quick = performance.now() - p.t0 < 350;
      if (!moved && quick) this.tap(p.x, p.y);
    }
    if (this.ptrs.size < 2) this.gesture = null;
    if (this.ptrs.size === 0) { this.panAnchor = null; if (session.game) session.game.pointerActive = false; if (!getSettings().inertia) this.rig.stopInertia(); }
  }

  private tap(x: number, y: number): void {
    const now = performance.now();
    if (now - this.lastTap.t < 320 && Math.hypot(x - this.lastTap.x, y - this.lastTap.y) < 30) {
      const g = this.ground(x, y); if (g) this.rig.focus(g.x, g.z, Math.max(220, this.rig.tDistance * 0.6));
      this.lastTap.t = 0; return;
    }
    this.lastTap = { t: now, x, y };
    // Asignación de puesto tocando un puesto con un avión seleccionado
    const u = ui.get(); const s = session.game?.client.ui;
    const g = this.ground(x, y);
    if (u.selected >= 0 && s && g) {
      const f = s.flights.find((q) => q.id === u.selected);
      const st = s.stands.find((q) => Math.hypot(q.x - g.x, q.z - g.z) < 30);
      if (f && st && f.stand < 0) { void cmd({ t: 'assignStand', id: f.id, stand: st.id }); return; }
    }
    if (u.mode === 'play') ui.set({ selected: -1, followId: -1 });
  }

  private longPress(p: Ptr): void {
    if (!this.ptrs.has(p.id)) return;
    this.panAnchor = null;
    window.dispatchEvent(new CustomEvent('holdline-radial', { detail: { x: p.x, y: p.y } }));
  }
  private cancelLong(): void { if (this.longTimer) { clearTimeout(this.longTimer); this.longTimer = 0; } }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    if (e.ctrlKey) { this.rig.zoom(Math.exp(e.deltaY * 0.01)); return; } // pellizco de trackpad
    if (e.shiftKey) { this.rig.rotate(e.deltaY * 0.003); return; }
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.5 || e.deltaMode === 0 && Math.abs(e.deltaY) < 40 && e.deltaX !== 0) {
      // Desplazamiento con dos dedos en trackpad
      const k = this.rig.distance / 900;
      const c = Math.cos(this.rig.yaw), s = Math.sin(this.rig.yaw);
      this.rig.pan((e.deltaX * c + e.deltaY * s) * k, (-e.deltaX * s + e.deltaY * c) * k);
      return;
    }
    this.rig.zoom(Math.exp(e.deltaY * 0.0015));
  }

  private key(e: KeyboardEvent, down: boolean): void {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (down) this.keys.add(k); else this.keys.delete(k);
    if (!down) return;
    const g = session.game; if (!g) return;
    if (k === ' ') { const sp = g.client.speed === 0 ? 1 : 0; g.client.setSpeed(sp); window.dispatchEvent(new CustomEvent('holdline-speed', { detail: sp })); e.preventDefault(); }
    if (k === '1' || k === '2' || k === '3') { const sp = [1, 3, 10][Number(k) - 1]!; g.client.setSpeed(sp); window.dispatchEvent(new CustomEvent('holdline-speed', { detail: sp })); }
    if (k === 'escape') ui.set({ selected: -1, tool: null, panel: null, mode: 'play' });
    if (k === 'b') ui.set({ panel: 'build', mode: 'build' });
    if ((e.metaKey || e.ctrlKey) && k === 'z') { void cmd({ t: e.shiftKey ? 'redo' : 'undo' }); e.preventDefault(); }
    if ((e.metaKey || e.ctrlKey) && k === 'y') { void cmd({ t: 'redo' }); e.preventDefault(); }
    if (k === 'f3' || (e.shiftKey && k === 'd')) window.dispatchEvent(new CustomEvent('holdline-diag'));
  }

  /** Teclado continuo y mando: se llama cada frame. */
  frame(dt: number): void {
    const r = this.rig; const sp = r.distance * dt * 0.9;
    const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
    let fx = 0, fz = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) fz -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) fz += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) fx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) fx += 1;
    if (this.keys.has('q')) r.rotate(dt * 1.2);
    if (this.keys.has('e')) r.rotate(-dt * 1.2);
    if (this.keys.has('+') || this.keys.has('=')) r.zoom(1 - dt * 1.5);
    if (this.keys.has('-')) r.zoom(1 + dt * 1.5);
    if (this.keys.has('r')) r.tilt(dt * 0.6);
    if (this.keys.has('f')) r.tilt(-dt * 0.6);
    // Mando (Gamepad API)
    const pads = navigator.getGamepads?.() ?? [];
    for (const p of pads) {
      if (!p) continue;
      const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
      fx += dz(p.axes[0] ?? 0); fz += dz(p.axes[1] ?? 0);
      r.rotate(-dz(p.axes[2] ?? 0) * dt * 1.6); r.tilt(-dz(p.axes[3] ?? 0) * dt * 0.8);
      const lt = p.buttons[6]?.value ?? 0, rt = p.buttons[7]?.value ?? 0;
      if (lt > 0.1) r.zoom(1 + lt * dt * 1.5); if (rt > 0.1) r.zoom(1 - rt * dt * 1.5);
      this.padButtons(p);
    }
    if (fx || fz) r.pan((fx * c + fz * s) * sp, (-fx * s + fz * c) * sp);
  }

  private padPrev: boolean[] = [];
  private padButtons(p: Gamepad): void {
    const pressed = (i: number) => !!p.buttons[i]?.pressed && !this.padPrev[i];
    const g = session.game!; const s = g.client.ui;
    if (pressed(9)) { const sp = g.client.speed === 0 ? 1 : 0; g.client.setSpeed(sp); window.dispatchEvent(new CustomEvent('holdline-speed', { detail: sp })); }
    if (pressed(1)) ui.set({ selected: -1, panel: null, mode: 'play', tool: null });
    if (pressed(0) && s) {
      // A: acción principal sobre el vuelo más urgente
      const f = s.flights.find((x) => (x.state === 'approach' && !x.cleared.land) || x.state === 'ready' || x.state === 'holding');
      if (f) void cmd({ t: f.state === 'approach' ? 'clearLanding' : f.state === 'ready' ? 'clearTaxi' : 'clearTakeoff', id: f.id });
    }
    if ((pressed(4) || pressed(5)) && s) {
      const list = s?.flights.filter((x) => x.state !== 'scheduled') ?? [];
      if (list.length) { const i = list.findIndex((x) => x.id === ui.get().selected); const n = list[(i + (pressed(5) ? 1 : list.length - 1)) % list.length]!; ui.set({ selected: n.id }); g.engine.rig.focus(n.x, n.z); }
    }
    this.padPrev = p.buttons.map((b) => b.pressed);
  }
}
