import { t } from '../i18n';
import type { SimEvent } from '../sim/ctx';
import { AIRCRAFT } from '../sim/data/aircraft';
import type { Game } from '../game/Game';
import { getSettings } from '../platform/settings';

type Vols = { master: number; music: number; sfx: number; radio: number; ambience: number };

interface EngineVoice { src: AudioBufferSourceNode; osc: OscillatorNode; filt: BiquadFilterNode; gain: GainNode; pan: PannerNode; id: number }

/**
 * Audio 100 % procedural con Web Audio: buses, voces de motor posicionales reutilizadas,
 * radio con squelch, ambiente (viento, pájaros, grillos, lluvia, truenos) y música adaptativa.
 */
class AudioSystem {
  ctx: AudioContext | null = null;
  private bus: Record<keyof Vols, GainNode> | null = null;
  private noise: AudioBuffer | null = null;
  private voices: EngineVoice[] = [];
  private amb: { wind: GainNode; windF: BiquadFilterNode; rain: GainNode; night: GainNode } | null = null;
  private vols: Vols = getSettings().vol;
  private musicT = 0; private chord = 0; private tension = 0;
  private birdT = 0;
  private unlocked = false;

  constructor() {
    const unlock = () => { this.unlock(); };
    window.addEventListener('pointerdown', unlock, { once: false, passive: true });
    window.addEventListener('keydown', unlock, { once: false });
  }

  unlock(): void {
    if (this.unlocked && this.ctx?.state === 'running') return;
    try {
      if (!this.ctx) this.init();
      void this.ctx!.resume();
      this.unlocked = true;
    } catch (err) { console.warn('Audio no disponible', err); }
  }

