import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export interface BuildInfo { version: string; hash: string; date: string }

export function getBuildInfo(): BuildInfo {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
  let hash = process.env.GITHUB_SHA?.slice(0, 7) ?? '';
  if (!hash) {
    try { hash = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { hash = 'local'; }
  }
  return { version: pkg.version, hash, date: new Date().toISOString() };
}
