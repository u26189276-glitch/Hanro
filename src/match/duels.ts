/**
 * Short one-on-one moments: a shot at a goalkeeper, a save, a tackle, and the timing taps of a penalty corner.
 * All are pure and seeded. Goal coordinates: y is metres right of centre as the shooter sees it, z is height.
 */
import { clamp, lerp } from '../core/math';
import { Rng } from '../core/rng';
import { GOAL_H, GOAL_HALF } from './pitch';
import { norm, tuningFor } from './tuning';
import type { MatchPlayer } from './types';

// ---- shooting ---------------------------------------------------------------------------------

export interface Blocker {
  y: number;
  /** Height covered, from the ground. */
  h: number;
  w: number;
}
export type ShotOutcome = 'goal' | 'saved' | 'parried' | 'post' | 'wide' | 'blocked' | 'slow';

export interface ShotSetup {
  shooter: MatchPlayer;
  keeper: MatchPlayer;
  level: number;
  seed: number;
  /** Seconds before the chance is gone. */
  limit: number;
  /** Seconds for the ball to reach the goal. */
  flight: number;
  blockers: Blocker[];
  /** Highest legal target. A first hit at a corner must stay under the backboard, 46 centimetres. */
  maxZ: number;
  /** Multiplies the size of the error. */
  wobble: number;
  kind: 'stroke' | 'flick' | 'hit' | 'slip';
}

/** Aim with the reticle, let the goalkeeper lean the wrong way, then release when the ring is tight. */
export class ShotDuel {
  time = 0;
  aimY = 0;
  aimZ: number;
  lean = 0;
  done = false;
  outcome: ShotOutcome | null = null;
  /** Where the ball went and where the keeper ended up, for the view. */
  hit = { y: 0, z: 0 };
  gloves = { y: 0, z: 1 };
  readonly period: number;
  private rng: Rng;

  constructor(readonly s: ShotSetup) {
    this.rng = new Rng(s.seed);
    this.aimZ = Math.min(1, s.maxZ);
    this.period = lerp(0.62, 0.95, norm(s.shooter.sho));
  }

  /** 0 is a tight ring (best), 1 is wide open. */
  ring(): number {
    return Math.abs(Math.sin((this.time / this.period) * Math.PI));
  }

  aim(y: number, z: number): void {
    this.aimY = clamp(y, -GOAL_HALF - 0.9, GOAL_HALF + 0.9);
    this.aimZ = clamp(z, 0.12, Math.min(this.s.maxZ, GOAL_H + 0.7));
  }

  step(dt: number): void {
    if (this.done) return;
    this.time += dt;
    const k = norm(this.s.keeper.gk);
    // The keeper follows the reticle with a delay. Switching late sends them the wrong way.
    const follow = lerp(1.0, 2.6, k) * lerp(0.75, 1.2, this.s.level);
    const max = lerp(0.35, 0.8, k);
    this.lean += (clamp(this.aimY * 0.4, -max, max) - this.lean) * (1 - Math.exp(-dt * follow));
    if (this.time >= this.s.limit) this.finish('slow');
  }

