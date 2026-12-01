import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { getBuildInfo } from './tools/build-info';
import { serviceWorkerPlugin } from './tools/vite-sw-plugin';

const info = getBuildInfo();

export default defineConfig({
  base: '/airport/',
  plugins: [preact(), serviceWorkerPlugin(info)],
  define: {
    __APP_VERSION__: JSON.stringify(info.version),
    __BUILD_HASH__: JSON.stringify(info.hash),
    __BUILD_DATE__: JSON.stringify(info.date),
  },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 2500,
    assetsInlineLimit: 0,
  },
  server: { host: true },
});