  private init(): void {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    const master = ctx.createGain(); master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(master);
    const mk = () => { const g = ctx.createGain(); g.connect(comp); return g; };
    this.bus = { master, music: mk(), sfx: mk(), radio: mk(), ambience: mk() };
    // Ruido blanco/rosa precalculado (2 s) compartido por todas las fuentes.
    const len = ctx.sampleRate * 2; const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16; }
    this.noise = buf;
    for (let i = 0; i < 4; i++) this.voices.push(this.makeVoice());
    // Ambiente
    const loop = (gain: number, type: BiquadFilterType, freq: number, q = 0.7) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = 0.7 + Math.random() * 0.3;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gain; s.connect(f).connect(g).connect(this.bus!.ambience); s.start();
      return { g, f };
    };
    const wind = loop(0.2, 'lowpass', 400), rain = loop(0, 'highpass', 2500), night = loop(0, 'bandpass', 4200, 9);
    this.amb = { wind: wind.g, windF: wind.f, rain: rain.g, night: night.g };
    this.setVolumes(this.vols);
  }

  private makeVoice(): EngineVoice {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 120;
    const filt = ctx.createBiquadFilter(); filt.type = 'bandpass'; filt.frequency.value = 600; filt.Q.value = 0.8;
    const og = ctx.createGain(); og.gain.value = 0.08;
    const gain = ctx.createGain(); gain.gain.value = 0;
    const pan = ctx.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = 60; pan.rolloffFactor = 1.1; pan.maxDistance = 6000;
    src.connect(filt); osc.connect(og).connect(filt); filt.connect(gain).connect(pan).connect(this.bus!.sfx);
    src.start(); osc.start();
    return { src, osc, filt, gain, pan, id: -1 };
  }

  setVolumes(v: Vols): void {
    this.vols = v;
    if (!this.bus || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.bus.master.gain.setTargetAtTime(v.master, now, 0.05);
    this.bus.music.gain.setTargetAtTime(v.music * 0.5, now, 0.05);
    this.bus.sfx.gain.setTargetAtTime(v.sfx, now, 0.05);
    this.bus.radio.gain.setTargetAtTime(v.radio, now, 0.05);
    this.bus.ambience.gain.setTargetAtTime(v.ambience, now, 0.05);
  }

  suspend(): void { void this.ctx?.suspend(); }
  resume(): void { if (this.unlocked) void this.ctx?.resume(); }

  /** Cada frame: oyente en la cámara, voces de motor para los aviones más cercanos, ambiente y música. */
  frame(g: Game, dt: number): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running' || !g.world) return;
    const cam = g.engine.rig.camera; const L = ctx.listener;
    const fwd = { x: 0, y: 0, z: -1 }; const e = cam.matrixWorld.elements;
    fwd.x = -e[8]!; fwd.y = -e[9]!; fwd.z = -e[10]!;
    if (L.positionX) { L.positionX.value = cam.position.x; L.positionY.value = cam.position.y; L.positionZ.value = cam.position.z; L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z; L.upX.value = e[4]!; L.upY.value = e[5]!; L.upZ.value = e[6]!; }
    else L.setPosition(cam.position.x, cam.position.y, cam.position.z);
    const poses = [...g.world.aircraft.poses].filter((p) => p.rpm > 0.05).sort((a, b) => cam.position.distanceToSquared({ x: a.x, y: a.y, z: a.z } as never) - cam.position.distanceToSquared({ x: b.x, y: b.y, z: b.z } as never));
    const now = ctx.currentTime;
    this.voices.forEach((v, i) => {
      const p = poses[i];
      if (!p) { v.gain.gain.setTargetAtTime(0, now, 0.3); return; }
      const type = AIRCRAFT[p.fam];
      const jet = type.engineKind === 'jet';
      v.pan.positionX.value = p.x; v.pan.positionY.value = p.y; v.pan.positionZ.value = p.z;
      const rpm = p.rpm;
      v.osc.type = jet ? 'sawtooth' : 'square';
      v.osc.frequency.setTargetAtTime(jet ? 180 + rpm * 900 : 40 + rpm * 70, now, 0.4);
      v.filt.frequency.setTargetAtTime(jet ? 500 + rpm * 2500 : 180 + rpm * 500, now, 0.4);
      v.gain.gain.setTargetAtTime(Math.min(1.2, (0.15 + rpm * 0.9) * (type.mtow > 100 ? 1.3 : type.mtow < 5 ? 0.6 : 1)), now, 0.35);
    });
    // Ambiente según clima y hora
    const s = g.client.ui;
    if (s && this.amb) {
      const night = s.night ? 1 : 0;
      this.amb.wind.gain.setTargetAtTime(0.05 + Math.min(0.5, s.weather.windKt / 60) + s.weather.storm * 0.2, now, 1);
      this.amb.windF.frequency.setTargetAtTime(250 + s.weather.windKt * 18, now, 1);
      this.amb.rain.gain.setTargetAtTime(s.weather.rain * 0.45 + s.weather.snow * 0.08, now, 1);
      this.amb.night.gain.setTargetAtTime(night * (1 - s.weather.rain) * 0.025, now, 2);
      this.birdT -= dt;
      if (!night && s.weather.rain < 0.2 && this.birdT <= 0) { this.birdT = 2 + Math.random() * 6; this.chirp(); }
      // Tensión operativa → música
      const pending = s.flights.filter((f) => (f.state === 'approach' && !f.cleared.land) || f.state === 'ready' || f.state === 'holding' || (f.state === 'vacated' && f.stand < 0)).length;
      this.tension += ((Math.min(1, pending / 4)) - this.tension) * Math.min(1, dt * 0.5);
    }
    this.music(dt);
    if (g.world.lightning > 0.95) this.thunder();
  }

  private env(g: GainNode, peak: number, a: number, d: number): void {
    const now = this.ctx!.currentTime; g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(peak, now + a); g.gain.exponentialRampToValueAtTime(0.0001, now + a + d);
  }
  private tone(freq: number, dur: number, type: OscillatorType, bus: keyof Vols, peak = 0.2, at = 0, glide = 0): void {
    const ctx = this.ctx!; const o = ctx.createOscillator(); o.type = type; const g = ctx.createGain();
    const t0 = ctx.currentTime + at;
    o.frequency.setValueAtTime(freq, t0); if (glide) o.frequency.exponentialRampToValueAtTime(freq * glide, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.bus![bus]); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  private burst(dur: number, type: BiquadFilterType, freq: number, peak: number, bus: keyof Vols = 'sfx', q = 1): void {
    const ctx = this.ctx!; const s = ctx.createBufferSource(); s.buffer = this.noise; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); s.connect(f).connect(g).connect(this.bus![bus]); this.env(g, peak, 0.005, dur); s.start(); s.stop(ctx.currentTime + dur + 0.1);
  }
  private chirp(): void { const f = 2800 + Math.random() * 1800; for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) this.tone(f, 0.08, 'sine', 'ambience', 0.03, i * 0.12, 1.3); }
  private thunderCd = 0;
  private thunder(): void { if (!this.ctx || this.ctx.currentTime < this.thunderCd) return; this.thunderCd = this.ctx.currentTime + 4; setTimeout(() => this.burst(3.5, 'lowpass', 140, 0.9, 'ambience'), 600 + Math.random() * 1500); }

  /** Radio: squelch + "voz" sintética (formantes) y subtítulo. */
  radio(text: string): void {
    window.dispatchEvent(new CustomEvent('holdline-radio', { detail: text }));
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.burst(0.08, 'bandpass', 2200, 0.25, 'radio', 2);
    const ctx = this.ctx; const dur = Math.min(2.6, 0.5 + text.length * 0.035);
    const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 6; const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 3;
    const g = ctx.createGain(); g.gain.value = 0;
    s.connect(f1).connect(f2).connect(g).connect(this.bus!.radio);
    const t0 = ctx.currentTime + 0.08;
    for (let k = 0; k < dur / 0.09; k++) {
      const tt = t0 + k * 0.09; f1.frequency.setValueAtTime(500 + Math.random() * 900, tt); f2.frequency.setValueAtTime(1100 + Math.random() * 1400, tt);
      g.gain.setValueAtTime(Math.random() < 0.15 ? 0.02 : 0.5, tt);
    }
    g.gain.setValueAtTime(0, t0 + dur);
    s.start(t0); s.stop(t0 + dur + 0.05);
    setTimeout(() => this.burst(0.12, 'bandpass', 2600, 0.2, 'radio', 2), (dur + 0.1) * 1000);
  }

  event(e: SimEvent, g: Game): void {
    if (!this.ctx || this.ctx.state !== 'running') { if (e.k === 'clear') this.radioFor(e, g); return; }
    const near = (x?: number, z?: number) => (x === undefined || z === undefined ? 1 : Math.max(0.05, 1 - Math.hypot(x - g.engine.rig.target.x, z - g.engine.rig.target.z) / 2500));
    switch (e.k) {
      case 'touchdown': this.burst(0.25, 'highpass', 1800, 0.35 * near(e.x, e.z)); this.burst(0.4, 'lowpass', 120, 0.5 * near(e.x, e.z)); break;
      case 'goaround': this.tone(880, 0.18, 'square', 'sfx', 0.06); this.tone(660, 0.25, 'square', 'sfx', 0.06, 0.2); this.radioFor(e, g); break;
      case 'clear': this.tone(1320, 0.05, 'sine', 'sfx', 0.08); this.radioFor(e, g); break;
      case 'money': this.tone(1760, 0.06, 'triangle', 'sfx', 0.03 * near(e.x, e.z)); break;
      case 'build': this.burst(0.35, 'lowpass', 300, 0.5); this.tone(220, 0.25, 'triangle', 'sfx', 0.12, 0, 0.6); break;
      case 'objective': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.35, 'triangle', 'sfx', 0.1, i * 0.09)); break;
      case 'phase': [261, 329, 392, 523, 659].forEach((f, i) => this.tone(f, 1.6, 'sawtooth', 'music', 0.06, i * 0.05)); break;
      case 'dayReport': [392, 523].forEach((f, i) => this.tone(f, 0.5, 'sine', 'sfx', 0.08, i * 0.12)); break;
      case 'event': this.tone(440, 0.3, 'sine', 'sfx', 0.08); this.tone(554, 0.3, 'sine', 'sfx', 0.08, 0.15); break;
      case 'liftoff': break;
      case 'rating': {
        const stars = e.v ?? 1; const streak = Number((e.s ?? '0').split(':')[0]);
        const base = 523 * Math.pow(2, Math.min(streak, 8) / 12);
        for (let i = 0; i < stars; i++) this.tone(base * Math.pow(2, i * 4 / 12), 0.22, 'triangle', 'sfx', 0.1, i * 0.08);
        break;
      }
      default: break;
    }
  }

  private radioFor(e: SimEvent, g: Game): void {
    if (!getSettings().subtitles && (!this.ctx || this.ctx.state !== 'running')) return;
    const f = g.client.ui?.flights.find((x) => x.id === e.id); if (!f) return;
    const rwy = g.client.ui?.runway.name ?? '';
    const key = e.k === 'goaround' ? 'radio.goaround' : e.s === 'land' ? 'radio.land' : e.s === 'stand' ? 'radio.stand' : e.s === 'taxi' ? 'radio.taxi' : 'radio.takeoff';
    const stName = e.s === 'stand' ? g.client.ui?.stands.find((x) => x.id === f.stand)?.name ?? '' : '';
    this.radio(t(key, { cs: f.cs, rwy, st: stName || f.standName }));
  }

  /** Música generativa: progresión lenta de acordes; la tensión añade pulso y abre el filtro. */
  private music(dt: number): void {
    const ctx = this.ctx!; this.musicT -= dt;
    if (this.musicT > 0) return;
    const prog = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 66]];
    const notes = prog[this.chord++ % prog.length]!;
    const dur = 8 - this.tension * 3; this.musicT = dur;
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 500 + this.tension * 1800; filt.connect(this.bus!.music);
    for (const n of notes) {
      const f = 440 * Math.pow(2, (n - 69) / 12);
      for (const det of [-4, 4]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
        const g = ctx.createGain(); const t0 = ctx.currentTime;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.018, t0 + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 1.1);
        o.connect(g).connect(filt); o.start(t0); o.stop(t0 + dur * 1.15);
      }
    }
    if (this.tension > 0.3) for (let k = 0; k < Math.floor(dur * 2); k++) this.tone(440 * Math.pow(2, (notes[k % 4]! + 12 - 69) / 12), 0.12, 'triangle', 'music', 0.02 + this.tension * 0.03, k * 0.5);
  }
}

export const audio = new AudioSystem();
