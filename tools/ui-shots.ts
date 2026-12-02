// Capturas de la UI real (menú y partida) con perfil iPad: 1180x820, táctil.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1]! : d; };
const url = arg('url', 'http://localhost:4173/airport/');
const out = arg('out', 'shots'); mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: Number(arg('dpr', '1')), hasTouch: true, locale: arg('lang', 'es-ES') });
const page = await ctx.newPage();
const logs: string[] = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text().slice(0, 300)}`); });
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await page.goto(`${url}?preset=saver&scale=${arg('scale', '1')}&backend=${arg('backend', 'webgl2')}`);
await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: 300000 });
await page.waitForTimeout(4000);
await page.screenshot({ path: `${out}/ui-menu.png` });
console.info('menu ok');
await page.getByText(/^Campaña|^Campaign/).first().click();
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/ui-scenarios.png` });
await page.getByText(/^Empezar|^Start/).first().click();
await page.waitForTimeout(Number(arg('wait', '25000')));
await page.screenshot({ path: `${out}/ui-game.png` });
console.info('game ok');
const shotsJs = arg('eval', '');
if (shotsJs) { await page.evaluate(shotsJs); await page.waitForTimeout(8000); await page.screenshot({ path: `${out}/ui-extra.png` }); }
console.info(logs.slice(0, 20).join('\n'));
await browser.close();
