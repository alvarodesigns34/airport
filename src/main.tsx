import { render } from 'preact';
import { registerServiceWorker } from './platform/sw';
import { Game, REFERENCE_SHOTS } from './game/Game';
import type { ScenarioId } from './sim/data/scenarios';
import type { Backend } from './render/Engine';
import type { PresetId } from './render/quality';

const params = new URLSearchParams(location.search);

const trace = params.has('trace') ? (m: string) => console.info(`[boot ${performance.now().toFixed(0)}] ${m}`) : () => undefined;

async function boot(): Promise<void> {
  trace('start');
  const canvas = document.createElement('canvas');
  canvas.id = 'scene';
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none';
  document.body.prepend(canvas);
  const preset = (params.get('preset') as PresetId) || 'balanced';
  const backend = (params.get('backend') as Backend) || 'auto';
  const game = new Game(canvas, preset);
  await game.init(backend);
  trace(`engine ${game.engine.backend}`);
  const scenario = (params.get('scenario') as ScenarioId) || 'valle';
  game.client.onReady = () => {
    trace('sim ready');
    game.startWorld(scenario);
    trace('world built');
    const shot = params.get('shot');
    if (params.has('auto')) void game.client.command({ t: 'autopilot', on: true });
    if (shot && REFERENCE_SHOTS[shot]) { game.applyShot(REFERENCE_SHOTS[shot]!); game.client.setSpeed(Number(params.get('speed') ?? '1')); }
    (window as unknown as { __game: Game }).__game = game;
    document.getElementById('splash')?.classList.add('hide');
    const frames = Number(params.get('frames') ?? '0');
    if (frames > 0) {
      game.maxFrames = frames;
      if (params.get('scale')) game.engine.fixedScale = Number(params.get('scale'));
      game.engine.resize();
      game.onFramesDone = () => { trace('frames done'); document.body.dataset.ready = '1'; };
      game.frameHooks.add(() => trace(`frame ${game.frames}`));
      // Deja que la simulación avance antes de empezar a renderizar.
      setTimeout(() => { game.client.setSpeed(1); game.start(); }, Number(params.get('delay') ?? '0'));
    } else { game.start(); document.body.dataset.ready = '1'; }
  };
  game.client.onError = (m) => console.error('[sim]', m);
  game.client.newGame(scenario, Number(params.get('seed') ?? '20261201'), 'campaign');
  render(<div />, document.getElementById('app')!);
}

void boot();
void registerServiceWorker();
