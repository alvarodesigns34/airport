import { render } from 'preact';
import './ui/styles.css';
import { App } from './ui/App';
import { registerServiceWorker } from './platform/sw';
import { installErrorCapture, logError } from './platform/diag';
import { boot } from './game/flow';
import { Game, REFERENCE_SHOTS } from './game/Game';
import { session } from './game/session';
import { ui } from './ui/store';
import type { ScenarioId } from './sim/data/scenarios';
import type { Backend } from './render/Engine';
import type { PresetId } from './render/quality';

installErrorCapture();
const params = new URLSearchParams(location.search);
if (params.has('debug')) ui.set({ diag: true });

const canvas = document.createElement('canvas');
canvas.id = 'scene';
canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none';
document.body.prepend(canvas);
render(<App />, document.getElementById('app')!);

/** Modo captura (herramienta de autocrítica visual): escena fija sin UI. */
async function shotMode(): Promise<void> {
  const game = new Game(canvas, (params.get('preset') as PresetId) || 'balanced');
  session.game = game;
  await game.init((params.get('backend') as Backend) || 'auto');
  const scenario = (params.get('scenario') as ScenarioId) || 'valle';
  game.client.onReady = () => {
    game.startWorld(scenario);
    void game.client.command({ t: 'autopilot', on: true });
    game.applyShot(REFERENCE_SHOTS[params.get('shot')!]!);
    game.client.setSpeed(Number(params.get('speed') ?? '1'));
    document.getElementById('splash')?.classList.add('hide');
    (window as unknown as { __game: Game }).__game = game;
    game.maxFrames = Number(params.get('frames') ?? '4');
    if (params.get('scale')) game.engine.fixedScale = Number(params.get('scale'));
    game.engine.resize();
    game.onFramesDone = () => { document.body.dataset.ready = '1'; };
    setTimeout(() => { game.client.setSpeed(1); game.start(); }, Number(params.get('delay') ?? '0'));
  };
  const showcase = (window as unknown as { __showcase?: string }).__showcase;
  if (showcase) game.client.load(showcase); else game.client.newGame(scenario, Number(params.get('seed') ?? '20261201'), 'campaign');
}

const progress = (p: number) => { const el = document.getElementById('splash-progress'); if (el) el.style.transform = `scaleX(${p})`; };
ui.subscribe((s) => progress(s.loadPct));

if (params.get('shot') && REFERENCE_SHOTS[params.get('shot')!]) void shotMode();
else boot(canvas, params).then(() => {
  (window as unknown as { __game: unknown }).__game = session.game;
  // Herramientas de captura: escala interna fija (?scale=1) para imágenes nítidas con render por software.
  if (params.get('scale') && session.game) { session.game.engine.fixedScale = Number(params.get('scale')); session.game.engine.resize(); }
  document.body.dataset.ready = '1';
}).catch((err: unknown) => { logError('boot', String((err as Error)?.stack ?? err)); console.error(err); });
void registerServiceWorker();
