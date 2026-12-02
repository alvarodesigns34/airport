import { NeutralToneMapping, Color, PCFShadowMap, Plane, Raycaster, Scene, Vector2, Vector3 } from 'three';
import { RenderPipeline, WebGPURenderer } from 'three/webgpu';
import { pass, uniform, vec3, vec4, mix, float, dot, renderOutput } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { CameraRig } from './CameraRig';
import { ledger } from './ledger';
import { PRESETS, type PresetId, type Quality } from './quality';

export type Backend = 'auto' | 'webgpu' | 'webgl2';

export interface FrameStats { fps: number; frameMs: number; cpuMs: number; drawCalls: number; triangles: number; scale: number; hist: number[]; memMB: number; creations: number }

/**
 * Motor de render: renderer (WebGPU o WebGL2), pipeline de post, escalado dinámico
 * de resolución y métricas. Los recursos se crean una vez y se reutilizan.
 */
export class Engine {
  renderer!: WebGPURenderer;
  scene = new Scene();
  rig: CameraRig;
  pipeline!: RenderPipeline;
  private postNodes: Array<{ dispose(): void }> = [];
  quality: Quality;
  backend: 'webgpu' | 'webgl2' = 'webgl2';
  canvas: HTMLCanvasElement;
  scale = 0.75;
  stats: FrameStats = { fps: 0, frameMs: 0, cpuMs: 0, drawCalls: 0, triangles: 0, scale: 0.75, hist: new Array(30).fill(0), memMB: 0, creations: 0 };
  /** Uniforms de gradación (hora y clima). */
  grade = { exposure: uniform(1.0), saturation: uniform(1.0), tint: uniform(new Color(1, 1, 1)), lift: uniform(new Color(0, 0, 0)) };
  bloomNode: ReturnType<typeof bloom> | null = null;
  private frameTimes: number[] = [];
  private lastScaleChange = 0;
  private raycaster = new Raycaster();
  private ground = new Plane(new Vector3(0, 1, 0), 0);
  lost = false;
  onLost: ((reason: string) => void) | null = null;
  fixedScale: number | null = null;

  constructor(canvas: HTMLCanvasElement, preset: PresetId) {
    this.canvas = canvas;
    this.quality = PRESETS[preset];
    this.rig = new CameraRig(canvas.clientWidth / Math.max(1, canvas.clientHeight));
    this.scale = (this.quality.scaleMin + this.quality.scaleMax) / 2;
  }

