// Mide presupuestos de render por preset: draw calls, triángulos, memoria estimada (ledger) y
// crecimiento de recursos GPU en estado estable. Requiere `npm run build` y el preview en marcha.
// Uso: node tools/perf.ts [--url http://localhost:4173/airport/] [--scenario bahia] [--shots noon,termnight]
import { chromium } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';

const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1]! : d; };
const url = arg('url', 'http://localhost:4173/airport/');
const scenario = arg('scenario', 'bahia');
const shots = arg('shots', 'noon,termnight').split(',');
const presets = arg('presets', 'saver,balanced,high').split(',');
const BUDGET: Record<string, { dc: number; tris: number; mem: number }> = { saver: { dc: 160, tris: 600_000, mem: 250 }, balanced: { dc: 260, tris: 1_200_000, mem: 400 }, high: { dc: 340, tris: 2_000_000, mem: 600 } };
type G = { engine: { stats: { drawCalls: number; triangles: number; memMB: number; creations: number } }; frames: number; maxFrames: number; start(): void };
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist'] });
let failed = 0;
for (const preset of presets) for (const shot of shots) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, hasTouch: true });
  const save = `shots/saves/${scenario}.json`;
  if (existsSync(save)) { const j = readFileSync(save, 'utf8'); await ctx.addInitScript((x) => { (window as unknown as { __showcase: string }).__showcase = x; }, j); }
  const page = await ctx.newPage();
  await page.goto(`${url}?shot=${shot}&scenario=${scenario}&backend=webgl2&preset=${preset}&speed=20&auto=1&frames=6&scale=0.5&delay=4000`);
  await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: 600000 });
  const a = await page.evaluate(() => { const g = (window as unknown as { __game: G }).__game; return { ...g.engine.stats }; });
  // 20 frames más en estado estable: no deben crearse recursos nuevos.
  await page.evaluate(() => new Promise<void>((res) => { const g = (window as unknown as { __game: G }).__game; g.maxFrames = g.frames + 20; g.start(); const t = setInterval(() => { if (g.frames >= g.maxFrames) { clearInterval(t); res(); } }, 200); }));
  const b = await page.evaluate(() => { const g = (window as unknown as { __game: G }).__game; return { ...g.engine.stats }; });
  const bud = BUDGET[preset]!;
  const okDc = b.drawCalls <= bud.dc, okTr = b.triangles <= bud.tris, okMem = b.memMB <= bud.mem, okGrow = b.creations === a.creations;
  if (!(okDc && okTr && okMem && okGrow)) failed++;
  console.info(`${preset.padEnd(8)} ${shot.padEnd(9)} dc ${b.drawCalls} (${okDc ? 'ok' : 'EXCEDE'} ≤${bud.dc}) · tris ${(b.triangles / 1e6).toFixed(2)} M (${okTr ? 'ok' : 'EXCEDE'}) · mem ${b.memMB.toFixed(1)} MB (${okMem ? 'ok' : 'EXCEDE'}) · recursos nuevos en 20 frames: ${b.creations - a.creations}`);
  await ctx.close();
}
await browser.close();
if (failed) { console.error(`${failed} mediciones fuera de presupuesto`); process.exit(1); }
