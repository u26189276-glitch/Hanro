import Phaser from 'phaser';
import { PitchScene } from './pitchScene';
import { GoalScene } from './goalScene';
import { WORLD_H } from './ground';

/** One art pixel is always a whole number of device pixels. The view grows to fill the screen instead of stretching. */
export interface View {
  w: number;
  h: number;
  /** CSS pixels per art pixel. */
  u: number;
}
const MIN_W = 400;
const MIN_H = 232;

export function measure(): View {
  const dpr = window.devicePixelRatio || 1;
  const dw = Math.max(1, Math.round(window.innerWidth * dpr));
  const dh = Math.max(1, Math.round(window.innerHeight * dpr));
  let s = Math.max(1, Math.floor(Math.min(dw / MIN_W, dh / MIN_H)));
  // Rather a slightly tighter view than tiny players with empty sky above the ground.
  if (dh / s > WORLD_H && dw / (s + 1) >= 380 && dh / (s + 1) >= 190) s++;
  return { w: Math.ceil(dw / s), h: Math.ceil(dh / s), u: s / dpr };
}

/** Career screens carry more text, so they use smaller art pixels, but never letters under 15 CSS pixels high. */
export function menuUnit(): number {
  const dpr = window.devicePixelRatio || 1;
  const dw = window.innerWidth * dpr;
  const dh = window.innerHeight * dpr;
  const fit = Math.floor(Math.min(dw / 600, dh / 330));
  return Math.max(fit, Math.ceil(1.5 * dpr - 0.01), 1) / dpr;
}

export class Stage {
  readonly game: Phaser.Game;
  readonly pitch = new PitchScene();
  readonly goal = new GoalScene();
  view: View;
  private listeners = new Set<(v: View) => void>();
  readonly ready: Promise<void>;

  constructor(parent: HTMLElement) {
    this.view = measure();
    let boot!: () => void;
    this.ready = new Promise((r) => (boot = r));
    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: this.view.w,
      height: this.view.h,
      backgroundColor: '#12142b',
      pixelArt: true,
      roundPixels: true,
      banner: false,
      disableContextMenu: true,
      audio: { noAudio: true },
      input: { keyboard: false, mouse: false, touch: false, gamepad: false },
      scale: { mode: Phaser.Scale.NONE, zoom: this.view.u },
      scene: [this.pitch, this.goal],
      callbacks: { postBoot: () => boot() },
    });
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 120));
    this.applyCss();
  }

  onResize(f: (v: View) => void): void {
    this.listeners.add(f);
    f(this.view);
  }
  private resize(): void {
    const v = measure();
    if (v.w === this.view.w && v.h === this.view.h && v.u === this.view.u) return this.applyCss();
    this.view = v;
    this.game.scale.resize(v.w, v.h);
    this.game.scale.setZoom(v.u);
    this.applyCss();
    for (const f of this.listeners) f(v);
  }
  private applyCss(): void {
    document.documentElement.style.setProperty('--u', `${this.view.u}px`);
    document.documentElement.style.setProperty('--mu', `${menuUnit()}px`);
    document.documentElement.style.setProperty('--vw', String(this.view.w));
    document.documentElement.style.setProperty('--vh', String(this.view.h));
  }

  show(which: 'pitch' | 'goal' | 'none'): void {
    this.pitch.setShown(which === 'pitch');
    this.goal.setShown(which === 'goal');
  }
}
