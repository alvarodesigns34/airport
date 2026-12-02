// Prueba real de la PWA: funcionamiento sin conexión y actualización con aviso + confirmación.
// Sirve dos builds sucesivos desde la misma URL y comprueba el flujo completo en Chromium.
import { chromium } from 'playwright';
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { execSync, spawn } from 'node:child_process';

const root = '/tmp/claude-0/pwa-root';
const publish = () => { rmSync(`${root}/airport`, { recursive: true, force: true }); mkdirSync(root, { recursive: true }); cpSync('dist', `${root}/airport`, { recursive: true }); return JSON.parse(readFileSync('dist/version.json', 'utf8')).cacheId as string; };
const build = () => execSync('npx vite build', { stdio: 'ignore' });

build(); const v1 = publish();
const server = spawn('npx', ['http-server', root, '-p', '4180', '-c-1', '-s'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1500));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, locale: 'es-ES' });
const page = await ctx.newPage();
const url = 'http://localhost:4180/airport/?preset=saver&backend=webgl2';
const ok = (m: string) => console.info(`OK  ${m}`);
const fail = (m: string) => { console.error(`FAIL ${m}`); process.exitCode = 1; };
const check = (cond: boolean, good: string, bad: string): void => { if (cond) ok(good); else fail(bad); };
try {
  await page.goto(url); await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: 240000 });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: 240000 });
  const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
  check(controlled, 'Service Worker controla la página', 'SW no controla');
  // 1. Sin conexión
  await ctx.setOffline(true);
  await page.reload(); await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: 240000 });
  check(await page.getByText('HOLDLINE').first().isVisible(), 'Carga sin conexión desde la precaché', 'No carga sin conexión');
  await ctx.setOffline(false);
  // 2. Nueva versión publicada → aviso
  build(); const v2 = publish();
  check(v1 !== v2, `Nueva build publicada (${v1} → ${v2})`, 'La build no cambió de versión');
  await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r?.update(); });
  await page.waitForSelector('.update-banner', { timeout: 120000 }).then(() => ok('Aparece el aviso «Nueva versión disponible»')).catch(() => fail('No aparece el aviso'));
  // Sin confirmar, la versión antigua sigue activa (también el código cargado tras recargar)
  const scriptOf = () => page.evaluate(() => (document.querySelector('script[type=module]') as HTMLScriptElement | null)?.src ?? '');
  const s1 = await scriptOf();
  await page.reload(); await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: 240000 });
  const s1b = await scriptOf();
  check(s1 !== '' && s1 === s1b, 'Recargar sin confirmar sigue ejecutando el código anterior', `El código cambió sin confirmar: ${s1} → ${s1b}`);
  await page.waitForSelector('.update-banner', { timeout: 120000 }).then(() => ok('El aviso sigue tras recargar')).catch(() => fail('El aviso desaparece tras recargar'));
  const stillOld = await page.evaluate(() => new Promise<string>((res) => { navigator.serviceWorker.addEventListener('message', (e) => res((e.data as { cacheId: string }).cacheId), { once: true }); navigator.serviceWorker.controller?.postMessage({ type: 'GET_VERSION' }); setTimeout(() => res(''), 5000); }));
  check(stillOld === v1, 'Sin confirmar se mantiene la versión anterior', `Versión inesperada antes de confirmar: ${stillOld}`);
  // 3. Confirmar → recarga con la versión nueva
  await Promise.all([page.waitForEvent('load', { timeout: 120000 }), page.getByRole('button', { name: 'Actualizar' }).click()]);
  await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: 240000 });
  const now = await page.evaluate(() => new Promise<string>((res) => { navigator.serviceWorker.addEventListener('message', (e) => res((e.data as { cacheId: string }).cacheId), { once: true }); navigator.serviceWorker.controller?.postMessage({ type: 'GET_VERSION' }); setTimeout(() => res(''), 5000); }));
  check(now === v2, 'Tras confirmar, la app corre la versión nueva', `Tras confirmar: ${now}`);
  const s2 = await scriptOf();
  check(s2 !== s1, 'Tras confirmar se carga el código nuevo', 'Tras confirmar sigue el código anterior');
} finally { await browser.close(); server.kill(); }