  release(): void {
    if (this.done) return;
    const { shooter, keeper, level } = this.s;
    const t = tuningFor(level);
    const skill = norm(shooter.sho);
    const calm = shooter.traits.includes('ice') ? 0.75 : 1;
    const flicker = this.s.kind === 'flick' && shooter.traits.includes('flicker') ? 0.75 : 1;
    const spread = (0.08 + this.ring() * 0.62) * lerp(1.25, 0.6, skill) * this.s.wobble * calm * flicker;
    this.hit.y = this.aimY + this.rng.normal(0, spread);
    this.hit.z = Math.max(0.08, this.aimZ + this.rng.normal(0, spread * 0.6));
    const { y, z } = this.hit;

    const k = norm(keeper.gk) * (keeper.traits.includes('wall') ? 1.12 : 1);
    const react = t.keeperReact * lerp(1.2, 0.85, k);
    const move = Math.max(0, this.s.flight - react) * lerp(4.6, 7.2, k) * t.keeperReach;
    const dy = y - this.lean;
    const gy = this.lean + clamp(dy, -move, move);
    const reach = lerp(0.6, 0.95, k) * t.keeperReach;
    const dz = z > 1.7 ? (z - 1.7) * 1.1 : z < 0.3 ? 0.22 : 0;
    const miss = Math.hypot(y - gy, dz);
    this.gloves = { y: gy, z: Math.min(z, 2.1) };

    for (const b of this.s.blockers) {
      if (Math.abs(y - b.y) < b.w && z < b.h && this.rng.chance(0.82)) return this.finish('blocked');
    }
    const onFrame = Math.abs(Math.abs(y) - GOAL_HALF) < 0.09 && z < GOAL_H;
    const onBar = Math.abs(z - GOAL_H) < 0.09 && Math.abs(y) < GOAL_HALF;
    if (onFrame || onBar) return this.finish('post');
    if (Math.abs(y) > GOAL_HALF || z > GOAL_H) return this.finish('wide');
    if (miss < reach * 0.72) return this.finish('saved');
    if (miss < reach) return this.finish(this.rng.chance(0.7) ? 'parried' : 'goal');
    this.finish('goal');
  }

  private finish(o: ShotOutcome): void {
    this.done = true;
    this.outcome = o;
  }
}

// ---- saving -----------------------------------------------------------------------------------

export interface SaveSetup {
  shooter: MatchPlayer;
  keeper: MatchPlayer;
  level: number;
  seed: number;
  kind: 'open' | 'corner' | 'stroke' | 'shootout';
}

/** Steer the gloves to where the ball is going. The marker starts vague and sharpens as the ball comes. */
export class SaveDuel {
  time = 0;
  /** The shot leaves at this moment. */
  readonly strikeAt: number;
  readonly flight: number;
  readonly target: { y: number; z: number };
  gloves = { y: 0, z: 1.0 };
  want = { y: 0, z: 1.0 };
  readonly reach: number;
  readonly speed: number;
  done = false;
  outcome: 'saved' | 'parried' | 'goal' | 'wide' | null = null;
  private noise: { y: number; z: number };

  constructor(readonly s: SaveSetup) {
    const rng = new Rng(s.seed);
    const t = tuningFor(s.level);
    const sho = norm(s.shooter.sho);
    const gk = norm(s.keeper.gk) * (s.keeper.traits.includes('wall') ? 1.1 : 1);
    this.strikeAt = rng.range(0.7, 1.5);
    this.flight = lerp(1.05, 0.62, s.level * 0.65 + sho * 0.35) * (s.kind === 'stroke' ? 0.92 : 1);
    const side = rng.chance(0.5) ? 1 : -1;
    const off = rng.chance(lerp(0.12, 0.04, sho)) ? 0.7 : 0;
    this.target = {
      y: side * (rng.range(0.3, 0.93) * GOAL_HALF + off),
      z: rng.chance(0.5) ? rng.range(0.15, 0.7) : rng.range(0.9, 2.35),
    };
    this.noise = { y: rng.range(-1.5, 1.5), z: rng.range(-0.8, 0.8) };
    this.reach = lerp(0.52, 0.86, gk) * lerp(1.12, 0.95, s.level);
    this.speed = lerp(3.1, 5.2, gk) * Math.sqrt(t.window);
  }

  steer(y: number, z: number): void {
    this.want.y = clamp(y, -GOAL_HALF - 0.4, GOAL_HALF + 0.4);
    this.want.z = clamp(z, 0.15, GOAL_H);
  }

  /** 0 before the strike, 1 as the ball arrives. */
  progress(): number {
    return clamp((this.time - this.strikeAt) / this.flight, 0, 1);
  }

  /** What the player is shown: the target, blurred early in the flight. */
  marker(): { y: number; z: number; blur: number } {
    const p = this.progress();
    const blur = clamp(1 - p / 0.45, 0, 1);
    return { y: this.target.y + this.noise.y * blur, z: Math.max(0.1, this.target.z + this.noise.z * blur), blur };
  }

