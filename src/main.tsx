import { render } from 'preact';
import { registerServiceWorker, onUpdateAvailable } from './platform/sw';
import { useEffect, useState } from 'preact/hooks';

function Boot() {
  const [update, setUpdate] = useState<(() => void) | null>(null);
  useEffect(() => onUpdateAvailable((apply) => setUpdate(() => apply)), []);
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '12px' }}>
      <div style={{ fontSize: '28px', fontWeight: 800, letterSpacing: '0.3em' }}>HOLDLINE</div>
      <div style={{ color: '#93A4B3' }}>v{__APP_VERSION__} · {__BUILD_HASH__}</div>
      {update && <button onClick={update}>Nueva versión disponible — actualizar</button>}
    </div>
  );
}

render(<Boot />, document.getElementById('app')!);
document.getElementById('splash')?.classList.add('hide');
void registerServiceWorker();
