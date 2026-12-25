import Phaser from 'phaser';
import { clamp, lerp } from '../core/math';
import { Rng } from '../core/rng';
import type { Kit } from '../match/types';
import { GOAL_H, GOAL_HALF } from '../match/pitch';
import { BIG_H, BIG_W, bigFigure, type BigPose } from './bigFigure';
import type { Look } from './looks';
import { HAIRS, P, SKINS, mix, num } from './palette';
import { Pix } from './pix';
import type { Venue } from './ground';
import { FOOT_X, FOOT_Y, FRAME, frameAt, type AnimName } from './sprites';

export interface Person {
  kit: Kit;
  look: Look;
}
export interface GoalFrame {
  /** Shooting looks at the goal from the spot. Saving looks out from behind the goalkeeper. */
  mode: 'shoot' | 'save';
  keeper: Person;
  /** Keeper's body and gloves, in goal metres. */
  keeperY: number;
  gloves: { y: number; z: number };
  diving: number;
  shooter: Person | null;
  /** 0 is ready, 0.5 is contact, 1 is follow-through. */
  swing: number;
  /** Depth 0 is the shooter, 1 is the goal line. */
  ball: { y: number; z: number; depth: number; hidden?: boolean };
  /** Where the ball starts, in goal metres from centre. */
  from: number;
  reticle: { y: number; z: number; ring: number; low: boolean } | null;
  marker: { y: number; z: number; blur: number } | null;
  want: { y: number; z: number } | null;
  reach: number;
  blockers: { y: number; h: number; w: number; person: Person }[];
  far: { sheet: string; anim: AnimName; time: number } | null;
  ripple: { y: number; z: number; t: number } | null;
}

export class GoalScene extends Phaser.Scene {
  private built = false;
  private wanted = false;
  private bg: Phaser.GameObjects.Image | null = null;
  private g!: Phaser.GameObjects.Graphics;
  private top!: Phaser.GameObjects.Graphics;
  private figs: { img: Phaser.GameObjects.Image; tex: Phaser.Textures.CanvasTexture; sig: string }[] = [];
  private farImg!: Phaser.GameObjects.Image;
  private ball!: Phaser.GameObjects.Graphics;
  private netG!: Phaser.GameObjects.Graphics;
  private venue: Venue = { stand: 1, time: 'dusk', colours: [P.coral, P.white], crowd: 0.6, seed: 1 };
  private bgKey = '';
  private shake = 0;
  private rng = new Rng(5);
  private bits: { x: number; y: number; vx: number; vy: number; life: number; c: number }[] = [];
  reducedMotion = false;

