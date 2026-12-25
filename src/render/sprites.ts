import type { Kit } from '../match/types';
import type { Look } from './looks';
import { P, shade, tint } from './palette';
import { Pix } from './pix';

/** Every frame is 36 by 36 with the feet at (16, 31), looking right. */
export const FRAME = 36;
export const FOOT_X = 16;
export const FOOT_Y = 31;
const COLS = 8;

interface Pose {
  /** Hip offset from standing. */
  hx?: number;
  hy?: number;
  /** How far the neck leans forward. */
  lean?: number;
  /** Feet: x offset and lift. First is the near leg. */
  f1: [number, number];
  f2: [number, number];
  /** Hands and the head of the stick, from the point between the feet. */
  hand?: [number, number];
  hand2?: [number, number];
  stick?: [number, number] | null;
  head?: [number, number];
  /** Lying pose for a dive: 1 is full stretch. */
  dive?: number;
  mouth?: boolean;
}

export type AnimName =
  | 'idle' | 'run' | 'dribble' | 'hit' | 'push' | 'dodge' | 'back' | 'windup' | 'lunge' | 'stun' | 'trap' | 'cheer'
  | 'slump' | 'flick' | 'gkIdle' | 'gkRun' | 'gkDive' | 'slide';

const cyc = (i: number, n: number): number => (i / n) * Math.PI * 2;
const runLegs = (i: number, n: number, reach: number, lift: number): Pick<Pose, 'f1' | 'f2' | 'hy'> => {
  const a = cyc(i, n);
  return {
    f1: [Math.cos(a) * reach, Math.max(0, Math.sin(a)) * lift],
    f2: [Math.cos(a + Math.PI) * reach, Math.max(0, Math.sin(a + Math.PI)) * lift],
    hy: Math.abs(Math.sin(a)) * 1.2,
  };
};
const times = (n: number, f: (i: number) => Pose): Pose[] => Array.from({ length: n }, (_, i) => f(i));

