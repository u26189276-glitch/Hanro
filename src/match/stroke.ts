import { clamp, lerp } from '../core/math';
import { CY, GOAL_H, GOAL_HALF, LENGTH, inCircle } from './pitch';
import { norm } from './tuning';
import type { Aim, MatchPlayer, StrokeType } from './types';

export const GRAVITY = 9.8;
/** A watered turf runs fast, so the ball slows gently. */
export const FRICTION = 3.4;

export interface Stroke {
  type: StrokeType;
  shot: boolean;
  angle: number;
  /** Ground speed in metres per second. */
  speed: number;
  /** Upward speed at the strike. */
  vz: number;
  /** Seconds between the command and contact. Bigger strokes can be tackled in this time. */
  windup: number;
  /** Standard deviation of the direction, in radians. */
  error: number;
  /** How hard the ball is to trap, 0 to 1. */
  heat: number;
}

const BASE_ERROR: Record<StrokeType, number> = {
  push: 1.1, slap: 2.0, hit: 3.0, aerial: 2.4, reverse: 4.2, flick: 2.4, deflect: 5,
};
const WINDUP: Record<StrokeType, number> = {
  push: 0.05, slap: 0.15, hit: 0.27, aerial: 0.2, reverse: 0.2, flick: 0.16, deflect: 0,
};

/** Is this direction pointed at the goal mouth, or close enough to be meant as a shot? */
export function aimsAtGoal(x: number, y: number, angle: number, margin = 1.6): boolean {
  if (Math.cos(angle) <= 0.05) return false;
  const yAt = y + Math.tan(angle) * (LENGTH - x);
  return Math.abs(yAt - CY) < GOAL_HALF + margin;
}

export interface StrokeContext {
  /** True just after a cut to the player's left (up the screen): the ball is on the reverse side. */
  reverseSide: boolean;
  pressured: boolean;
  firstTime: boolean;
}

export function strokeTypeFor(x: number, y: number, aim: Aim, ctx: StrokeContext): StrokeType {
  const shot = inCircle(x, y) && aimsAtGoal(x, y, aim.angle);
  if (shot && aim.lift) return 'flick';
  if (shot && ctx.reverseSide && aim.power > 0.38) return 'reverse';
  if (aim.lift) return 'aerial';
  if (aim.power < 0.38) return 'push';
  return aim.power < 0.74 ? 'slap' : 'hit';
}

export function makeStroke(p: MatchPlayer, x: number, y: number, aim: Aim, ctx: StrokeContext): Stroke {
  const power = clamp(aim.power, 0.05, 1);
  const shot = inCircle(x, y) && aimsAtGoal(x, y, aim.angle);
  const type = strokeTypeFor(x, y, { ...aim, power }, ctx);
  const skill = norm(shot ? p.sho : p.pas);
  const boost = p.traits.includes('cannon') ? 1.1 : 1;
  let speed = 0;
  let vz = 0;
  const gx = (LENGTH - x) / Math.max(0.2, Math.cos(aim.angle));
  switch (type) {
    case 'push':
      speed = lerp(8.5, 15.5, power / 0.38);
      break;
    case 'slap':
      speed = lerp(16.5, 22.5, (power - 0.38) / 0.36);
      break;
    case 'hit':
      speed = lerp(23.5, 29, (power - 0.74) / 0.26) * boost;
      break;
    case 'reverse': {
      speed = lerp(21, 29, (power - 0.38) / 0.62) * boost;
      vz = liftFor(gx, speed, lerp(0.5, 1.5, power));
      break;
    }
    case 'flick':
      speed = lerp(15.5, 21, power) * boost;
      // A full pull lifts the ball over the bar. The sweet spot is about four fifths.
      vz = liftFor(gx, speed, lerp(0.35, 3.2, power));
      break;
    case 'aerial': {
      const d = aerialRange(power);
      const t = aerialTime(d);
      speed = d / t;
      vz = (GRAVITY * t) / 2;
      break;
    }
    case 'deflect':
      speed = 17;
      break;
  }
  if (shot && type !== 'flick' && type !== 'push') speed *= 0.94 + skill * 0.12;
  let error = BASE_ERROR[type] * lerp(1.45, 0.45, skill) * lerp(1.3, 1, p.energy);
  if (ctx.pressured) error *= 1.45;
  if (ctx.firstTime) error *= 1.35;
  if (p.traits.includes('ice')) error *= 0.88;
  return {
    type, shot, angle: aim.angle, speed, vz,
    windup: ctx.firstTime ? 0 : WINDUP[type],
    error: (error * Math.PI) / 180,
    heat: clamp((speed - 9) / 22, 0, 1) + (type === 'aerial' ? 0.25 : 0),
  };
}

export const aerialRange = (power: number): number => lerp(12, 42, power);
const aerialTime = (d: number): number => 0.29 * Math.sqrt(d);

/** Upward speed that puts the ball at height z after d metres. */
export function liftFor(d: number, speed: number, z: number): number {
  const t = Math.max(0.05, d / speed);
  return z / t + (GRAVITY * t) / 2;
}

/** Ball position t seconds after the strike, ignoring players. */
export function ballAt(x: number, y: number, s: Stroke, t: number): { x: number; y: number; z: number } {
  const air = s.vz > 0 ? (2 * s.vz) / GRAVITY : 0;
  let along: number;
  let z = 0;
  if (t < air) {
    along = s.speed * t;
    z = s.vz * t - (GRAVITY * t * t) / 2;
  } else {
    const landed = s.speed * air;
    const v = s.vz > 0 ? s.speed * 0.4 : s.speed;
    const gt = Math.min(t - air, v / FRICTION);
    along = landed + v * gt - (FRICTION * gt * gt) / 2;
  }
  return { x: x + Math.cos(s.angle) * along, y: y + Math.sin(s.angle) * along, z };
}

/** Where and when a shot crosses the goal line, or null if it never does. */
export function crossing(x: number, y: number, s: Stroke): { y: number; z: number; t: number; in: boolean } | null {
  const c = Math.cos(s.angle);
  if (c <= 0) return null;
  for (let t = 0; t < 3; t += 1 / 120) {
    const b = ballAt(x, y, s, t);
    if (b.x >= LENGTH) return { y: b.y, z: b.z, t, in: Math.abs(b.y - CY) < GOAL_HALF && b.z < GOAL_H };
  }
  return null;
}