  constructor() {
    super({ key: 'goal', active: true });
  }
  create(): void {
    this.g = this.add.graphics().setDepth(5);
    this.netG = this.add.graphics().setDepth(2);
    this.farImg = this.add.image(0, 0, '__DEFAULT').setDepth(3).setVisible(false);
    this.ball = this.add.graphics().setDepth(30);
    this.top = this.add.graphics().setDepth(40);
    this.built = true;
    this.scene.setVisible(this.wanted);
  }
  setShown(on: boolean): void {
    this.wanted = on;
    if (this.built) this.scene.setVisible(on);
  }
  setVenue(v: Venue): void {
    this.venue = v;
    this.bgKey = '';
  }
  kick(n: number): void {
    if (!this.reducedMotion) this.shake = Math.max(this.shake, n);
  }
  burst(p: { x: number; y: number }, n: number, colours: string[]): void {
    if (this.reducedMotion) n = Math.ceil(n / 4);
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const s = this.rng.range(20, 110);
      this.bits.push({ x: p.x, y: p.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: this.rng.range(0.3, 0.8), c: num(this.rng.pick(colours)) });
    }
  }

  /** Layout for the current screen size. */
  layout(mode: 'shoot' | 'save'): { k: number; cx: number; base: number } {
    const w = this.scale.width;
    const h = this.scale.height;
    if (mode === 'shoot') return { k: Math.min(38, Math.floor(h * 0.15)), cx: Math.round(w / 2), base: Math.round(h * 0.62) };
    return { k: Math.min(50, Math.floor(h * 0.195)), cx: Math.round(w / 2), base: h - 22 };
  }
  toScreen(mode: 'shoot' | 'save', y: number, z: number): { x: number; y: number } {
    const l = this.layout(mode);
    return { x: l.cx + y * l.k, y: l.base - z * l.k };
  }
  fromScreen(mode: 'shoot' | 'save', x: number, y: number): { y: number; z: number } {
    const l = this.layout(mode);
    return { y: (x - l.cx) / l.k, z: (l.base - y) / l.k };
  }

  private paintBg(mode: 'shoot' | 'save'): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const key = `goalbg-${mode}-${w}x${h}-${this.venue.seed}-${this.venue.time}-${this.venue.stand}`;
    if (key === this.bgKey) return;
    this.bgKey = key;
    const v = this.venue;
    const l = this.layout(mode);
    const b = new Pix(w, h);
    const r = new Rng(v.seed + 21);
    const horizon = mode === 'shoot' ? l.base - 16 : Math.round(h * 0.4);
    const sky = v.time === 'day' ? ['#7cc4ea', '#a5d8f0'] : v.time === 'dusk' ? ['#39407f', '#8a5a94'] : ['#0d0f24', '#141937'];
    for (let y = 0; y < horizon; y++) for (let x = 0; x < w; x++) b.set(x, y, sky[(y / horizon) * 2 + (((x + y) % 2) - 0.5) * 0.4 > 1 ? 1 : 0]!);
    // Terraces, taller at bigger grounds.
    const rows = 3 + Math.min(5, v.stand) * 2;
    const step = 9;
    const boardY = horizon - 13;
    for (let i = rows - 1; i >= 0; i--) {
      const y = boardY - (i + 1) * step;
      if (y < -step) continue;
      b.rect(0, y + 4, w, step + 4, mix(P.night, i % 2 ? P.dusk : v.colours[0], 0.35));
      for (let x = (i % 2) * 4 - 2; x < w; x += 8) {
        if (!r.chance(v.crowd * 0.95)) continue;
        const wear = r.chance(0.5) ? r.pick(v.colours) : r.pick([P.cloud, P.slate, P.amber, P.violet, P.greenDark]);
        const j = r.int(0, 2);
        const fade = 0.25 + i * 0.05;
        b.rect(x, y + 6 + j, 8, 7, mix(wear, P.night, fade));
        b.rect(x + 2, y + 1 + j, 5, 6, mix(r.pick(SKINS), P.night, fade * 0.7));
        b.rect(x + 2, y + j, 5, 3, mix(r.pick(HAIRS), P.night, fade * 0.5));
      }
    }
    for (let x = 0; x < w; ) {
      const bw = r.int(46, 80);
      const c = r.pick([P.paper, v.colours[0], P.night, P.ball, P.coral, P.dusk]);
      b.rect(x, boardY, bw, 12, c);
      b.rect(x, boardY + 11, bw, 1, P.ink);
      b.rect(x + 7, boardY + 4, bw - 26, 3, mix(c, P.ink, 0.6));
      b.disc(x + bw - 11, boardY + 5, 3, mix(c, P.ink, 0.6));
      x += bw;
    }
    // Turf in bands that widen towards the viewer.
    const line = mode === 'shoot' ? l.base : horizon + 8;
    for (let y = horizon - 1; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (y < line - 2) b.set(x, y, (x + y * 3) % 11 ? P.run : P.runLight);
        else {
          const d = Math.log2(1 + (y - line + 3) / 7);
          const f = (d * 1.6) % 2;
          const edge = Math.abs((f % 1) - 0.03) < 0.05;
          const lite = edge ? (x + y) % 2 === 0 : f < 1;
          b.set(x, y, lite ? mix(P.turf, P.turfLight, 0.55) : P.turf);
        }
      }
    }
    for (let i = 0; i < 260; i++) {
      const y = r.int(line + 2, h - 1);
      b.rect(r.int(0, w), y, 1 + Math.round(((y - line) / h) * 8), 1, r.chance(0.3) ? P.turfShine : P.turfLight);
    }
    if (mode === 'shoot') {
      b.rect(0, l.base, w, 1, P.white);
      b.rect(l.cx - 2, h - 26, 5, 2, P.white);
    } else {
      // The circle bends away from us.
      for (let x = 0; x < w; x++) {
        const t = (x - l.cx) / (w * 0.46);
        if (Math.abs(t) < 1) {
          const y = line + 6 + (1 - Math.sqrt(1 - t * t)) * (h - line);
          b.rect(x, Math.round(y), 1, 2, P.white);
        }
      }
      b.rect(0, l.base + 4, w, 2, P.white);
    }
    if (this.textures.exists('goalbg')) this.textures.remove('goalbg');
    this.textures.addCanvas('goalbg', b.toCanvas());
    this.bg?.destroy();
    this.bg = this.add.image(0, 0, 'goalbg').setOrigin(0).setDepth(0);
  }

  private figure(i: number, sig: string, make: () => Pix, x: number, y: number, depth: number, scaleFlip = false): void {
    let f = this.figs[i];
    if (!f) {
      const tex = this.textures.createCanvas(`big${i}`, BIG_W, BIG_H)!;
      f = { tex, img: this.add.image(0, 0, `big${i}`), sig: '' };
      this.figs[i] = f;
    }
    if (f.sig !== sig) {
      const p = make();
      f.tex.getContext().putImageData(new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.w, p.h), 0, 0);
      f.tex.refresh();
      f.sig = sig;
    }
    f.img.setVisible(true).setOrigin(0.5, (BIG_H - 6) / BIG_H).setPosition(Math.round(x), Math.round(y)).setDepth(depth).setFlipX(scaleFlip);
  }

  draw(f: GoalFrame, dt: number): void {
    if (!this.built) return;
    this.paintBg(f.mode);
    const w = this.scale.width;
    const h = this.scale.height;
    const l = this.layout(f.mode);
    this.shake = Math.max(0, this.shake - dt * 16);
    this.cameras.main.setScroll(
      this.shake > 0.3 ? Math.round(this.rng.range(-this.shake, this.shake)) : 0,
      this.shake > 0.3 ? Math.round(this.rng.range(-this.shake, this.shake)) : 0,
    );
    this.figs.forEach((o) => o.img.setVisible(false));
    this.g.clear();
    this.top.clear();
    this.netG.clear();
    this.ball.clear();
    this.drawNet(f, l);

    const save = f.mode === 'save';
    // Goalkeeper.
    const stretch = clamp(f.diving, 0, 1);
    const kx = l.cx + f.keeperY * l.k;
    const gx = (f.gloves.y - f.keeperY) * l.k;
    const gz = f.gloves.z * l.k;
    const s = Math.sign(gx) || 1;
    const lean = clamp(gx * 0.45, -26, 26) * stretch;
    const pose: BigPose = {
      hip: [lean * 0.5, lerp(21, 17, stretch)], neck: [lean, lerp(43, 37, stretch)],
      handL: s < 0 ? [lerp(-19, gx, stretch), lerp(30, gz, stretch)] : [lerp(-19, lean - 12, stretch), lerp(30, 40, stretch)],
      handR: s > 0 ? [lerp(19, gx, stretch), lerp(30, gz, stretch)] : [lerp(19, lean + 12, stretch), lerp(30, 40, stretch)],
      footL: [-13 - (s > 0 ? stretch * 13 : 0), 0], footR: [13 + (s < 0 ? stretch * 13 : 0), 0], back: save,
    };
    const lim = BIG_W / 2 - 8;
    for (const hand of [pose.handL, pose.handR]) {
      hand[0] = clamp(hand[0], -lim, lim);
      hand[1] = clamp(hand[1], 6, BIG_H - 18);
    }
    const sig = JSON.stringify(Object.values(pose).map((v) => (Array.isArray(v) ? v.map(Math.round) : v))) + f.keeper.kit.shirt + f.keeper.look.skin;
    this.figure(0, sig, () => bigFigure(pose, f.keeper.kit, f.keeper.look, true), kx, l.base + (save ? 5 : 3), 10);
    this.g.fillStyle(num(P.ink), 0.35).fillRect(Math.round(kx) - 20, l.base + (save ? 4 : 2), 40, 3);

    f.blockers.forEach((b, i) => {
      const bp: BigPose = {
        hip: [0, 19], neck: [3, 38], handL: [-7, 24], handR: [6, 22], footL: [-9, 0], footR: [10, 0], stick: [12, 3], back: false,
      };
      this.figure(2 + i, `b${b.person.kit.shirt}${b.person.look.skin}${b.person.look.style}`, () => bigFigure(bp, b.person.kit, b.person.look, false),
        l.cx + b.y * l.k, l.base + 9, 12);
    });

    if (f.shooter && !save) {
      const t = f.swing;
      const back: [number, number] = t < 0.5 ? [lerp(12, -26, Math.min(1, t * 3)), lerp(8, 34, Math.min(1, t * 3))] : [lerp(20, 34, (t - 0.5) * 2), lerp(4, 58, (t - 0.5) * 2)];
      const sp: BigPose = {
        hip: [0, 26], neck: [6 + t * 5, 48], handL: [6 + t * 8, 28], handR: [11 + t * 8, 25], footL: [-14, 0], footR: [15, 0],
        stick: t === 0 ? [27, 3] : back, back: true,
      };
      this.figure(1, `s${Math.round(t * 12)}${f.shooter.kit.shirt}${f.shooter.look.skin}${f.shooter.look.style}`,
        () => bigFigure(sp, f.shooter!.kit, f.shooter!.look, false), l.cx + f.from * l.k - 36, h + 10, 25);
    }
    const far = f.far;
    this.farImg.setVisible(!!far && this.textures.exists(far.sheet));
    // The shooter stands clear of the crossbar, so the wind-up can be read.
    const farY = Math.round(l.base - GOAL_H * l.k) + 38;
    if (far && this.farImg.visible) {
      this.farImg.setTexture(far.sheet, frameAt(far.anim, far.time)).setOrigin(FOOT_X / FRAME, FOOT_Y / FRAME).setPosition(l.cx - 12, farY).setDepth(3);
      this.g.fillStyle(num(P.ink), 0.3).fillRect(l.cx - 19, farY, 14, 2);
    }

    // Ball: a straight lerp in depth with perspective on its size.
    if (!f.ball.hidden) {
      const d = clamp(f.ball.depth, 0, 1.12);
      const sx = save ? l.cx : l.cx + f.from * l.k;
      const sy = save ? farY - 1 : h - 26;
      const e = save ? d * d * 0.6 + d * 0.4 : 1 - (1 - Math.min(1, d)) ** 1.6;
      const ex = l.cx + f.ball.y * l.k;
      const ey = l.base - f.ball.z * l.k;
      const arc = Math.sin(Math.min(1, d) * Math.PI) * (save ? 6 : 10) * Math.min(1, f.ball.z);
      const x = Math.round(lerp(sx, ex, e));
      const y = Math.round(lerp(sy, ey, e) - arc);
      const size = Math.round(save ? lerp(2, 9, e) : lerp(9, 5, e));
      const ground = Math.round(lerp(save ? farY : h - 22, l.base, e));
      this.g.fillStyle(num(P.ink), 0.4).fillRect(x - Math.ceil(size / 2), Math.max(y, ground), size + 1, 2);
      this.blob(x, y, size);
    }
    if (f.marker) this.drawMarker(f, l);
    if (f.reticle) this.drawReticle(f.reticle, l);
    this.bits = this.bits.filter((b) => {
      b.life -= dt;
      b.vy += 260 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.life > 0) this.top.fillStyle(b.c, 1).fillRect(Math.round(b.x), Math.round(b.y), 2, 2);
      return b.life > 0;
    });
    if (w < 0) this.bits = [];
  }

  private blob(x: number, y: number, s: number): void {
    const r = Math.max(1, Math.floor(s / 2));
    const g = this.ball;
    const o = r + 1;
    const disc = (rad: number, c: string): void => {
      g.fillStyle(num(c), 1);
      for (let j = -rad; j <= rad; j++) {
        const half = Math.floor(Math.sqrt(rad * rad - j * j + rad * 0.6));
        g.fillRect(x - half, y + j, half * 2 + 1, 1);
      }
    };
    disc(o, P.ink);
    disc(r, P.ball);
    if (r > 1) {
      g.fillStyle(num(P.white), 1).fillRect(x - r + 1, y - r + 1, Math.max(1, r - 1), Math.max(1, r - 2));
      g.fillStyle(num(P.ballDark), 1).fillRect(x, y + r - 1, r - 1, 1);
    }
  }

  private drawNet(f: GoalFrame, l: { k: number; cx: number; base: number }): void {
    const front = f.mode === 'save';
    const g = front ? this.top : this.netG;
    const n = this.netG;
    const x0 = Math.round(l.cx - GOAL_HALF * l.k);
    const x1 = Math.round(l.cx + GOAL_HALF * l.k);
    const y0 = Math.round(l.base - GOAL_H * l.k);
    const post = front ? 5 : 4;
    n.fillStyle(num(P.white), front ? 0.16 : 0.42);
    const rip = f.ripple;
    const bulge = (x: number, y: number): [number, number] => {
      if (!rip || rip.t <= 0) return [x, y];
      const rx = l.cx + rip.y * l.k;
      const ry = l.base - rip.z * l.k;
      const d = Math.hypot(x - rx, y - ry);
      const a = Math.exp(-d / 22) * rip.t * 9 * Math.cos((1 - rip.t) * 22);
      return [x + ((rx - x) / (d + 6)) * a, y + ((ry - y) / (d + 6)) * a + a * 0.3];
    };
    const gap = 8;
    for (let x = x0; x <= x1; x += gap) for (let y = y0; y < l.base; y += 2) {
      const [a, b] = bulge(x, y);
      n.fillRect(Math.round(a), Math.round(b), 1, 2);
    }
    for (let y = y0; y <= l.base; y += gap) for (let x = x0; x < x1; x += 2) {
      const [a, b] = bulge(x, y);
      n.fillRect(Math.round(a), Math.round(b), 2, 1);
    }
    if (!front) {
      const bh = Math.round(0.46 * l.k);
      n.fillStyle(num(P.coralDark), 1).fillRect(x0, l.base - bh, x1 - x0, bh);
      n.fillStyle(num(P.coral), 1).fillRect(x0, l.base - bh, x1 - x0, 2);
    }
    g.fillStyle(num(P.ink), 1);
    g.fillRect(x0 - post - 1, y0 - post - 1, x1 - x0 + post * 2 + 2, post + 2);
    g.fillRect(x0 - post - 1, y0, post + 2, l.base - y0 + 1);
    g.fillRect(x1 - 1, y0, post + 2, l.base - y0 + 1);
    g.fillStyle(num(P.white), 1);
    g.fillRect(x0 - post, y0 - post, x1 - x0 + post * 2, post);
    g.fillRect(x0 - post, y0, post, l.base - y0);
    g.fillRect(x1, y0, post, l.base - y0);
    g.fillStyle(num(P.cloud), 1);
    g.fillRect(x0 - 1, y0, 1, l.base - y0);
    g.fillRect(x1 + post - 1, y0, 1, l.base - y0);
  }

  private drawReticle(r: { y: number; z: number; ring: number; low: boolean }, l: { k: number; cx: number; base: number }): void {
    const g = this.top;
    const x = Math.round(l.cx + r.y * l.k);
    const y = Math.round(l.base - r.z * l.k);
    const tight = r.ring < 0.25;
    const rad = 4 + Math.round(r.ring * 17);
    g.lineStyle(3, num(P.ink), 1).strokeCircle(x, y, rad);
    g.lineStyle(1, num(tight ? P.ball : P.white), 1).strokeCircle(x, y, rad);
    if (tight) g.lineStyle(1, num(P.ball), 1).strokeCircle(x, y, rad + 1);
    g.fillStyle(num(P.ink), 1).fillRect(x - 2, y - 2, 5, 5);
    g.fillStyle(num(P.ball), 1).fillRect(x - 1, y - 1, 3, 3);
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      g.fillStyle(num(P.white), 1).fillRect(x + dx * 7 - (dx ? 1 : 0), y + dy * 7 - (dy ? 1 : 0), dx ? 3 : 1, dy ? 3 : 1);
    }
    if (r.low) {
      const h = Math.round(0.46 * l.k);
      g.fillStyle(num(P.ball), 0.9);
      for (let i = Math.round(l.cx - GOAL_HALF * l.k); i < l.cx + GOAL_HALF * l.k; i += 6) g.fillRect(i, l.base - h - 1, 3, 1);
    }
  }

  private drawMarker(f: GoalFrame, l: { k: number; cx: number; base: number }): void {
    const g = this.top;
    const m = f.marker!;
    const x = Math.round(l.cx + m.y * l.k);
    const y = Math.round(l.base - m.z * l.k);
    const r = Math.round(7 + m.blur * 26);
    g.lineStyle(3, num(P.ink), 0.8).strokeCircle(x, y, r);
    g.lineStyle(1, num(P.coral), 1).strokeCircle(x, y, r);
    if (m.blur < 0.2) g.fillStyle(num(P.coral), 1).fillRect(x - 4, y, 9, 1).fillRect(x, y - 4, 1, 9);
    if (f.want) {
      const wx = Math.round(l.cx + f.want.y * l.k);
      const wy = Math.round(l.base - f.want.z * l.k);
      g.fillStyle(num(P.ball), 1);
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        g.fillRect(wx + sx * 8 - (sx > 0 ? 3 : 0), wy + sy * 8, 4, 1);
        g.fillRect(wx + sx * 8, wy + sy * 8 - (sy > 0 ? 3 : 0), 1, 4);
      }
    }
    // The gloves' reach, so that a near miss makes sense.
    const cx = Math.round(l.cx + f.gloves.y * l.k);
    const cy = Math.round(l.base - f.gloves.z * l.k);
    g.lineStyle(1, num(P.white), 0.55).strokeCircle(cx, cy, Math.round(f.reach * l.k));
  }
}
