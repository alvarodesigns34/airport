import { defineConfig } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';

// Chromium preinstalado en /opt/pw-browsers; WebKit se instala aparte (ver docs/DECISIONS.md).
const chromiumPath = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
const ipad = { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, hasTouch: true, isMobile: false };
// WebKit solo se activa si está realmente instalado en la ruta de navegadores de Playwright.
const browsersDir = process.env.PLAYWRIGHT_BROWSERS_PATH ?? '/opt/pw-browsers';
const installed = (prefix: string): boolean => { try { return readdirSync(browsersDir).some((d) => d.startsWith(prefix)); } catch { return false; } };
const webkitAvailable = installed('webkit-');
// Si esa ruta no trae su propio Chromium, se usa el preinstalado del sistema.
const chromiumExe = !installed('chromium-') && existsSync(chromiumPath) ? chromiumPath : undefined;

export default defineConfig({
  testDir: 'e2e',
  timeout: 300_000,
  expect: { timeout: 60_000 },
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4173/airport/', trace: 'off', locale: 'es-ES' },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173/airport/', reuseExistingServer: true, timeout: 60_000 },
  projects: [
    { name: 'chromium-ipad', use: { browserName: 'chromium', ...ipad, launchOptions: { executablePath: chromiumExe, args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist'] } } },
    ...(webkitAvailable ? [{ name: 'webkit-ipad', use: { browserName: 'webkit' as const, ...ipad } }] : []),
  ],
});
