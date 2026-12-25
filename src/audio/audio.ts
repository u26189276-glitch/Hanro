import type { StrokeType } from '../match/types';
import { SONGS, type Song } from './songs';

export interface Volumes {
  master: number;
  music: number;
  sfx: number;
  crowd: number;
}
export type SongId = keyof typeof SONGS;

const SEMI: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const freq = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
export function midiOf(note: string): number {
  const m = /^([A-G]#?)(\d)$/.exec(note);
  if (!m) throw new Error(`bad note ${note}`);
  return SEMI[m[1]!]! + (Number(m[2]) + 1) * 12;
}

/** All sound is made here from oscillators and noise. Nothing is loaded from a file. */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private sfx!: GainNode;
  private crowd!: GainNode;
  private crowdSwell!: GainNode;
  private noise!: AudioBuffer;
  private waves = new Map<number, PeriodicWave>();
  private song: SongId | null = null;
  private step = 0;
  private nextAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private crowdOn = false;
  private duckUntil = 0;
  vol: Volumes = { master: 0.8, music: 0.6, sfx: 0.9, crowd: 0.7 };

  /** Browsers only allow sound after a tap or key press. */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.build(new AC());
    }
    if (this.ctx!.state === 'suspended') void this.ctx!.resume();
  }

  private build(ctx: AudioContext): void {
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(comp);
    for (const k of ['music', 'sfx', 'crowd'] as const) {
      this[k] = ctx.createGain();
      this[k].connect(this.master);
    }
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let s = 1;
    for (let i = 0; i < d.length; i++) {
      s = (s * 16807) % 2147483647;
      d[i] = (s / 2147483647) * 2 - 1;
    }
    this.crowdSwell = ctx.createGain();
    this.crowdSwell.gain.value = 0;
    this.crowdSwell.connect(this.crowd);
    for (const [f, q, g] of [[420, 0.7, 0.5], [900, 0.9, 0.28], [1900, 1.2, 0.08]] as const) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.playbackRate.value = 0.7 + f / 4000;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      const gn = ctx.createGain();
      gn.gain.value = g;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.13 + f / 9000;
      const lg = ctx.createGain();
      lg.gain.value = g * 0.35;
      lfo.connect(lg).connect(gn.gain);
      lfo.start();
      src.connect(bp).connect(gn).connect(this.crowdSwell);
      src.start();
    }
    this.applyVolumes();
    this.nextAt = ctx.currentTime + 0.05;
    this.timer ??= setInterval(() => this.pump(), 60);
    if (this.crowdOn) this.crowdLevel(true);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void ctx.suspend();
      else void ctx.resume();
    });
  }

  setVolumes(v: Volumes): void {
    this.vol = { ...v };
    if (this.ctx) this.applyVolumes();
  }
  private applyVolumes(): void {
    const t = this.ctx!.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.02);
    this.music.gain.setTargetAtTime(this.vol.music * 0.8, t, 0.02);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.02);
    this.crowd.gain.setTargetAtTime(this.vol.crowd, t, 0.02);
  }

  // ---- music ----------------------------------------------------------------------------------

  play(id: SongId | null): void {
    if (this.song === id) return;
    this.song = id;
    this.step = 0;
    if (this.ctx) this.nextAt = this.ctx.currentTime + 0.08;
  }
  private pump(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.song) return;
    if (this.nextAt < ctx.currentTime - 0.5) this.nextAt = ctx.currentTime + 0.05;
    const s = SONGS[this.song];
    const len = 30 / s.bpm;
    while (this.nextAt < ctx.currentTime + 0.2) {
      this.playStep(s, this.step, this.nextAt, len);
      this.nextAt += len;
      this.step = (this.step + 1) % (s.chords.length * 8);
    }
  }
  private playStep(s: Song, step: number, t: number, len: number): void {
    const bar = Math.floor(step / 8);
    const i = step % 8;
    const chord = s.chords[bar]!;
    const minor = chord.endsWith('m');
    const root = midiOf((minor ? chord.slice(0, -1) : chord) + '3');
    const soft = t < this.duckUntil ? 0.35 : 1;
    const leadBar = s.lead[bar % s.lead.length]!.split(/\s+/);
    const tok = leadBar[i]!;
    if (tok !== '.' && tok !== '-') {
      let hold = 1;
      while (i + hold < 8 && leadBar[i + hold] === '-') hold++;
      this.tone(this.music, 'pulse', freq(midiOf(tok)), t, len * hold * 0.95, s.leadGain * soft, { duty: s.leadDuty, vibrato: hold > 2 ? 5 : 0 });
    }
    const b = s.bass.split(' ')[i]!;
    if (b !== '.') {
      const n = root - 12 + (b === '5' ? 7 : b === '8' ? 12 : 0);
      this.tone(this.music, 'triangle', freq(n), t, len * 0.9, 0.24 * soft);
    }
    const tri = [0, minor ? 3 : 4, 7, 12];
    if (s.arp === 'up') {
      for (let k = 0; k < 2; k++) this.tone(this.music, 'pulse', freq(root + 12 + tri[(i * 2 + k) % 4]!), t + (k * len) / 2, len * 0.42, 0.035 * soft, { duty: 0.5 });
    } else if (s.arp === 'pulse' && i % 2 === 0) {
      for (const k of tri.slice(0, 3)) this.tone(this.music, 'pulse', freq(root + 12 + k), t, len * 1.6, 0.022 * soft, { duty: 0.5 });
    }
    if (s.drums.kick[i] === 'x') this.thump(this.music, t, 130, 42, 0.13, 0.4 * soft);
    if (s.drums.snare[i] === 'x') this.hiss(this.music, t, 0.11, 0.14 * soft, 1800, 'highpass');
    if (s.drums.hat[i] === 'x') this.hiss(this.music, t, 0.03, (i % 2 ? 0.035 : 0.055) * soft, 7000, 'highpass');
  }

  // ---- building blocks ------------------------------------------------------------------------

  private wave(duty: number): PeriodicWave {
    let w = this.waves.get(duty);
    if (!w) {
      const n = 32;
      const re = new Float32Array(n);
      const im = new Float32Array(n);
      for (let k = 1; k < n; k++) re[k] = (2 / (k * Math.PI)) * Math.sin(Math.PI * k * duty);
      w = this.ctx!.createPeriodicWave(re, im);
      this.waves.set(duty, w);
    }
    return w;
  }
  private tone(out: AudioNode, type: 'pulse' | 'triangle' | 'sine' | 'square', f: number, t: number, dur: number, gain: number, o: { duty?: number; to?: number; vibrato?: number } = {}): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    if (type === 'pulse') osc.setPeriodicWave(this.wave(o.duty ?? 0.5));
    else osc.type = type;
    osc.frequency.setValueAtTime(f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.006);
    g.gain.setValueAtTime(gain * 0.8, t + dur * 0.6);
    g.gain.linearRampToValueAtTime(0, t + dur);
    if (o.vibrato) {
      const l = ctx.createOscillator();
      l.frequency.value = 5.5;
      const lg = ctx.createGain();
      lg.gain.value = o.vibrato;
      l.connect(lg).connect(osc.frequency);
      l.start(t + 0.12);
      l.stop(t + dur);
    }
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
  private thump(out: AudioNode, t: number, from: number, to: number, dur: number, gain: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  private hiss(out: AudioNode, t: number, dur: number, gain: number, f: number, type: BiquadFilterType, to?: number): void {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const fl = ctx.createBiquadFilter();
    fl.type = type;
    fl.frequency.setValueAtTime(f, t);
    if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(fl).connect(g).connect(out);
    s.start(t, (t * 7.3) % 1.5, dur + 0.05);
  }
  private get now(): number {
    return this.ctx!.currentTime;
  }
  private get on(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }
  private notes(list: [string, number, number][], gain: number, duty = 0.25): void {
    const t = this.now;
    this.duckUntil = t + 1.6;
    for (const [n, at, d] of list) this.tone(this.sfx, 'pulse', freq(midiOf(n)), t + at, d, gain, { duty });
  }

  // ---- interface ------------------------------------------------------------------------------

  ui(kind: 'tap' | 'ok' | 'back' | 'no' | 'coin' | 'move'): void {
    if (!this.on) return;
    const t = this.now;
    const p = (f: number, at: number, d: number, g = 0.09, duty = 0.5): void => this.tone(this.sfx, 'pulse', f, t + at, d, g, { duty });
    if (kind === 'tap') p(620, 0, 0.04);
    else if (kind === 'move') p(440, 0, 0.025, 0.04);
    else if (kind === 'ok') (p(660, 0, 0.05), p(990, 0.05, 0.09));
    else if (kind === 'back') (p(520, 0, 0.05), p(390, 0.05, 0.07));
    else if (kind === 'no') (p(190, 0, 0.09, 0.12), p(160, 0.1, 0.13, 0.12));
    else (p(988, 0, 0.06, 0.1, 0.25), p(1319, 0.06, 0.2, 0.1, 0.25));
  }

  // ---- match ----------------------------------------------------------------------------------

  strike(type: StrokeType, power: number): void {
    if (!this.on) return;
    const t = this.now;
    if (type === 'push') {
      this.thump(this.sfx, t, 260, 150, 0.06, 0.28);
      this.hiss(this.sfx, t, 0.05, 0.08, 1400, 'bandpass');
    } else if (type === 'aerial' || type === 'flick') {
      this.hiss(this.sfx, t, 0.16, 0.2, 700, 'bandpass', 3400);
      this.thump(this.sfx, t + 0.03, 340, 190, 0.07, 0.3);
    } else {
      const g = 0.3 + power * 0.35;
      this.thump(this.sfx, t, 520 + power * 200, 130, 0.07, g);
      this.hiss(this.sfx, t, 0.045 + power * 0.03, g * 0.75, 2600, 'bandpass');
      if (type === 'hit' || type === 'reverse') this.tone(this.sfx, 'square', 1180, t, 0.025, 0.1);
    }
  }
  trap(): void {
    if (!this.on) return;
    this.thump(this.sfx, this.now, 210, 120, 0.05, 0.2);
  }
  tackle(): void {
    if (!this.on) return;
    const t = this.now;
    this.thump(this.sfx, t, 300, 80, 0.09, 0.45);
    this.hiss(this.sfx, t, 0.09, 0.25, 1100, 'bandpass');
    this.thump(this.sfx, t + 0.05, 420, 200, 0.04, 0.25);
  }
  dodge(): void {
    if (!this.on) return;
    this.hiss(this.sfx, this.now, 0.14, 0.16, 500, 'bandpass', 2600);
  }
  warn(): void {
    if (!this.on) return;
    const t = this.now;
    this.tone(this.sfx, 'pulse', 880, t, 0.05, 0.12, { duty: 0.125 });
    this.tone(this.sfx, 'pulse', 1175, t + 0.06, 0.07, 0.12, { duty: 0.125 });
  }
  save(): void {
    if (!this.on) return;
    const t = this.now;
    this.thump(this.sfx, t, 190, 60, 0.16, 0.65);
    this.hiss(this.sfx, t, 0.1, 0.2, 500, 'lowpass');
    this.swell(0.5, 0.9);
  }
  post(): void {
    if (!this.on) return;
    const t = this.now;
    for (const [f, g] of [[1480, 0.16], [2210, 0.1], [3020, 0.05]] as const) this.tone(this.sfx, 'sine', f, t, 0.6, g);
    this.thump(this.sfx, t, 400, 180, 0.06, 0.4);
    this.swell(0.6, 0.8);
  }
  whistle(kind: 'short' | 'long' | 'double' = 'short'): void {
    if (!this.on) return;
    const blow = (at: number, d: number): void => {
      const t = this.now + at;
      const ctx = this.ctx!;
      for (const f of [2350, 2480]) {
        const o = ctx.createOscillator();
        o.type = 'square';
        o.frequency.value = f;
        const trill = ctx.createOscillator();
        trill.frequency.value = 34;
        const tg = ctx.createGain();
        tg.gain.value = 60;
        trill.connect(tg).connect(o.frequency);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.045, t + 0.02);
        g.gain.setValueAtTime(0.045, t + d - 0.04);
        g.gain.linearRampToValueAtTime(0, t + d);
        o.connect(g).connect(this.sfx);
        o.start(t);
        trill.start(t);
        o.stop(t + d);
        trill.stop(t + d);
      }
    };
    if (kind === 'short') blow(0, 0.22);
    else if (kind === 'long') blow(0, 0.7);
    else (blow(0, 0.16), blow(0.24, 0.45));
  }
  hooter(): void {
    if (!this.on) return;
    const t = this.now;
    for (const f of [233, 294, 349]) this.tone(this.sfx, 'pulse', f, t, 0.9, 0.1, { duty: 0.25 });
  }
  net(): void {
    if (!this.on) return;
    const t = this.now;
    this.thump(this.sfx, t, 240, 90, 0.12, 0.6);
    this.hiss(this.sfx, t + 0.03, 0.4, 0.22, 3200, 'bandpass', 900);
  }
  goal(ours: boolean): void {
    if (!this.on) return;
    this.net();
    if (ours) {
      this.swell(1, 3.2);
      this.notes([['C5', 0.1, 0.1], ['E5', 0.2, 0.1], ['G5', 0.3, 0.1], ['C6', 0.4, 0.28], ['G5', 0.7, 0.1], ['C6', 0.8, 0.5]], 0.16);
    } else {
      this.swell(0.35, 1);
      this.notes([['G4', 0.1, 0.16], ['F4', 0.3, 0.16], ['D#4', 0.5, 0.16], ['D4', 0.7, 0.5]], 0.12, 0.5);
    }
  }
  jingle(kind: 'win' | 'lose' | 'draw' | 'trophy'): void {
    if (!this.on) return;
    if (kind === 'win') this.notes([['G4', 0, 0.12], ['C5', 0.13, 0.12], ['E5', 0.26, 0.12], ['G5', 0.39, 0.25], ['E5', 0.66, 0.12], ['G5', 0.8, 0.6]], 0.16);
    else if (kind === 'lose') this.notes([['E4', 0, 0.2], ['D4', 0.22, 0.2], ['C4', 0.44, 0.2], ['A3', 0.66, 0.7]], 0.14, 0.5);
    else if (kind === 'draw') this.notes([['E4', 0, 0.16], ['G4', 0.2, 0.16], ['E4', 0.4, 0.5]], 0.13, 0.5);
    else this.notes([['C5', 0, 0.14], ['C5', 0.15, 0.07], ['C5', 0.23, 0.07], ['E5', 0.32, 0.2], ['G5', 0.54, 0.2], ['C6', 0.76, 0.3], ['B5', 1.08, 0.14], ['C6', 1.24, 0.9]], 0.18);
  }
  tick(good: boolean): void {
    if (!this.on) return;
    this.tone(this.sfx, 'pulse', good ? 1047 : 330, this.now, good ? 0.09 : 0.14, 0.13, { duty: 0.25 });
  }

  // ---- crowd ----------------------------------------------------------------------------------

  crowdLevel(on: boolean, size = 0.6): void {
    this.crowdOn = on;
    if (!this.ctx) return;
    this.crowdBase = on ? 0.1 + size * 0.22 : 0;
    this.crowdSwell.gain.cancelScheduledValues(this.now);
    this.crowdSwell.gain.setTargetAtTime(this.crowdBase, this.now, 0.4);
  }
  private crowdBase = 0;
  swell(amount: number, seconds: number): void {
    if (!this.on || !this.crowdOn) return;
    const g = this.crowdSwell.gain;
    const t = this.now;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(this.crowdBase + amount * 0.8, t, 0.07);
    g.setTargetAtTime(this.crowdBase, t + seconds * 0.6, seconds * 0.45);
  }
}
export const audio = new GameAudio();
