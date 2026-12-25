import Phaser from 'phaser';
import { clamp, lerp } from '../core/math';
import { Rng } from '../core/rng';
import type { Kit, MatchPlayer } from '../match/types';
import { CY, GOAL_HALF, GOAL_H, LENGTH } from '../match/pitch';
import { ANIMS, FOOT_X, FOOT_Y, FRAME, frameAt, playerSheet, type AnimName } from './sprites';
import { SX, SY, SZ, TOP, WORLD_H, WORLD_W, paintBack, paintCrowdRow, paintGoal, paintGround, standRows, standSpan, wx, wy, type Venue } from './ground';
import { lookFrom } from './looks';
import { num, P } from './palette';

export interface DrawActor {
  key: number;
  sheet: string;
  x: number;
  y: number;
  z?: number;
  face: 1 | -1;
  anim: AnimName;
  /** Seconds into the animation. */
  time: number;
  side: 0 | 1;
  star?: boolean;
  hidden?: boolean;
}
export interface DrawBall {
  x: number;
  y: number;
  z: number;
  hidden?: boolean;
}
export interface AimDraw {
  points: { x: number; y: number; z: number }[];
  risk: number;
  spread: number;
  shot: boolean;
  aerial: boolean;
  receiver: { x: number; y: number } | null;
  goal: { y: number; z: number; in: boolean } | null;
  keeperY: number;
}
export interface PitchFrame {
  actors: DrawActor[];
  ball: DrawBall;
  /** Player to mark with the arrow, by key. */
  focus: number;
  aim: AimDraw | null;
  /** Defender about to lunge: key and 0 to 1 progress. */
  warn: { key: number; t: number } | null;
  ring: { x: number; y: number; size: number; good: boolean } | null;
  arrow: { x: number; y: number; dir: -1 | 1; real: boolean } | null;
  camX: number;
  camY: number;
  /** Darken the edges while time is slow. */
  slow: number;
  zoomed?: boolean;
}

interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  colour: number;
  size: number;
  flutter: boolean;
}

export const sheetKey = (id: number, side: 0 | 1): string => `p${side}_${id}`;

/** Draws the pitch from the side. It is told what to show each frame and keeps no rules of its own. */
export class PitchScene extends Phaser.Scene {
  private built = false;
  private wanted = false;
  private pool: { body: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image }[] = [];
  private ballImg!: Phaser.GameObjects.Image;
  private ballShadow!: Phaser.GameObjects.Image;
  private under!: Phaser.GameObjects.Graphics;
  private over!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Graphics;
  private crowd: Phaser.GameObjects.Image[] = [];
  private ground: Phaser.GameObjects.Image | null = null;
  private back: Phaser.GameObjects.Image | null = null;
  private goalBack!: Phaser.GameObjects.Image;
  private bits: Bit[] = [];
  private rng = new Rng(77);
  private shake = 0;
  private cam = { x: 0, y: 0, set: false };
  private clock = 0;
  private excite = 0;
  private net = 0;
  private nextVenue: Venue | null = null;
  reducedMotion = false;
  markers = true;
  frame: PitchFrame | null = null;

  constructor() {
    super({ key: 'pitch', active: true });
  }

