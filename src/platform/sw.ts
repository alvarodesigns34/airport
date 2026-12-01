/** Registro del Service Worker y flujo de actualización con confirmación del jugador. */
export type UpdateListener = (apply: () => void) => void;

let waiting: ServiceWorker | null = null;
const listeners = new Set<UpdateListener>();
let reloading = false;

export function onUpdateAvailable(fn: UpdateListener): () => void {
  listeners.add(fn);
  if (waiting) fn(applyUpdate);
  return () => listeners.delete(fn);
}

function announce(sw: ServiceWorker): void {
  waiting = sw;
  for (const fn of listeners) fn(applyUpdate);
}

export function applyUpdate(): void {
  if (!waiting) return;
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return null;
  try {
    const hadController = !!navigator.serviceWorker.controller;
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    if (reg.waiting && navigator.serviceWorker.controller) announce(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      if (!sw) return;
      sw.addEventListener('statechange', () => {
        if (sw.state === 'installed' && navigator.serviceWorker.controller) announce(sw);
      });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // La primera instalación también cambia de controlador: solo se recarga en actualizaciones.
      if (reloading || !hadController) return;
      reloading = true;
      window.location.reload();
    });
    // Comprobación periódica y al volver al primer plano (iOS apenas comprueba solo).
    const check = () => { reg.update().catch(() => undefined); };
    setInterval(check, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    return reg;
  } catch (err) {
    console.warn('SW no registrado', err);
    return null;
  }
}

export async function swStatus(): Promise<{ supported: boolean; controlled: boolean; waiting: boolean; caches: string[] }> {
  const supported = 'serviceWorker' in navigator;
  const keys = 'caches' in self ? await caches.keys() : [];
  return { supported, controlled: supported && !!navigator.serviceWorker.controller, waiting: !!waiting, caches: keys };
}