  step(dt: number): void {
    if (this.done) return;
    this.time += dt;
    const live = this.time >= this.strikeAt;
    const dy = this.want.y - this.gloves.y;
    const dz = this.want.z - this.gloves.z;
    const d = Math.hypot(dy, dz);
    const v = this.speed * (live ? 1 : 0.35);
    if (d > 0.001) {
      const m = Math.min(d, v * dt);
      this.gloves.y += (dy / d) * m;
      this.gloves.z += (dz / d) * m;
    }
    if (!live) {
      // Leaving the middle before the strike is a gamble the shooter would punish.
      this.gloves.y = clamp(this.gloves.y, -0.9, 0.9);
      return;
    }
    if (this.progress() >= 1) {
      this.done = true;
      const miss = Math.hypot(this.target.y - this.gloves.y, (this.target.z - this.gloves.z) * 0.8);
      if (miss <= this.reach * 0.75) this.outcome = 'saved';
      else if (miss <= this.reach) this.outcome = 'parried';
      else this.outcome = Math.abs(this.target.y) > GOAL_HALF ? 'wide' : 'goal';
    }
  }
}

// ---- tackling ---------------------------------------------------------------------------------

export interface TackleSetup {
  attacker: MatchPlayer;
  defender: MatchPlayer;
  level: number;
  seed: number;
}
export interface Feint {
  at: number;
  dir: -1 | 1;
  real: boolean;
}
export type TackleOutcome = 'won' | 'beaten' | 'foul' | 'held';

/** The attacker sells a dummy or two, then goes. Match the real move, not the fake. */
export class TackleDuel {
  time = 0;
  readonly moves: Feint[] = [];
  readonly window: number;
  readonly end: number;
  done = false;
  outcome: TackleOutcome | null = null;
  chosen = 0;
  private rng: Rng;

  constructor(readonly s: TackleSetup) {
    this.rng = new Rng(s.seed);
    const t = tuningFor(s.level);
    const silk = norm(s.attacker.stk);
    const fakes = this.rng.chance(0.25 + silk * 0.5 + s.level * 0.2) ? (this.rng.chance(silk * 0.5) ? 2 : 1) : 0;
    let at = this.rng.range(0.75, 1.15);
    for (let i = 0; i < fakes; i++) {
      this.moves.push({ at, dir: this.rng.chance(0.5) ? 1 : -1, real: false });
      at += this.rng.range(0.4, 0.6);
    }
    this.moves.push({ at, dir: this.rng.chance(0.5) ? 1 : -1, real: true });
    this.window = lerp(0.42, 0.62, norm(s.defender.tac)) * t.window;
    this.end = at + this.window + 0.15;
  }

  get realMove(): Feint {
    return this.moves[this.moves.length - 1]!;
  }
  /** The move being shown right now, if any. */
  current(): Feint | null {
    let c: Feint | null = null;
    for (const m of this.moves) if (this.time >= m.at) c = m;
    return c && (c.real || this.time < c.at + 0.3) ? c : null;
  }

  commit(dir: -1 | 1): void {
    if (this.done) return;
    this.chosen = dir;
    const r = this.realMove;
    const early = this.time < r.at;
    this.done = true;
    if (early) this.outcome = 'beaten';
    else if (dir !== r.dir) this.outcome = 'beaten';
    else if (this.time <= r.at + this.window * 0.72) this.outcome = 'won';
    else this.outcome = this.rng.chance(0.55) ? 'foul' : 'won';
  }

  step(dt: number): void {
    if (this.done) return;
    this.time += dt;
    if (this.time > this.end) {
      this.done = true;
      this.outcome = this.rng.chance(0.35 + norm(this.s.defender.tac) * 0.25) ? 'held' : 'beaten';
    }
  }
}

// ---- penalty corners --------------------------------------------------------------------------

export type Routine = 'flick' | 'hit' | 'slip' | 'tip';
export type CornerDefence = 'rush' | 'box' | 'posts' | 'wide';