  create(): void {
    const dot = (key: string, w: number, h: number, paint: (c: CanvasRenderingContext2D) => void): void => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      paint(c.getContext('2d')!);
      this.textures.addCanvas(key, c);
    };
    dot('shadow', 15, 5, (c) => {
      c.fillStyle = 'rgba(10,14,40,0.38)';
      c.fillRect(2, 0, 11, 5);
      c.fillRect(0, 1, 15, 3);
    });
    dot('ball', 5, 5, (c) => {
      c.fillStyle = P.ink;
      c.fillRect(1, 0, 3, 5);
      c.fillRect(0, 1, 5, 3);
      c.fillStyle = P.ball;
      c.fillRect(1, 1, 3, 3);
      c.fillStyle = P.white;
      c.fillRect(1, 1, 1, 1);
      c.fillStyle = P.ballDark;
      c.fillRect(3, 3, 1, 1);
    });
    dot('ballShadow', 3, 2, (c) => {
      c.fillStyle = 'rgba(10,14,40,0.5)';
      c.fillRect(0, 0, 3, 2);
    });
    this.textures.addCanvas('goalB', paintGoal(false).toCanvas());
    this.textures.addCanvas('goalF', paintGoal(true).toCanvas());
    const gy = Math.round(wy(CY - GOAL_HALF)) - Math.round(GOAL_H * SZ);
    const gx = Math.round(wx(LENGTH)) - 1;
    this.goalBack = this.add.image(gx, gy, 'goalB').setOrigin(0).setDepth(4);
    this.add.image(gx, gy, 'goalF').setOrigin(0).setDepth(wy(CY + GOAL_HALF) + 1);
    const lx = Math.round(wx(0)) + 1;
    this.add.image(lx, gy, 'goalB').setOrigin(1, 0).setFlipX(true).setDepth(4);
    this.add.image(lx, gy, 'goalF').setOrigin(1, 0).setFlipX(true).setDepth(wy(CY + GOAL_HALF) + 1);
    this.under = this.add.graphics().setDepth(5);
    this.over = this.add.graphics().setDepth(2000);
    this.hud = this.add.graphics().setDepth(2100).setScrollFactor(0);
    this.ballShadow = this.add.image(0, 0, 'ballShadow').setDepth(6);
    this.ballImg = this.add.image(0, 0, 'ball');
    this.built = true;
    if (this.nextVenue) this.setVenue(this.nextVenue);
    this.scene.setVisible(this.wanted);
  }

  setShown(on: boolean): void {
    this.wanted = on;
    if (this.built) this.scene.setVisible(on);
  }

  setVenue(v: Venue): void {
    this.nextVenue = v;
    if (!this.built) return;

    for (const k of ['ground', 'back', 'row0', 'row1', 'row2', 'row3']) if (this.textures.exists(k)) this.textures.remove(k);
    this.ground?.destroy();
    this.back?.destroy();
    this.crowd.forEach((c) => c.destroy());
    this.textures.addCanvas('ground', paintGround(v).toCanvas());
    this.textures.addCanvas('back', paintBack(v).toCanvas());
    this.back = this.add.image(0, 0, 'back').setOrigin(0).setDepth(0).setScrollFactor(1);
    this.ground = this.add.image(0, 0, 'ground').setOrigin(0).setDepth(2);
    this.crowd = [];
    const n = standRows(v);
    const h = TOP - 22;
    for (let i = 0; i < n; i++) {
      this.textures.addCanvas(`row${i}`, paintCrowdRow(v, i).toCanvas());
      this.crowd.push(this.add.image(standSpan(v)[0], h - (n - i) * 9 - 3, `row${i}`).setOrigin(0).setDepth(1 + i * 0.1));
    }
  }

  /** Makes a sheet for everyone who might play, once per match. */
  setTeams(teams: { players: MatchPlayer[]; kit: Kit; keeperKit: Kit; side: 0 | 1 }[]): void {
    for (const key of this.textures.getTextureKeys()) if (/^p[01]_/.test(key)) this.textures.remove(key);
    for (const { body, shadow } of this.pool) {
      body.destroy();
      shadow.destroy();
    }
    this.pool = [];
    for (const t of teams) {
      for (const p of t.players) {
        const keeper = p.pos === 'GK';
        const pix = playerSheet(keeper ? t.keeperKit : t.kit, lookFrom(p.look), keeper);
        const tex = this.textures.addCanvas(sheetKey(p.id, t.side), pix.toCanvas())!;
        const cols = pix.w / FRAME;
        for (let i = 0; i < (pix.w / FRAME) * (pix.h / FRAME); i++) {
          tex.add(i, 0, (i % cols) * FRAME, Math.floor(i / cols) * FRAME, FRAME, FRAME);
        }
      }
    }
  }

  // ---- effects --------------------------------------------------------------------------------

  kick(amount: number): void {
    if (!this.reducedMotion) this.shake = Math.max(this.shake, amount);
  }
  cheer(amount: number): void {
    this.excite = Math.max(this.excite, amount);
  }
  ripple(): void {
    this.net = 0.6;
  }
  /** Water thrown up from the turf. */
  spray(x: number, y: number, dx: number, dy: number, n: number): void {
    if (this.reducedMotion) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      this.bits.push({
        x, y, z: 0.1, vx: dx * this.rng.range(1, 6) + this.rng.range(-2, 2), vy: dy * this.rng.range(1, 5) + this.rng.range(-3, 3),
        vz: this.rng.range(2, 6.5), life: this.rng.range(0.25, 0.6), colour: num(this.rng.chance(0.6) ? P.water : P.turfShine), size: 1, flutter: false,
      });
    }
  }
  confetti(colours: string[]): void {
    if (this.reducedMotion) return;
    const v = this.scale;
    const left = (this.cameras.main.scrollX - wx(0)) / SX;
    for (let i = 0; i < 110; i++) {
      this.bits.push({
        x: left + this.rng.range(0, v.width / SX), y: this.rng.range(2, 50), z: this.rng.range(22, 40), vx: this.rng.range(-1, 1), vy: 0,
        vz: -this.rng.range(4, 8), life: 5, colour: num(this.rng.pick([...colours, P.ball, P.white])), size: 2, flutter: true,
      });
    }
  }
  clearBits(): void {
    this.bits = [];
  }
  snapCamera(): void {
    this.cam.set = false;
  }

  // ---- drawing --------------------------------------------------------------------------------

  /** `dt` is real time for effects; the frame already contains sim time. */
  draw(f: PitchFrame, dt: number): void {
    this.frame = f;
    if (!this.built) return;
    this.clock += dt;
    const cam = this.cameras.main;
    const vw = this.scale.width;
    const vh = this.scale.height;
    const tx = clamp(wx(f.camX) - vw / 2, 0, Math.max(0, WORLD_W - vw));
    const ty = clamp(wy(f.camY) - vh * 0.56, 0, Math.max(0, WORLD_H - vh));
    if (!this.cam.set) this.cam = { x: tx, y: ty, set: true };
    const k = 1 - Math.exp(-dt * 5.5);
    this.cam.x = lerp(this.cam.x, tx, k);
    this.cam.y = lerp(this.cam.y, ty, k);
    this.shake = Math.max(0, this.shake - dt * 16);
    const jx = this.shake > 0.3 ? Math.round(this.rng.range(-this.shake, this.shake)) : 0;
    const jy = this.shake > 0.3 ? Math.round(this.rng.range(-this.shake, this.shake) * 0.6) : 0;
    // A world narrower than the view is centred.
    const cx = WORLD_W < vw ? (WORLD_W - vw) / 2 : this.cam.x;
    const cy = WORLD_H < vh ? WORLD_H - vh : this.cam.y;
    cam.setScroll(Math.round(cx) + jx, Math.round(cy) + jy);

    this.excite = Math.max(0, this.excite - dt * 0.45);
    const beat = this.reducedMotion ? 0 : this.clock * (3 + this.excite * 9);
    this.crowd.forEach((c, i) => {
      const n = this.crowd.length;
      const y0 = TOP - 22 - (n - i) * 9 - 3;
      const amp = this.excite > 0.1 ? 2.4 : 0.6;
      c.y = y0 - Math.round(Math.max(0, Math.sin(beat + i * 1.9)) * amp);
    });
    this.net = Math.max(0, this.net - dt);
    this.goalBack.x = Math.round(wx(LENGTH)) - 1 + (this.net > 0 && !this.reducedMotion ? Math.round(Math.sin(this.net * 40) * this.net * 3) : 0);

    this.under.clear();
    this.over.clear();
    this.hud.clear();
    this.drawActors(f);
    this.drawBall(f);
    this.drawMarks(f);
    if (f.aim) this.drawAim(f.aim);
    this.drawBits(dt);
    if (f.slow > 0.01) {
      this.hud.fillStyle(num(P.ink), 0.34 * f.slow);
      this.hud.fillRect(0, 0, vw, 12);
      this.hud.fillRect(0, vh - 12, vw, 12);
      this.hud.fillRect(0, 12, 8, vh - 24);
      this.hud.fillRect(vw - 8, 12, 8, vh - 24);
    }
  }

  private drawActors(f: PitchFrame): void {
    while (this.pool.length < f.actors.length) {
      this.pool.push({ shadow: this.add.image(0, 0, 'shadow').setDepth(5.5), body: this.add.image(0, 0, 'ball') });
    }
    this.pool.forEach((o, i) => {
      const a = f.actors[i];
      const on = !!a && !a.hidden && this.textures.exists(a.sheet);
      o.body.setVisible(on);
      o.shadow.setVisible(on);
      if (!on || !a) return;
      const x = Math.round(wx(a.x));
      const y = Math.round(wy(a.y));
      const lift = Math.round((a.z ?? 0) * SZ);
      o.shadow.setPosition(x, y);
      o.body.setTexture(a.sheet, frameAt(a.anim, a.time));
      o.body.setOrigin((a.face === 1 ? FOOT_X + 0.5 : FRAME - FOOT_X - 0.5) / FRAME, (FOOT_Y + 0.5) / FRAME);
      o.body.setFlipX(a.face === -1);
      o.body.setPosition(x, y - lift);
      o.body.setDepth(y);
    });
  }

  private drawBall(f: PitchFrame): void {
    const b = f.ball;
    this.ballImg.setVisible(!b.hidden);
    this.ballShadow.setVisible(!b.hidden);
    if (b.hidden) return;
    const x = Math.round(wx(b.x));
    const y = Math.round(wy(b.y));
    this.ballShadow.setPosition(x, y);
    this.ballImg.setPosition(x, y - 2 - Math.round(b.z * SZ)).setDepth(y + 0.5);
  }

  private drawMarks(f: PitchFrame): void {
    const g = this.under;
    const o = this.over;
    for (const a of f.actors) {
      if (a.hidden) continue;
      const x = Math.round(wx(a.x));
      const y = Math.round(wy(a.y));
      if (a.key === f.focus) {
        g.lineStyle(1, num(P.ball), 1);
        g.strokeEllipse(x, y, 20, 8, 20);
        const bob = this.reducedMotion ? 0 : Math.round(Math.sin(this.clock * 7));
        o.fillStyle(num(P.ink), 1).fillRect(x - 4, y - 37 + bob, 9, 3).fillRect(x - 3, y - 34 + bob, 7, 1).fillRect(x - 2, y - 33 + bob, 5, 2);
        o.fillStyle(num(P.ball), 1).fillRect(x - 3, y - 36 + bob, 7, 1).fillRect(x - 2, y - 35 + bob, 5, 1).fillRect(x - 1, y - 34 + bob, 3, 1).fillRect(x, y - 33 + bob, 1, 1);
      } else if (this.markers) {
        // Shape as well as colour: our side stands in a white ring, theirs on a dark cross.
        if (a.side === 0) g.lineStyle(1, num(P.white), 0.75).strokeEllipse(x, y, 18, 7, 20);
        else g.fillStyle(num(P.ink), 0.75).fillRect(x - 10, y, 4, 1).fillRect(x + 7, y, 4, 1).fillRect(x, y + 3, 1, 3);
      }
      if (a.star && a.key !== f.focus) {
        o.fillStyle(num(P.ink), 1).fillRect(x - 4, y - 36, 9, 4).fillRect(x - 2, y - 38, 5, 8);
        o.fillStyle(num(P.ball), 1).fillRect(x - 3, y - 35, 7, 1).fillRect(x, y - 37, 1, 2).fillRect(x - 1, y - 36, 3, 4).fillRect(x - 2, y - 32, 2, 1).fillRect(x + 1, y - 32, 2, 1);
      }
    }
    if (f.warn) {
      const a = f.actors.find((q) => q.key === f.warn!.key);
      if (a) {
        const x = Math.round(wx(a.x));
        const y = Math.round(wy(a.y));
        o.fillStyle(num(P.ink), 1).fillRect(x - 4, y - 43, 9, 13);
        o.fillStyle(num(P.coral), 1).fillRect(x - 3, y - 42, 7, 11);
        o.fillStyle(num(P.white), 1).fillRect(x - 1, y - 40, 3, 5).fillRect(x - 1, y - 34, 3, 2);
        g.lineStyle(1, num(P.coral), 1);
        const r = 30 - f.warn.t * 14;
        g.strokeEllipse(x, y, r, r * 0.42, 20);
      }
    }
    if (f.ring) {
      const x = Math.round(wx(f.ring.x));
      const y = Math.round(wy(f.ring.y)) - 2;
      const c = num(f.ring.good ? P.ball : P.white);
      o.lineStyle(1, num(P.ball), 1).strokeCircle(x, y, 5);
      o.lineStyle(f.ring.good ? 2 : 1, c, 1).strokeCircle(x, y, 5 + Math.max(0, f.ring.size) * 26);
    }
    if (f.arrow) {
      const x = Math.round(wx(f.arrow.x));
      const y = Math.round(wy(f.arrow.y)) - 14 + f.arrow.dir * 20;
      const d = f.arrow.dir;
      const draw = (c: string, grow: number): void => {
        o.fillStyle(num(c), 1);
        for (let i = 0; i < 6; i++) o.fillRect(x - i - grow, y + d * (6 - i) - (grow ? 1 : 0), i * 2 + 1 + grow * 2, 1 + grow * 2);
        if (f.arrow!.real) o.fillRect(x - 2 - grow, y - 5 - grow, 5 + grow * 2, 6 + grow * 2);
      };
      draw(P.ink, 1);
      draw(f.arrow.real ? P.ball : P.fog, 0);
      if (!f.arrow.real) {
        // A dummy is drawn hollow.
        o.fillStyle(num(P.ink), 1);
        for (let i = 2; i < 5; i++) o.fillRect(x - i + 2, y + d * (6 - i), Math.max(1, i * 2 - 3), 1);
      }
    }
  }

  private drawAim(a: AimDraw): void {
    const g = this.over;
    const safe = a.risk < 0.35;
    const mid = a.risk < 0.65;
    const col = num(a.shot ? P.ball : safe ? P.white : mid ? P.amber : P.coral);
    const phase = this.reducedMotion ? 0 : Math.floor(this.clock * 14) % 5;
    let acc = 0;
    let px = NaN;
    let py = NaN;
    let n = 0;
    const o = a.points[0];
    for (const p of a.points) {
      const x = wx(p.x);
      const y = wy(p.y, p.z);
      if (!Number.isNaN(px)) acc += Math.hypot(x - px, y - py);
      px = x;
      py = y;
      if (acc < 5) continue;
      acc = 0;
      n++;
      const X = Math.round(x);
      const Y = Math.round(y);
      g.fillStyle(num(P.ink), 1).fillRect(X - 1, Y - 1, 4, 4);
      if (!safe && !a.shot) {
        // Risky passes use crosses, so the warning does not rest on colour.
        g.fillStyle(col, 1).fillRect(X - 1, Y - 1, 1, 1).fillRect(X + 1, Y - 1, 1, 1).fillRect(X, Y, 1, 1).fillRect(X - 1, Y + 1, 1, 1).fillRect(X + 1, Y + 1, 1, 1);
      } else {
        g.fillStyle(n % 5 === phase ? num(P.white) : col, 1).fillRect(X, Y, 2, 2);
      }
      if (a.aerial && p.z > 0.3) g.fillStyle(num(P.ink), 0.35).fillRect(X, Math.round(wy(p.y)), 2, 1);
    }
    const end = a.points[a.points.length - 1];
    if (o && end) {
      // The fan shows how far this player's stroke may stray.
      const len = Math.hypot(end.x - o.x, end.y - o.y);
      const ang = Math.atan2(end.y - o.y, end.x - o.x);
      g.fillStyle(col, 0.75);
      for (const s of [-1, 1]) {
        for (let d = 3; d < len; d += 1.3) {
          g.fillRect(Math.round(wx(o.x + Math.cos(ang + s * a.spread) * d)), Math.round(wy(o.y + Math.sin(ang + s * a.spread) * d)), 1, 1);
        }
      }
      if (!a.shot) {
        g.lineStyle(1, col, 1).strokeEllipse(Math.round(wx(end.x)), Math.round(wy(end.y)), 14, 6, 16);
      }
    }
    if (a.receiver) {
      const x = Math.round(wx(a.receiver.x));
      const y = Math.round(wy(a.receiver.y));
      g.fillStyle(num(P.white), 1);
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const bx = x + sx * 10;
        const by = y - 11 + sy * 15;
        g.fillRect(Math.min(bx, bx - sx * 3), by, 4, 1);
        g.fillRect(bx, Math.min(by, by - sy * 3), 1, 4);
      }
    }
    if (a.goal) this.drawInset(a.goal, a.keeperY);
  }

  /** Small front view of the goal: where this shot would go. */
  private drawInset(goal: { y: number; z: number; in: boolean }, keeperY: number): void {
    const g = this.hud;
    const k = 13;
    const w = Math.round(GOAL_HALF * 2 * k);
    const h = Math.round(GOAL_H * k);
    const x0 = this.scale.width - w - 24;
    const y0 = 44;
    g.fillStyle(num(P.ink), 0.9).fillRect(x0 - 13, y0 - 13, w + 26, h + 21);
    g.fillStyle(num(P.night), 1).fillRect(x0 - 11, y0 - 11, w + 22, h + 17);
    g.fillStyle(num(P.slate), 0.5);
    for (let i = 5; i < w; i += 5) g.fillRect(x0 + i, y0, 1, h);
    for (let i = 5; i < h; i += 5) g.fillRect(x0, y0 + i, w, 1);
    g.fillStyle(num(P.white), 1).fillRect(x0 - 2, y0 - 2, w + 4, 2).fillRect(x0 - 2, y0, 2, h).fillRect(x0 + w, y0, 2, h);
    g.fillStyle(num(P.coral), 1).fillRect(x0, y0 + h - 5, w, 1);
    const kx = Math.round(x0 + w / 2 + clamp(keeperY - CY, -GOAL_HALF, GOAL_HALF) * k);
    g.fillStyle(num(P.fog), 1).fillRect(kx - 5, y0 + h - 19, 11, 19).fillRect(kx - 3, y0 + h - 25, 7, 6);
    const bx = Math.round(x0 + w / 2 + clamp(goal.y - CY, -GOAL_HALF - 0.7, GOAL_HALF + 0.7) * k);
    const by = Math.round(y0 + h - clamp(goal.z, 0.1, GOAL_H + 0.7) * k);
    g.fillStyle(num(P.ink), 1).fillRect(bx - 3, by - 3, 7, 7);
    g.fillStyle(num(goal.in ? P.ball : P.coral), 1).fillRect(bx - 2, by - 2, 5, 5);
    if (!goal.in) g.fillStyle(num(P.ink), 1).fillRect(bx - 1, by, 3, 1);
  }

  private drawBits(dt: number): void {
    const g = this.over;
    const keep: Bit[] = [];
    for (const b of this.bits) {
      b.life -= dt;
      if (b.life <= 0) continue;
      if (!b.flutter) b.vz -= 14 * dt;
      b.x += (b.vx + (b.flutter ? Math.sin(b.life * 6 + b.y) * 2 : 0)) * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.z < 0) {
        if (!b.flutter) continue;
        b.z = 0;
        b.vz = 0;
        b.vx = 0;
        b.life = Math.min(b.life, 1);
      }
      keep.push(b);
      const flip = b.flutter && Math.sin(b.life * 11 + b.y) > 0;
      g.fillStyle(b.colour, 1).fillRect(Math.round(wx(b.x)), Math.round(wy(b.y, b.z)), b.size, flip ? 1 : b.size);
    }
    this.bits = keep.slice(-260);
  }
}

export const animLength = (n: AnimName): number => ANIMS[n].poses.length / ANIMS[n].fps;
export { SY };
