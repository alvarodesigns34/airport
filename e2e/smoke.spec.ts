import { test, expect } from '@playwright/test';
import { boot, collectErrors, rig, startCampaign, twoFinger } from './helpers';

test('arranca al menú sin errores y muestra versión', async ({ page }) => {
  const errs = collectErrors(page);
  await boot(page);
  await expect(page.getByText('HOLDLINE').first()).toBeVisible();
  await expect(page.getByText(/^v0\.\d+\.\d+ · \w+/)).toBeVisible();
  expect(errs).toEqual([]);
});

test('partida: autorizar aterrizaje, asignar puesto, rodaje y despegue con la UI', async ({ page }) => {
  const errs = collectErrors(page);
  await boot(page);
  await startCampaign(page);
  // 1. Autorizar aterrizaje desde la ficha (a x1: con render por software, x10 hace que el avión pase el punto de decisión antes del clic)
  // Registro de mensajes de radio emitidos (independiente de cuánto dura el subtítulo en pantalla)
  await page.evaluate(() => { const w = window as unknown as { __radio: string[] }; w.__radio = []; window.addEventListener('holdline-radio', (e) => w.__radio.push((e as CustomEvent<string>).detail)); });
  const radio = () => page.evaluate(() => (window as unknown as { __radio: string[] }).__radio.join('\n'));
  const land = page.getByRole('button', { name: 'Autorizar aterrizaje' }).first();
  await land.click();
  await page.getByRole('button', { name: 'x3' }).click();
  await expect.poll(radio, { timeout: 30_000 }).toMatch(/autorizado a aterrizar/);
  // 2. Asignar puesto: seleccionar la ficha y tocar una etiqueta de puesto libre
  await page.getByRole('button', { name: 'Asignar puesto' }).first().click();
  const tag = page.locator('.standtag:not(.busy)').first();
  await tag.waitFor({ timeout: 30_000 });
  await tag.dispatchEvent('pointerdown');
  // El puesto queda asignado en la simulación (la radio puede estar ocupada por otros vuelos a x10)
  await expect.poll(() => page.evaluate(() => (window as unknown as { __game: { client: { ui: { flights: Array<{ standName: string; cleared: { land: boolean } }> } } } }).__game.client.ui.flights.some((f) => f.cleared.land && f.standName !== '')), { timeout: 30_000 }).toBe(true);
  // 3. Rodaje cuando esté listo
  const taxi = page.getByRole('button', { name: 'Autorizar rodaje' }).first();
  await page.getByRole('button', { name: 'x10' }).click();
  await taxi.waitFor({ timeout: 240_000 });
  await taxi.click();
  // 4. Despegue en el punto de espera
  const to = page.getByRole('button', { name: 'Autorizar despegue' }).first();
  await to.waitFor({ timeout: 240_000 });
  await to.click();
  await expect.poll(radio, { timeout: 30_000 }).toMatch(/autorizado a despegar/);
  expect(errs).toEqual([]);
});

test('gestos táctiles: pellizco, giro e inclinación con dos dedos', async ({ page }) => {
  await boot(page);
  await startCampaign(page);
  const a = await rig(page);
  await twoFinger(page, [[500, 400], [700, 400]], [[560, 400], [640, 400]]); // pellizco hacia dentro → alejar
  const b = await rig(page);
  expect(b.distance).toBeGreaterThan(a.distance * 1.5);
  await twoFinger(page, [[500, 400], [700, 400]], [[520, 300], [680, 500]]); // giro
  const c = await rig(page);
  expect(Math.abs(c.yaw - b.yaw)).toBeGreaterThan(0.2);
  await twoFinger(page, [[500, 450], [700, 450]], [[500, 330], [700, 330]]); // dos dedos en vertical → inclinar
  const d = await rig(page);
  expect(Math.abs(d.pitch - c.pitch)).toBeGreaterThan(0.2);
});

test('construir: trazar una calle de rodaje con vista previa y coste', async ({ page }) => {
  await boot(page);
  await startCampaign(page);
  await page.getByRole('button', { name: 'Construir' }).click();
  await page.locator('.tile', { hasText: 'Calle de rodaje' }).click();
  const before = await page.evaluate(() => (window as unknown as { __game: { client: { layout: { taxiways: unknown[] } } } }).__game.client.layout.taxiways.length);
  // Traza desde el extremo este de la calle de plataforma hacia el este (zona libre).
  const reason = await page.evaluate(async () => {
    const g = (window as unknown as { __game: { engine: { project(x: number, y: number, z: number): [number, number, boolean] } } }).__game;
    const el = document.getElementById('scene')!;
    const ev = (t: string, x: number, y: number) => (t === 'pointerdown' ? el : window).dispatchEvent(new PointerEvent(t, { pointerId: 7, clientX: x, clientY: y, pointerType: 'touch', bubbles: true }));
    const [x0, y0] = g.engine.project(90, 0, 120); const [x1, y1] = g.engine.project(260, 0, 120);
    ev('pointerdown', x0, y0);
    for (let i = 1; i <= 12; i++) { ev('pointermove', x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * i / 12); await new Promise((r) => setTimeout(r, 60)); }
    await new Promise((r) => setTimeout(r, 1500));
    const txt = document.querySelector('.buildbar .cost')?.textContent ?? '';
    ev('pointerup', x1, y1);
    return txt;
  });
  console.info('vista previa:', reason);
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __game: { client: { layout: { taxiways: unknown[] } } } }).__game.client.layout.taxiways.length), { timeout: 30_000 }).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __game: { client: { layout: { taxiways: unknown[] } } } }).__game.client.layout.taxiways.length), { timeout: 30_000 }).toBe(before);
});

test('guardado robusto: cierre brusco y continuar', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, locale: 'es-ES' });
  const page = await ctx.newPage();
  await boot(page);
  await startCampaign(page);
  await page.waitForTimeout(3000);
  // Autoguardado al ocultar la página (lo que hace iPadOS al salir al inicio)
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  // Esperar a que el autoguardado esté realmente escrito en IndexedDB (en iPad es mucho más rápido).
  await expect.poll(() => page.evaluate(() => new Promise<number>((res) => { const r = indexedDB.open('holdline', 1); r.onsuccess = () => { try { const q = r.result.transaction('saves', 'readonly').objectStore('saves').count(); q.onsuccess = () => res(q.result); } catch { res(0); } }; r.onerror = () => res(0); })), { timeout: 60_000 }).toBeGreaterThan(0);
  const page2 = await ctx.newPage();
  await page.close({ runBeforeUnload: false }); // cierre brusco
  await boot(page2);
  await expect(page2.getByRole('button', { name: /^Continuar/ })).toBeVisible();
  await page2.getByRole('button', { name: /^Continuar/ }).click();
  await page2.waitForSelector('.strip', { timeout: 120_000 });
  await ctx.close();
});
