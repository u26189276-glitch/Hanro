import { clamp, dist, lerp } from '../../core/math';
import { Rng } from '../../core/rng';
import { CY, LENGTH, WIDTH } from '../../match/pitch';
import { FORMATIONS, type MatchPlayer, type Side } from '../../match/types';
import { sheetKey, type DrawActor } from '../../render/pitchScene';
import type { AnimBook } from './anim';
import type { AnimName } from '../../render/sprites';

interface Extra {
  key: number;
  side: Side;
  p: MatchPlayer;
  x: number;
  y: number;
  vx: number;
  vy: number;
  sx: number;
  sy: number;
  wob: number;
  face: 1 | -1;
}

/** Players who follow the ball in formation while the commentary runs. They are scenery, not simulation. */
export class Ambient {
  readonly list: Extra[] = [];
  ball = { x: 45, y: CY, z: 0 };
  holder: Extra | null = null;
  private pass: { fx: number; fy: number; t: number; to: Extra } | null = null;
  private rng = new Rng(4);

  constructor(us: MatchPlayer[], them: MatchPlayer[], fUs: string, fThem: string) {
    const add = (list: MatchPlayer[], side: Side, form: string): void => {
      const f = FORMATIONS[form] ?? FORMATIONS['4-3-3']!;
      const lines: [number, number][] = [[f.df, -1], [f.mf, 0], [f.fw, 1]];
      let i = 1;
      const base = side * 20;
      this.list.push(this.extra(base, side, list[0]!, 0, 0.5));
      for (const [n, sx] of lines) for (let k = 0; k < n && i < list.length; k++) {
        this.list.push(this.extra(base + i, side, list[i]!, sx, n === 1 ? 0.5 : lerp(0.12, 0.88, k / (n - 1))));
        i++;
      }
    };
    add(us, 0, fUs);
    add(them, 1, fThem);
  }
  private extra(key: number, side: Side, p: MatchPlayer, sx: number, sy: number): Extra {
    return { key: 100 + key, side, p, x: 45, y: CY, vx: 0, vy: 0, sx, sy, wob: this.rng.range(0, 9), face: side === 0 ? 1 : -1 };
  }

  place(x: number, y: number): void {
    this.ball = { x, y, z: 0 };
    for (const e of this.list) {
      const t = this.target(e, 0);
      e.x = t.x;
      e.y = t.y;
      e.vx = e.vy = 0;
    }
  }
  private target(e: Extra, time: number): { x: number; y: number } {
    const b = this.ball;
    if (e.p.pos === 'GK') {
      if (e.side === 0) return { x: clamp(2 + b.x * 0.02, 1.5, 4), y: lerp(CY, b.y, 0.1) };
      return { x: LENGTH - 3, y: CY };
    }
    const w = Math.sin(time * 0.7 + e.wob) * 2;
    // They attack to the left, so their forwards are at low x.
    const x = e.side === 0 ? b.x - 9 + e.sx * 13 : b.x + 2 - e.sx * 12;
    return { x: clamp(x + w, e.side === 0 ? 4 : 6, LENGTH - 5), y: clamp(lerp(b.y, e.sy * WIDTH, 0.75) + w, 3, WIDTH - 3) };
  }

  /** Give the ball to this player's nearest side-mate at a point; it travels there as a pass. */
  playTo(side: Side, x: number, y: number, who?: number): void {
    const pool = this.list.filter((e) => e.side === side && (who ? e.p.id === who : e.p.pos !== 'GK' && e !== this.holder));
    const to = pool.sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y))[0] ?? this.list[1]!;
    this.pass = { fx: this.ball.x, fy: this.ball.y, t: 0, to };
    this.goal = { x, y };
    this.holder = to;
  }
  private goal = { x: 45, y: CY };

  step(dt: number, time: number): void {
    for (const e of this.list) {
      let t = this.target(e, time);
      if (e === this.holder) t = this.goal;
      const dx = t.x - e.x;
      const dy = t.y - e.y;
      const d = Math.hypot(dx, dy);
      const v = Math.min(e === this.holder ? 9 : 7, d * 2.4);
      const k = 1 - Math.exp(-dt * 6);
      e.vx = lerp(e.vx, d > 0.2 ? (dx / d) * v : 0, k);
      e.vy = lerp(e.vy, d > 0.2 ? (dy / d) * v : 0, k);
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (Math.abs(e.vx) > 0.7) e.face = e.vx > 0 ? 1 : -1;
    }
    if (this.pass) {
      this.pass.t = Math.min(1, this.pass.t + dt * 2.2);
      const { fx, fy, t, to } = this.pass;
      this.ball.x = lerp(fx, to.x + to.face * 0.7, t);
      this.ball.y = lerp(fy, to.y + 0.3, t);
      if (t >= 1) this.pass = null;
    } else if (this.holder) {
      this.ball.x = this.holder.x + this.holder.face * 0.8;
      this.ball.y = this.holder.y + 0.35;
    }
  }

  draw(book: AnimBook, dt: number, override?: (e: Extra) => AnimName | null): DrawActor[] {
    return this.list.map((e) => {
      const v = Math.hypot(e.vx, e.vy);
      const gk = e.p.pos === 'GK';
      const anim = override?.(e) ?? (gk ? (v > 1 ? 'gkRun' : 'gkIdle') : v < 0.8 ? 'idle' : e === this.holder ? 'dribble' : 'run');
      return { key: e.key, sheet: sheetKey(e.p.id, e.side), x: e.x, y: e.y, face: e.face, anim, time: book.play(e.key, anim, dt), side: e.side, star: e.p.star };
    });
  }
}
