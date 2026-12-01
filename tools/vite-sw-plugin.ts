import type { Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import type { BuildInfo } from './build-info';

/**
 * Genera `sw.js` al final del build con la lista exacta de archivos (todos con hash salvo
 * index.html, manifest e iconos) y un identificador de versión único por build.
 */
export function serviceWorkerPlugin(info: BuildInfo): Plugin {
  return {
    name: 'holdline-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => f !== 'sw.js' && !f.endsWith('.map'));
      const publicFiles = ['manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
      const all = Array.from(new Set([...files, ...publicFiles])).sort();
      const template = readFileSync(new URL('./sw-template.js', import.meta.url), 'utf8');
      const cacheId = `${info.version}-${info.hash}-${Date.parse(info.date).toString(36)}`;
      const source = template
        .replace('__CACHE_ID__', JSON.stringify(cacheId))
        .replace('__PRECACHE__', JSON.stringify(all));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ ...info, cacheId }) });
    },
  };
}
