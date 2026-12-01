import type { Page } from '@playwright/test';

export const IGNORED = [/GPU stall due to ReadPixels/, /GL Driver Message/, /WebGL: INVALID_ENUM: getParameter/];

export function collectErrors(page: Page): string[] {
  const errs: string[] = [];
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !IGNORED.some((r) => r.test(m.text()))) errs.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  return errs;
}

export async function boot(page: Page, extra = ''): Promise<void> {
  await page.goto(`./?preset=saver&backend=webgl2${extra}`);
  await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: 240_000 });
}

export async function startCampaign(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Campaña/ }).click();
  await page.getByRole('button', { name: /^Empezar/ }).click();
  await page.waitForSelector('.strip', { timeout: 120_000 });
}

/** Gesto multitáctil sintético con eventos de puntero (dos dedos). */
export async function twoFinger(page: Page, from: [[number, number], [number, number]], to: [[number, number], [number, number]], steps = 8): Promise<void> {
  await page.evaluate(async ({ from, to, steps }) => {
    const el = document.getElementById('scene')!;
    const fire = (type: string, id: number, x: number, y: number) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', bubbles: true, isPrimary: id === 1 }));
    const wfire = (type: string, id: number, x: number, y: number) => window.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', bubbles: true }));
    fire('pointerdown', 1, from[0][0], from[0][1]); fire('pointerdown', 2, from[1][0], from[1][1]);
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      for (const [id, f, t] of [[1, from[0], to[0]], [2, from[1], to[1]]] as const) wfire('pointermove', id, f[0] + (t[0] - f[0]) * k, f[1] + (t[1] - f[1]) * k);
      await new Promise((r) => setTimeout(r, 30));
    }
    wfire('pointerup', 1, to[0][0], to[0][1]); wfire('pointerup', 2, to[1][0], to[1][1]);
  }, { from, to, steps });
}

export async function rig(page: Page): Promise<{ distance: number; yaw: number; pitch: number; x: number; z: number }> {
  return page.evaluate(() => { const r = (window as unknown as { __game: { engine: { rig: { tDistance: number; tYaw: number; tPitch: number; tTarget: { x: number; z: number } } } } }).__game.engine.rig; return { distance: r.tDistance, yaw: r.tYaw, pitch: r.tPitch, x: r.tTarget.x, z: r.tTarget.z }; });
}