  async init(backend: Backend): Promise<void> {
    const wantGpu = backend !== 'webgl2' && typeof navigator !== 'undefined' && 'gpu' in navigator;
    let renderer: WebGPURenderer;
    try {
      renderer = new WebGPURenderer({ canvas: this.canvas, antialias: false, forceWebGL: !wantGpu, powerPreference: 'high-performance', alpha: false });
      await renderer.init();
    } catch (err) {
      console.warn('WebGPU no disponible, usando WebGL2', err);
      renderer = new WebGPURenderer({ canvas: this.canvas, antialias: false, forceWebGL: true, powerPreference: 'high-performance', alpha: false });
      await renderer.init();
    }
    this.renderer = renderer;
    const be = renderer.backend as unknown as { isWebGPUBackend?: boolean; device?: { lost?: Promise<{ reason: string; message: string }> } };
    this.backend = be.isWebGPUBackend ? 'webgpu' : 'webgl2';
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = this.quality.shadows;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.info.autoReset = true;
    // Pérdida de dispositivo / contexto
    if (be.device?.lost) be.device.lost.then((info) => { this.lost = true; this.onLost?.(`webgpu:${info.reason}:${info.message}`); }).catch(() => undefined);
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.onLost?.('webgl:contextlost'); });
    this.buildPipeline();
    this.resize();
  }

  buildPipeline(): void {
    const q = this.quality;
    // Al cambiar de preset se libera el pipeline anterior (render targets de la escena, bloom y AA).
    for (const n of this.postNodes) n.dispose();
    this.postNodes = [];
    this.pipeline?.dispose();
    this.bloomNode = null;
    const pipeline = new RenderPipeline(this.renderer);
    const scenePass = pass(this.scene, this.rig.camera);
    const color = scenePass.getTextureNode('output');
    let hdr = color.rgb;
    if (q.bloom) {
      const b = bloom(color, 0.5, 0.35, 0.9);
      b.setResolutionScale(q.bloomScale);
      this.bloomNode = b; this.postNodes.push(b);
      hdr = hdr.add(b.rgb);
    }
    // Gradación por hora/clima (en HDR): exposición, saturación, tinte y lift.
    const g = this.grade;
    const exposed = hdr.mul(g.exposure);
    const luma = dot(exposed, vec3(0.2126, 0.7152, 0.0722));
    const saturated = mix(vec3(luma, luma, luma), exposed, g.saturation);
    const graded = vec4(saturated.mul(g.tint).add(g.lift.mul(float(1).sub(luma.clamp(0, 1)))), 1);
    // Tonemapping y espacio de color antes del antialiasing (FXAA/SMAA trabajan en LDR).
    pipeline.outputColorTransform = false;
    const ldr = renderOutput(graded);
    const aa = q.aa === 'fxaa' ? fxaa(ldr) : q.aa === 'smaa' ? smaa(ldr) : ldr;
    pipeline.outputNode = aa;
    this.postNodes = [...this.postNodes, scenePass, ...('dispose' in aa ? [aa as unknown as { dispose(): void }] : [])];
    this.pipeline = pipeline;
  }

  setPreset(id: PresetId): void {
    this.quality = PRESETS[id];
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.scale = Math.min(Math.max(this.scale, this.quality.scaleMin), this.quality.scaleMax);
    this.buildPipeline();
    this.resize();
  }

  get dpr(): number { return Math.min(window.devicePixelRatio || 1, this.quality.maxDpr); }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    const s = this.fixedScale ?? this.scale;
    this.renderer.setPixelRatio(this.dpr * s);
    this.renderer.setSize(w, h, false);
    this.rig.camera.aspect = w / Math.max(1, h);
    this.rig.camera.updateProjectionMatrix();
  }

  /** Escalado dinámico: escalones con histéresis cada ~1,5 s (sin crear recursos por frame). */
  private adaptScale(now: number): void {
    if (this.fixedScale !== null) return;
    if (now - this.lastScaleChange < 1500 || this.frameTimes.length < 30) return;
    const target = 1000 / this.quality.fpsCap;
    const sorted = [...this.frameTimes].sort((a, b) => a - b);
    const p80 = sorted[Math.floor(sorted.length * 0.8)]!;
    let next = this.scale;
    if (p80 > target * 1.12) next = Math.max(this.quality.scaleMin, this.scale - 0.05);
    else if (p80 < target * 0.8) next = Math.min(this.quality.scaleMax, this.scale + 0.05);
    if (Math.abs(next - this.scale) > 1e-3) { this.scale = next; this.lastScaleChange = now; this.resize(); }
  }

  private lastFrame = 0;
  /** Devuelve false si el frame se ha saltado por el límite de fps. */
  shouldRender(now: number): boolean {
    const minDt = 1000 / this.quality.fpsCap - 2;
    if (this.lastFrame && now - this.lastFrame < minDt) return false;
    return true;
  }

  render(now: number): void {
    if (this.lost) return;
    const dt = this.lastFrame ? now - this.lastFrame : 16.7;
    this.lastFrame = now;
    const t0 = performance.now();
    this.pipeline.render();
    const cpu = performance.now() - t0;
    this.frameTimes.push(dt); if (this.frameTimes.length > 90) this.frameTimes.shift();
    const info = this.renderer.info.render;
    const st = this.stats;
    st.frameMs = st.frameMs * 0.9 + dt * 0.1; st.fps = 1000 / Math.max(1, st.frameMs);
    st.cpuMs = st.cpuMs * 0.9 + cpu * 0.1;
    st.drawCalls = info.drawCalls; st.triangles = info.triangles; st.scale = this.fixedScale ?? this.scale;
    st.memMB = ledger.total() / 1048576; st.creations = ledger.creations;
    const bin = Math.min(29, Math.floor(dt / 2));
    st.hist[bin] = (st.hist[bin] ?? 0) + 1;
    this.adaptScale(now);
  }

  /** Punto del suelo bajo una coordenada de pantalla (CSS px). */
  groundAt(sx: number, sy: number, y = 0): Vector3 | null {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new Vector2(((sx - r.left) / r.width) * 2 - 1, -((sy - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.rig.camera);
    this.ground.constant = -y;
    const out = new Vector3();
    return this.raycaster.ray.intersectPlane(this.ground, out) ? out : null;
  }

  /** Proyecta un punto del mundo a pantalla (CSS px). */
  project(x: number, y: number, z: number): [number, number, boolean] {
    const v = new Vector3(x, y, z).project(this.rig.camera);
    const r = this.canvas.getBoundingClientRect();
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height, v.z < 1 && v.z > -1];
  }

  dispose(): void { this.renderer.dispose(); }
}
