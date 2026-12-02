// Captura las 4 cámaras de referencia con viewport de iPad (1180x820 CSS, DPR 2).
// Uso: node tools/shots.ts [--url http://localhost:4173/airport/] [--scenario valle] [--backend webgl2] [--dpr 2] [--out shots]
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1]! : d; };
const url = arg('url', 'http://localhost:4173/airport/');
const scenario = arg('scenario', 'valle');
const backend = arg('backend', 'webgl2');
const dpr = Number(arg('dpr', '1'));
const out = arg('out', 'shots');
const only = arg('only', '');
const preset = arg('preset', 'balanced');
const warm = Number(arg('warm', '6000'));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: dpr, hasTouch: true, isMobile: false });
const savePath = `shots/saves/${scenario}.json`;
if (existsSync(savePath) && arg('fresh', '') !== '1') { const json = readFileSync(savePath, 'utf8'); await ctx.addInitScript((j) => { (window as unknown as { __showcase: string }).__showcase = j; }, json); }
const page = await ctx.newPage();
const logs: string[] = [];
page.on('console', (m) => { if (m.text().startsWith('[boot')) console.info(m.text()); if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
for (const shot of ['dawn', 'noon', 'dusk', 'nightrain', 'termnight', 'apron']) {
  if (only && only !== shot) continue;
  await page.goto(`${url}?shot=${shot}&scenario=${scenario}&backend=${backend}&preset=${preset}&speed=${arg('speed', '20')}&auto=1&frames=${arg('frames', '6')}&scale=${arg('scale', '1')}&delay=${warm}&trace=1${arg('extra', '')}`, { waitUntil: 'load' });
  await page.waitForSelector('body[data-ready="1"]', { timeout: 600000, state: 'attached' });
  const stats = await page.evaluate(() => { const g = (window as unknown as { __game: { engine: { stats: unknown; backend: string } } }).__game; return { ...(g.engine.stats as object), backend: g.engine.backend }; });
  await page.screenshot({ path: `${out}/${scenario}-${shot}.png` });
  console.info(shot, JSON.stringify(stats));
}
console.info(logs.slice(0, 30).join('\n'));
await browser.close();