export const ANIMS: Record<AnimName, { fps: number; loop: boolean; poses: Pose[] }> = {
  idle: { fps: 3, loop: true, poses: times(2, (i) => ({ f1: [2, 0], f2: [-3, 0], hy: -i, lean: 2, hand: [4, -11 + i], stick: [9, -1] })) },
  run: { fps: 13, loop: true, poses: times(6, (i) => ({ ...runLegs(i, 6, 5.5, 4), lean: 3, hand: [4 + Math.cos(cyc(i, 6)), -13], hand2: [0 - Math.cos(cyc(i, 6)), -12], stick: [9 + Math.cos(cyc(i, 6)), -6] })) },
  dribble: { fps: 13, loop: true, poses: times(6, (i) => ({ ...runLegs(i, 6, 5, 3.4), lean: 5, hand: [6, -10], stick: [11 + (i % 3), 0] })) },
  hit: {
    fps: 15, loop: false,
    poses: [
      { f1: [4, 0], f2: [-4, 0], lean: 1, hand: [-3, -14], stick: [-12, -19] },
      { f1: [5, 0], f2: [-4, 0], lean: 4, hand: [2, -11], stick: [-6, -3] },
      { f1: [6, 0], f2: [-4, 1], lean: 5, hand: [6, -10], stick: [12, 0] },
      { f1: [6, 0], f2: [-3, 2], lean: 4, hand: [9, -14], stick: [16, -22] },
      { f1: [5, 0], f2: [-3, 1], lean: 3, hand: [7, -16], stick: [9, -25] },
    ],
  },
  push: { fps: 13, loop: false, poses: [
    { f1: [5, 0], f2: [-5, 0], hy: -1, lean: 5, hand: [4, -9], stick: [5, 0] },
    { f1: [6, 0], f2: [-5, 0], hy: -2, lean: 6, hand: [8, -9], stick: [15, -1] },
    { f1: [6, 0], f2: [-5, 0], hy: -1, lean: 5, hand: [8, -10], stick: [15, -3] },
  ] },
  flick: { fps: 12, loop: false, poses: [
    { f1: [7, 0], f2: [-6, 0], hy: -3, lean: 4, hand: [0, -7], stick: [-6, 0] },
    { f1: [8, 0], f2: [-6, 0], hy: -4, lean: 6, hand: [5, -7], stick: [5, 0] },
    { f1: [8, 0], f2: [-5, 1], hy: -3, lean: 7, hand: [10, -10], stick: [17, -5] },
    { f1: [7, 0], f2: [-4, 2], hy: -1, lean: 6, hand: [10, -14], stick: [16, -17] },
  ] },
  dodge: { fps: 12, loop: false, poses: [
    { f1: [6, 0], f2: [-5, 1], hy: -3, lean: 0, hand: [6, -8], stick: [12, 0] },
    { f1: [4, 3], f2: [-6, 0], hy: 1, lean: 5, hand: [6, -10], stick: [9, 0] },
    { f1: [6, 0], f2: [-4, 3], hy: 0, lean: 6, hand: [6, -10], stick: [12, 0] },
  ] },
  back: { fps: 8, loop: false, poses: [
    { f1: [6, 0], f2: [-5, 0], hy: -2, lean: -3, hand: [3, -9], stick: [7, 0] },
    { f1: [4, 0], f2: [-6, 1], hy: -1, lean: -2, hand: [0, -9], stick: [-3, 0] },
    { f1: [3, 0], f2: [-4, 0], hy: -1, lean: 0, hand: [1, -9], stick: [2, 0] },
  ] },
  windup: { fps: 10, loop: true, poses: times(2, (i) => ({ f1: [5, i], f2: [-5, 1 - i], hy: -3, lean: 4, hand: [3, -10], stick: [8 + i, -3] })) },
  lunge: { fps: 14, loop: false, poses: [
    { f1: [9, 0], f2: [-7, 0], hy: -5, lean: 7, hand: [10, -7], stick: [17, 0] },
    { f1: [10, 0], f2: [-8, 0], hy: -6, lean: 8, hand: [12, -6], stick: [19, 0] },
  ] },
  stun: { fps: 5, loop: true, poses: times(2, (i) => ({ f1: [5, 0], f2: [-6, 0], hy: -6 - i, lean: 5, hand: [8, -3], stick: [15, 0], head: [2, 1] })) },
  trap: { fps: 8, loop: false, poses: [{ f1: [4, 0], f2: [-4, 0], hy: -3, lean: 5, hand: [6, -8], stick: [12, 0] }] },
  cheer: { fps: 8, loop: true, poses: times(4, (i) => ({ ...runLegs(i, 4, 3, 4), hy: i % 2 ? 4 : 0, lean: 0, hand: [5, -23 - (i % 2)], hand2: [-5, -22], stick: [10, -30], mouth: true })) },
  slump: { fps: 2, loop: true, poses: times(2, (i) => ({ f1: [2, 0], f2: [-2, 0], hy: -1, lean: 3, hand: [4, -9], hand2: [-1, -9], stick: [6, 0], head: [2, 2 + i] })) },
  slide: { fps: 6, loop: true, poses: times(2, (i) => ({ f1: [8, 0], f2: [6, 0], hy: -7, lean: -3, hand: [4, -18 - i], hand2: [-7, -16 + i], stick: null, mouth: true })) },
  gkIdle: { fps: 4, loop: true, poses: times(2, (i) => ({ f1: [4, 0], f2: [-4, 0], hy: -2 - i, lean: 3, hand: [6, -12], hand2: [-1, -11], stick: [9, -4] })) },
  gkRun: { fps: 11, loop: true, poses: times(6, (i) => ({ ...runLegs(i, 6, 4.5, 3), hy: -1, lean: 3, hand: [6, -12], hand2: [0, -11], stick: [9, -5] })) },
  gkDive: { fps: 10, loop: false, poses: [
    { f1: [5, 0], f2: [-4, 0], hy: -4, lean: 5, hand: [9, -10], stick: [13, -6] },
    { f1: [-6, 1], f2: [-9, 0], dive: 1, hand: [13, -6], stick: null },
  ] },
};

export const SHEET_ROWS = Object.keys(ANIMS) as AnimName[];

const inPattern = (kit: Kit, x: number, y: number): boolean => {
  switch (kit.pattern) {
    case 'hoops': return y % 4 >= 2;
    case 'stripes': return (x + 40) % 4 >= 2;
    case 'halves': return x >= 0;
    case 'sash': return Math.abs(x + y - 5) <= 1;
    case 'chevron': return Math.abs(y - 2 - Math.abs(x)) <= 0.6;
    default: return false;
  }
};

