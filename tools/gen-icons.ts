// Genera los iconos PNG de la PWA a partir de tools/icon.svg usando Chromium (Playwright).
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const svg = readFileSync(new URL('./icon.svg', import.meta.url), 'utf8');
const out = new URL('../public/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
const targets: Array<{ name: string; size: number; pad: number }> = [
  { name: 'icon-192.png', size: 192, pad: 0 },
  { name: 'icon-512.png', size: 512, pad: 0 },
  { name: 'maskable-512.png', size: 512, pad: 0.12 },
  { name: 'apple-touch-icon.png', size: 180, pad: 0 },
  { name: 'apple-touch-icon-167.png', size: 167, pad: 0 },
  { name: 'apple-touch-icon-152.png', size: 152, pad: 0 },
  { name: 'favicon-32.png', size: 32, pad: 0 },
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  const inner = Math.round(t.size * (1 - t.pad * 2));
  await page.setContent(`<html><body style="margin:0;background:#0C1116;display:flex;align-items:center;justify-content:center;width:${t.size}px;height:${t.size}px">
    <div style="width:${inner}px;height:${inner}px">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`);
  const buf = await page.screenshot({ type: 'png', omitBackground: false });
  writeFileSync(new URL(t.name, out), buf);
}
await browser.close();
console.info('iconos generados');