export const ROUTINES: Record<Routine, { name: string; line: string }> = {
  flick: { name: 'Drag flick', line: 'Any height. Needs time at the top.' },
  hit: { name: 'Low hit', line: 'Fastest shot, but it must stay on the backboard.' },
  slip: { name: 'Slip left', line: 'One extra pass to dodge the first runner.' },
  tip: { name: 'Near post tip', line: 'One tap, all timing.' },
};
export const CORNER_DEFENCES: Record<CornerDefence, { tell: string; weak: Routine; strong: Routine }> = {
  rush: { tell: 'Their first runner is on the toes, ready to sprint.', weak: 'slip', strong: 'flick' },
  box: { tell: 'They are packed low in front of goal.', weak: 'flick', strong: 'hit' },
  posts: { tell: 'Two defenders are hugging the posts.', weak: 'tip', strong: 'slip' },
  wide: { tell: 'They are shading left to cut out the slip.', weak: 'hit', strong: 'slip' },
};

/** A marker that sweeps back and forth. Tap when it is over the middle. */
export class TimingBar {
  time = 0;
  done = false;
  quality = 0;
  constructor(readonly period: number, readonly zone: number) {}
  pos(): number {
    const p = (this.time / this.period) % 2;
    return p < 1 ? p : 2 - p;
  }
  step(dt: number): void {
    if (this.done) return;
    this.time += dt;
    if (this.time > this.period * 5) {
      this.done = true;
      this.quality = 0.15;
    }
  }
  tap(): number {
    if (this.done) return this.quality;
    this.done = true;
    const off = Math.abs(this.pos() - 0.5);
    const half = this.zone / 2;
    this.quality = off <= half * 0.35 ? 1 : off <= half ? 0.8 : clamp(0.7 - (off - half) * 1.8, 0.1, 0.7);
    return this.quality;
  }
}

/** A ring that closes once. Tap as it meets the ball. */
export class ClosingRing {
  time = 0;
  done = false;
  quality = 0;
  constructor(readonly length: number, readonly window: number) {}
  /** 1 is wide open, 0 is closed; below 0 is late. */
  size(): number {
    return 1 - this.time / this.length;
  }
  step(dt: number): void {
    if (this.done) return;
    this.time += dt;
    if (this.time > this.length + this.window * 1.6) {
      this.done = true;
      this.quality = 0.1;
    }
  }
  tap(): number {
    if (this.done) return this.quality;
    this.done = true;
    const off = Math.abs(this.time - this.length);
    this.quality = off < this.window * 0.35 ? 1 : off < this.window ? 0.8 : clamp(0.65 - (off - this.window) * 1.6, 0.05, 0.65);
    return this.quality;
  }
}

export interface CornerSetup {
  injector: MatchPlayer;
  trapper: MatchPlayer;
  flicker: MatchPlayer;
  keeper: MatchPlayer;
  defence: CornerDefence;
  level: number;
  seed: number;
  bonus: number;
}

export class CornerDuel {
  stage: 'choose' | 'inject' | 'trap' | 'shot' | 'tip' | 'done' = 'choose';
  routine: Routine | null = null;
  inject: TimingBar;
  trap: ClosingRing;
  tip: ClosingRing | null = null;
  shot: ShotDuel | null = null;
  outcome: ShotOutcome | 'fumble' | null = null;
  private rng: Rng;

  constructor(readonly s: CornerSetup) {
    this.rng = new Rng(s.seed);
    const w = tuningFor(s.level).window * (1 + s.bonus);
    this.inject = new TimingBar(lerp(0.55, 0.75, norm(s.injector.pas)), clamp(0.24 * w, 0.12, 0.42));
    this.trap = new ClosingRing(0.85, clamp(lerp(0.1, 0.15, norm(s.trapper.stk)) * w, 0.07, 0.24));
  }

  choose(r: Routine): void {
    if (this.stage !== 'choose') return;
    this.routine = r;
    this.stage = 'inject';
  }

