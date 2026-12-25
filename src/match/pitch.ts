import { clamp } from '../core/math';

/** Metres. The team being played always attacks towards x = LENGTH. */
export const LENGTH = 91.4;
export const WIDTH = 55;
export const CY = WIDTH / 2;
export const CIRCLE_R = 14.63;
/** The goal is wider and taller than the real 3.66 by 2.14, so that a finger can aim at a corner of it. */
export const GOAL_HALF = 2.7;
export const GOAL_H = 2.6;
export const LINE_23 = 22.9;
export const PC_SPOT = 14.63;
export const STROKE_SPOT = 6.4;

/** Distance from a point to the goal line between the posts of the attacked goal. */
export function goalDist(x: number, y: number): number {
  const ny = clamp(y, CY - GOAL_HALF, CY + GOAL_HALF);
  return Math.hypot(LENGTH - x, y - ny);
}
export function inCircle(x: number, y: number): boolean {
  return x <= LENGTH && goalDist(x, y) <= CIRCLE_R;
}
/** A goal counts only if an attacker played the ball inside the circle. */
export function goalCounts(lastAttackerTouch: { x: number; y: number } | null): boolean {
  return !!lastAttackerTouch && inCircle(lastAttackerTouch.x, lastAttackerTouch.y);
}
export const betweenPosts = (y: number, z: number): boolean => Math.abs(y - CY) < GOAL_HALF && z < GOAL_H;
