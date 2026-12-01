// Falla si el código entregado contiene marcadores de trabajo pendiente o texto de relleno.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const roots = ['src', 'index.html', 'public/manifest.webmanifest'];
const patterns = [/\bTODO\b/, /\bFIXME\b/, /\bXXX\b/, /lorem ipsum/i, /\bplaceholder text\b/i, /\bTBD\b/];
const bad: string[] = [];
function walk(p: string): void {
  const st = statSync(p);
  if (st.isDirectory()) { for (const f of readdirSync(p)) walk(join(p, f)); return; }
  if (!/\.(ts|tsx|js|css|html|json|webmanifest)$/.test(p)) return;
  readFileSync(p, 'utf8').split('\n').forEach((line, i) => { for (const re of patterns) if (re.test(line)) bad.push(`${p}:${i + 1}: ${line.trim()}`); });
}
for (const r of roots) walk(r);
if (bad.length) { console.error('Marcadores pendientes encontrados:\n' + bad.join('\n')); process.exit(1); }
console.info('Sin marcadores pendientes.');