  tap(): void {
    if (this.stage === 'inject') {
      this.inject.tap();
      this.stage = 'trap';
    } else if (this.stage === 'trap') {
      this.trap.tap();
      this.afterTrap();
    } else if (this.stage === 'tip' && this.tip) {
      this.tip.tap();
      this.resolveTip();
    }
  }

  step(dt: number): void {
    if (this.stage === 'inject') {
      this.inject.step(dt);
      if (this.inject.done) this.stage = 'trap';
    } else if (this.stage === 'trap') {
      this.trap.step(dt);
      if (this.trap.done) this.afterTrap();
    } else if (this.stage === 'tip' && this.tip) {
      this.tip.step(dt);
      if (this.tip.done) this.resolveTip();
    } else if (this.stage === 'shot' && this.shot) {
      this.shot.step(dt);
      if (this.shot.done) this.endShot();
    }
  }

  release(): void {
    if (this.stage !== 'shot' || !this.shot) return;
    this.shot.release();
    this.endShot();
  }

  private endShot(): void {
    this.outcome = this.shot!.outcome === 'slow' ? 'blocked' : this.shot!.outcome;
    this.stage = 'done';
  }

  private afterTrap(): void {
    const q = this.inject.quality * 0.45 + this.trap.quality * 0.55;
    if (this.trap.quality < 0.18 && this.rng.chance(0.75)) {
      this.outcome = 'fumble';
      this.stage = 'done';
      return;
    }
    const { defence, level } = this.s;
    if (this.routine === 'tip') {
      this.tip = new ClosingRing(lerp(0.95, 0.7, level), 0.13 * tuningFor(level).window * (0.7 + q * 0.5));
      this.stage = 'tip';
      return;
    }
    const kind = this.routine!;
    const blockers: Blocker[] = [];
    // The runner takes away one side of the goal, low.
    let limit = lerp(2.6, 1.55, level) * (0.62 + q * 0.5);
    if (defence === 'rush') limit *= kind === 'slip' ? 1.12 : 0.66;
    if (defence === 'box') blockers.push({ y: -0.8, h: 0.95, w: 0.42 }, { y: 0.8, h: 0.95, w: 0.42 });
    if (defence === 'posts') blockers.push({ y: -2.35, h: 1.5, w: 0.36 }, { y: 2.35, h: 1.5, w: 0.36 });
    if (defence === 'rush' || defence === 'wide') blockers.push({ y: 2.35, h: 1.4, w: 0.34 });
    if (defence === 'wide' && kind === 'slip') {
      limit *= 0.62;
      blockers.push({ y: -1.4, h: 1.4, w: 0.45 });
    }
    const flight = kind === 'hit' ? 0.42 : kind === 'flick' ? 0.52 : 0.47;
    this.shot = new ShotDuel({
      shooter: this.s.flicker, keeper: this.s.keeper, level, seed: this.rng.int(1, 1e9), limit, flight, blockers,
      maxZ: kind === 'hit' ? 0.46 : 3.3, wobble: lerp(1.35, 0.8, q) * (1 - this.s.bonus), kind,
    });
    // The slip drags the goalkeeper across before the shot.
    if (kind === 'slip') this.shot.lean = defence === 'wide' ? 0 : 0.7;
    this.stage = 'shot';
  }

  private resolveTip(): void {
    const q = this.tip!.quality;
    const skill = norm(this.s.flicker.sho);
    const k = norm(this.s.keeper.gk);
    const base = q >= 1 ? 0.8 : q >= 0.8 ? 0.55 : q * 0.3;
    const d = this.s.defence === 'posts' ? 0.12 : this.s.defence === 'box' ? -0.08 : 0;
    const p = clamp(base + d + (skill - k) * 0.25 + (1 - this.s.level) * 0.05, 0.02, 0.92);
    if (this.rng.chance(p)) this.outcome = 'goal';
    else this.outcome = q < 0.5 ? 'wide' : this.rng.chance(0.35) ? 'parried' : 'saved';
    this.stage = 'done';
  }
}