function drawHead(b: Pix, x: number, y: number, l: Look, mouth: boolean, helmet: string | null): void {
  // Five wide, six tall, looking right.
  b.rect(x - 2, y - 3, 5, 6, l.skin);
  b.set(x - 2, y + 2, null);
  if (helmet) {
    b.rect(x - 3, y - 4, 6, 4, helmet);
    b.rect(x - 3, y, 2, 3, helmet);
    b.set(x + 3, y - 3, shade(helmet));
    for (const dy of [0, 2]) b.set(x + 3, y + dy, P.cloud);
    b.set(x + 1, y + 1, P.cloud);
    return;
  }
  b.set(x + 1, y - 1, P.ink);
  if (mouth) b.set(x + 2, y + 1, P.coralDark);
  if (l.beard) {
    b.set(x + 1, y + 2, l.hair);
    b.set(x + 2, y + 2, l.hair);
    b.set(x, y + 2, l.hair);
  }
  const h = l.hair;
  const top = (n: number): void => {
    b.rect(x - 2, y - 4, 4, 1, h);
    b.rect(x - 3, y - 3, n, 1, h);
    b.rect(x - 3, y - 2, 2, 2, h);
  };
  switch (l.style) {
    case 'buzz':
      b.rect(x - 2, y - 3, 5, 1, h);
      b.rect(x - 2, y - 2, 1, 2, h);
      break;
    case 'crop':
      top(6);
      break;
    case 'short':
      top(6);
      b.set(x + 3, y - 3, h);
      break;
    case 'mohawk':
      b.rect(x - 2, y - 5, 4, 2, h);
      b.set(x - 3, y - 3, h);
      break;
    case 'tail':
      top(6);
      b.rect(x - 5, y - 2, 2, 2, h);
      b.rect(x - 6, y, 2, 3, h);
      break;
    case 'bun':
      top(6);
      b.rect(x - 5, y - 5, 3, 3, h);
      break;
    case 'curls':
      b.rect(x - 3, y - 5, 6, 2, h);
      b.rect(x - 4, y - 4, 3, 5, h);
      b.set(x + 3, y - 3, h);
      break;
    case 'long':
      top(6);
      b.rect(x - 4, y - 1, 2, 5, h);
      break;
    case 'band':
      top(6);
      b.rect(x - 3, y - 2, 6, 1, P.ball);
      b.rect(x - 4, y - 1, 2, 3, h);
      break;
  }
}

