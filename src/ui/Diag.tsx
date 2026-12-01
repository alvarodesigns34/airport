import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n';
import { errors, onErrors, soak, clearErrors } from '../platform/diag';
import { ledger } from '../render/ledger';
import { swStatus } from '../platform/sw';
import { getSettings, updateSettings } from '../platform/settings';
import { saveNow } from '../game/flow';
import { session, toast } from '../game/session';
import { ui, useStore } from './store';

interface Bench { fps: number; p95: number; min: number; scale: number; backend: string; preset: string; draws: number; tris: number; mem: number }

function report(extra = ''): string {
  const g = session.game; const e = g?.engine; const st = e?.stats;
  const mem = ledger.breakdown();
  return [
    `HOLDLINE v${__APP_VERSION__} (${__BUILD_HASH__}) ${__BUILD_DATE__}`,
    `UA: ${navigator.userAgent}`,
    `Viewport: ${innerWidth}x${innerHeight} @${devicePixelRatio} · standalone=${matchMedia('(display-mode: standalone)').matches}`,
    `Backend: ${e?.backend} · Preset: ${e?.quality.id} · Escala: ${st?.scale.toFixed(2)}`,
    `FPS: ${st?.fps.toFixed(1)} · frame ${st?.frameMs.toFixed(1)} ms · cpu ${st?.cpuMs.toFixed(1)} ms · sim ${g?.client.simMs.toFixed(2)} ms/tick`,
    `Draw calls: ${st?.drawCalls} · Triángulos: ${st?.triangles}`,
    `Memoria estimada (MB): ${Object.entries(mem).map(([k, v]) => `${k} ${(v / 1048576).toFixed(1)}`).join(' · ')} · total ${(ledger.total() / 1048576).toFixed(1)}`,
    `Recursos creados: ${ledger.creations} · Uptime ${soak.uptimeMin.toFixed(1)} min · Serie (ms/min): ${soak.series.map((v) => v.toFixed(1)).join(',')}`,
    extra,
    `Errores (${errors.length}):`, ...errors.map((x) => `[${new Date(x.t).toISOString()}] ${x.kind}: ${x.msg}`),
  ].join('\n');
}

