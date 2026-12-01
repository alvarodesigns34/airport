import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

// Chromium preinstalado en /opt/pw-browsers; WebKit se instala aparte (ver docs/DECISIONS.md).
const chromiumPath = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
const ipad = { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, hasTouch: true, isMobile: false };
const webkitAvailable = !!process.env.PLAYWRIGHT_BROWSERS_PATH;

export default defineConfig({
  testDir: 'e2e',
  timeout: 300_000,
  expect: { timeout: 60_000 },
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4173/airport/', trace: 'off', locale: 'es-ES' },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173/airport/', reuseExistingServer: true, timeout: 60_000 },
  projects: [
    { name: 'chromium-ipad', use: { browserName: 'chromium', ...ipad, launchOptions: { executablePath: existsSync(chromiumPath) && webkitAvailable ? chromiumPath : undefined, args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist'] } } },
    ...(webkitAvailable ? [{ name: 'webkit-ipad', use: { browserName: 'webkit' as const, ...ipad } }] : []),
  ],
});