function drawPose(b: Pix, ox: number, oy: number, p: Pose, kit: Kit, look: Look, keeper: boolean): void {
  const X = ox + FOOT_X;
  const Y = oy + FOOT_Y;
  const skinS = shade(look.skin, 0.25);
  const shirt = kit.shirt;
  const shirtS = shade(shirt, 0.25);
  if (p.dive) {
    // Full stretch, body flat, pads trailing.
    b.line(X - 9, Y - 4, X - 3, Y - 5, kit.shorts, 4);
    b.line(X - 15, Y - 3, X - 9, Y - 3, keeper ? P.paper : kit.socks, 4);
    b.line(X - 14, Y - 6, X - 8, Y - 6, keeper ? P.paperMid : kit.socks, 3);
    b.rect(X - 4, Y - 9, 9, 6, shirt);
    b.rect(X - 4, Y - 4, 9, 1, shirtS);
    drawHead(b, X + 7, Y - 8, look, false, keeper ? kit.trim : null);
    b.line(X + 4, Y - 5, X + 13, Y - 5, shirt, 2);
    b.rect(X + 12, Y - 7, 4, 4, keeper ? P.ball : look.skin);
    return;
  }
  const hx = X + (p.hx ?? 0);
  const hy = Y - 10 - (p.hy ?? 0);
  const nx = hx + (p.lean ?? 0);
  const ny = hy - 7;
  const leg = (f: [number, number], near: boolean): void => {
    const fx = X + f[0];
    const fy = Y - f[1];
    const kx = (hx + fx) / 2 + 1.4 + f[1] * 0.5;
    const ky = (hy + fy) / 2 - f[1] * 0.4;
    const sock = near ? kit.socks : shade(kit.socks, 0.3);
    if (keeper) {
      const pad = near ? P.paper : P.paperDark;
      b.line(hx, hy, kx, ky, kit.shorts, 3);
      b.line(kx, ky, fx, fy - 1, pad, 4);
      b.rect(Math.round(fx) - 1, Math.round(fy) - 1, 5, 2, pad);
      return;
    }
    b.line(hx, hy, kx, ky, near ? look.skin : skinS, 2);
    b.line(kx, ky, fx, fy - 1, sock, 2);
    b.rect(Math.round(fx) - 1, Math.round(fy), 4, 1, near ? P.white : P.cloud);
  };
  const hand = p.hand ?? [4, -11];
  const ax = X + hand[0];
  const ay = Y + hand[1];
  leg(p.f2, false);
  const h2 = p.hand2;
  if (h2) {
    b.line(nx - 1, ny + 1, X + h2[0], Y + h2[1], shirtS, 2);
    b.rect(X + h2[0], Y + h2[1], keeper ? 3 : 2, keeper ? 3 : 2, keeper ? P.ballDark : skinS);
  }
  // Torso, drawn row by row so that the kit pattern leans with the body.
  for (let r = 0; r < 8; r++) {
    const t = r / 7;
    const cx = Math.round(nx + (hx - nx) * t);
    const half = r < 2 ? 3 : r > 5 ? 2 : 3;
    for (let i = -half; i < half; i++) {
      const trim = inPattern(kit, i, r);
      b.set(cx + i, ny + r, i === -half ? (trim ? shade(kit.trim, 0.2) : shirtS) : trim ? kit.trim : shirt);
    }
  }
  if (keeper) b.rect(Math.round(nx) - 3, ny + 1, 7, 4, shirt);
  b.rect(Math.round(hx) - 3, hy, 6, 3, kit.shorts);
  b.rect(Math.round(hx) - 3, hy + 2, 6, 1, shade(kit.shorts, 0.25));
  leg(p.f1, true);
  const [ex, ey] = p.head ?? [0, 0];
  drawHead(b, Math.round(nx) + 1 + ex, ny - 3 + ey, look, !!p.mouth, keeper ? kit.trim : null);
  // Stick under the near arm, with the hook at the end.
  if (p.stick) {
    const sx = X + p.stick[0];
    const sy = Y + p.stick[1];
    const dx = Math.sign(sx - ax) || 1;
    b.line(ax - (sx - ax) * 0.25, ay - (sy - ay) * 0.25, sx, sy, P.wood, 1);
    b.line(ax, ay, ax + (sx - ax) * 0.3, ay + (sy - ay) * 0.3, tint(kit.trim, 0.1), 1);
    b.set(sx + dx, sy, P.wood);
    b.set(sx + dx, sy - 1, P.woodDark);
    b.set(sx, sy, P.woodDark);
  }
  b.line(nx, ny + 1, ax, ay, shirt, 2);
  b.line((nx + ax) / 2 + 0.5, (ny + 1 + ay) / 2, ax, ay, keeper ? shirt : look.skin, 2);
  b.rect(ax, ay, keeper ? 3 : 2, keeper ? 3 : 2, keeper ? P.ball : look.skin);
}

/** One sheet per player: a row for each animation. */
export function playerSheet(kit: Kit, look: Look, keeper: boolean): Pix {
  const b = new Pix(FRAME * COLS, FRAME * SHEET_ROWS.length);
  SHEET_ROWS.forEach((name, row) => {
    ANIMS[name].poses.forEach((pose, i) => {
      const cell = new Pix(FRAME, FRAME);
      drawPose(cell, 0, 0, pose, kit, look, keeper);
      cell.outline(P.ink);
      for (let y = 0; y < FRAME; y++) {
        const from = y * FRAME * 4;
        b.data.set(cell.data.subarray(from, from + FRAME * 4), ((row * FRAME + y) * b.w + i * FRAME) * 4);
      }
    });
  });
  return b;
}
export const frameIndex = (name: AnimName, i: number): number => SHEET_ROWS.indexOf(name) * COLS + i;
export function frameAt(name: AnimName, seconds: number): number {
  const a = ANIMS[name];
  const n = Math.floor(seconds * a.fps);
  return frameIndex(name, a.loop ? n % a.poses.length : Math.min(n, a.poses.length - 1));
}