export function Diag() {
  const u = useStore(ui);
  const [, force] = useState(0);
  const [sw, setSw] = useState('');
  const [bench, setBench] = useState<Bench | null>(null);
  const [running, setRunning] = useState(0);
  useEffect(() => { const h = () => ui.set({ diag: !ui.get().diag }); window.addEventListener('holdline-diag', h); return () => window.removeEventListener('holdline-diag', h); }, []);
  useEffect(() => onErrors(() => force((x) => x + 1)), []);
  useEffect(() => { if (!u.diag) return; const i = setInterval(() => force((x) => x + 1), 500); void swStatus().then((s) => setSw(`${s.controlled ? 'activo' : 'no'} · cachés ${s.caches.length}${s.waiting ? ' · actualización en espera' : ''}`)); return () => clearInterval(i); }, [u.diag]);
  const st = getSettings();
  const g = session.game;
  if (!u.diag) return st.showFps && g ? <div class="fps">{g.engine.stats.fps.toFixed(0)} fps · {g.engine.backend} · {(g.engine.stats.scale * 100).toFixed(0)}%</div> : null;
  const e = g?.engine; const s = e?.stats;
  const hist = s?.hist ?? []; const hmax = Math.max(1, ...hist);
  const runBench = () => {
    if (!g) return;
    const times: number[] = []; let last = 0; const t0 = performance.now();
    g.client.setSpeed(3); void g.client.command({ t: 'autopilot', on: true });
    const startYaw = g.engine.rig.tYaw;
    const hook = (now: number) => {
      if (last) times.push(now - last); last = now;
      const el = (now - t0) / 1000;
      g.engine.rig.tYaw = startYaw + el * 0.12; g.engine.rig.tDistance = 500 + Math.sin(el * 0.3) * 300;
      setRunning(Math.ceil(60 - el));
      if (el >= 60) {
        g.frameHooks.delete(hook); setRunning(0); void g.client.command({ t: 'autopilot', on: false }); g.client.setSpeed(1);
        const sorted = [...times].sort((a, b) => a - b);
        const avg = times.reduce((a, b) => a + b, 0) / times.length;
        setBench({ fps: 1000 / avg, p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0, min: 1000 / (sorted[sorted.length - 1] ?? 1), scale: g.engine.stats.scale, backend: g.engine.backend, preset: g.engine.quality.id, draws: g.engine.stats.drawCalls, tris: g.engine.stats.triangles, mem: ledger.total() / 1048576 });
      }
    };
    g.frameHooks.add(hook);
  };
  const benchText = bench ? `Benchmark 60 s: ${bench.fps.toFixed(1)} fps medios · p95 ${bench.p95.toFixed(1)} ms · mín ${bench.min.toFixed(1)} fps · ${bench.backend}/${bench.preset} · escala ${bench.scale.toFixed(2)} · ${bench.draws} dc · ${bench.tris} tris · ${bench.mem.toFixed(0)} MB` : '';
  return (
    <div class="diag">
      <div class="row"><b class="grow">{t('d.title')}</b><button class="btn small" onClick={() => ui.set({ diag: false })}>{t('d.close')}</button></div>
      <div class="g">
        <span>FPS {s?.fps.toFixed(1)}</span><span>frame {s?.frameMs.toFixed(1)} ms</span><span>cpu {s?.cpuMs.toFixed(1)} ms</span>
        <span>dc {s?.drawCalls}</span><span>tris {s?.triangles}</span><span>escala {s?.scale.toFixed(2)}</span>
        <span>{e?.backend}</span><span>{e?.quality.id}</span><span>sim {g?.client.simMs.toFixed(2)} ms</span>
        <span>{t('d.mem')} {(ledger.total() / 1048576).toFixed(1)} MB</span><span>v{__APP_VERSION__}</span><span>{__BUILD_HASH__}</span>
      </div>
      <div class="hist">{hist.map((v, i) => <i key={i} style={{ height: `${v / hmax * 100}%` }} title={`${i * 2} ms`} />)}</div>
      <div>SW: {sw}</div>
      {soak.degraded && <div style={{ color: 'var(--amber)', margin: '8px 0' }}>{t('d.degraded')}
        <div class="actions"><button class="btn small" onClick={() => void saveNow().then(() => location.reload())}>{t('d.restartEngine')}</button><button class="btn small" onClick={() => { updateSettings({ backend: 'webgl2' }); void saveNow().then(() => location.reload()); }}>{t('d.toWebgl')}</button></div></div>}
      <div class="actions">
        <button class="btn small" onClick={() => void navigator.clipboard?.writeText(report(benchText)).then(() => toast(t('d.copied'), 'good')).catch(() => toast(report(benchText).slice(0, 200), 'info'))}>{t('d.copy')}</button>
        <button class="btn small" disabled={running > 0} onClick={runBench}>{running ? t('d.benchRun', { s: running }) : t('d.bench')}</button>
        <button class="btn small" onClick={clearErrors}>✕ {t('d.errors')}</button>
      </div>
      {bench && <div class="card" style={{ marginTop: '10px', fontFamily: 'var(--font)' }}><b>{t('d.result')}</b><div style={{ fontSize: '28px', fontWeight: 800 }}>{bench.fps.toFixed(1)} fps</div><div class="t2">{benchText}</div></div>}
      <div class="sec">{t('d.errors')}</div>
      {errors.length ? <pre>{errors.map((x) => `${new Date(x.t).toLocaleTimeString()} ${x.kind}: ${x.msg}`).join('\n')}</pre> : <div class="t2">{t('d.none')}</div>}
    </div>
  );
}
