/** Paints the pitch, the surrounds and the stands. All sizes are art pixels. */
import { Rng } from '../core/rng';
import { CIRCLE_R, CY, GOAL_H, GOAL_HALF, LENGTH, STROKE_SPOT, WIDTH, goalDist } from '../match/pitch';
import { HAIRS, P, SKINS, mix, shade } from './palette';
import { Pix } from './pix';

export const SX = 8;
export const SY = 3.7;
export const SZ = 8;
export const PAD_X = 46;
export const TOP = 74;
export const WORLD_W = Math.round(LENGTH * SX) + PAD_X * 2;
export const WORLD_H = TOP + Math.round(WIDTH * SY) + 20;
export const wx = (x: number): number => PAD_X + x * SX;
export const wy = (y: number, z = 0): number => TOP + y * SY - z * SZ;

export interface Venue {
  /** 0 to 5. Bigger clubs have bigger stands. */
  stand: number;
  time: 'day' | 'dusk' | 'night';
  colours: [string, string];
  /** 0 to 1. */
  crowd: number;
  seed: number;
}

export function paintGround(v: Venue): Pix {
  const b = new Pix(WORLD_W, WORLD_H);
  const r = new Rng(v.seed + 9);
  const dim = v.time === 'night' ? 0.16 : v.time === 'dusk' ? 0.06 : 0;
  const c = (hex: string): string => (dim ? mix(hex, P.night, dim) : hex);
  const turf = c(P.turf);
  const turfL = c(mix(P.turf, P.turfLight, 0.55));
  const turfD = c(P.turfDeep);
  const run = c(P.run);
  const runL = c(P.runLight);
  const x0 = PAD_X;
  const y0 = TOP;
  const x1 = PAD_X + LENGTH * SX;
  const y1 = TOP + WIDTH * SY;
  for (let y = TOP - 14; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const inside = x >= x0 - 14 && x < x1 + 14 && y >= y0 - 5 && y < y1 + 6;
      if (inside) {
        // Broad bands with a dithered seam, and scattered glints of water.
        const band = ((x - x0) / SX / 11.4) % 2;
        const near = Math.abs((band % 1) - 0.02) < 0.035;
        const light = near ? (x + y) % 2 === 0 : band < 1;
        b.set(x, y, light ? turfL : turf);
      } else {
        b.set(x, y, (x + y * 3) % 11 === 0 && y % 2 ? runL : run);
      }
    }
  }
  for (let i = 0; i < 900; i++) {
    const x = r.int(x0 - 12, Math.floor(x1) + 12);
    const y = r.int(y0 - 4, Math.floor(y1) + 4);
    const w = r.int(1, 3);
    b.rect(x, y, w, 1, r.chance(0.2) ? c(P.turfShine) : r.chance(0.5) ? turfD : turfL);
  }
  const line = c(P.white);
  const dot = (x: number, y: number): void => b.set(Math.floor(wx(x)), Math.floor(wy(y)), line);
  const vline = (x: number, dash = false): void => {
    for (let y = Math.round(y0); y <= y1; y++) if (!dash || Math.floor(y / 5) % 2 === 0) b.rect(Math.round(wx(x)), y, 1, 1, line);
  };
  for (let x = Math.round(x0); x <= x1; x++) {
    b.set(x, y0, line);
    b.set(x, y1, line);
  }
  vline(0);
  vline(LENGTH);
  vline(LENGTH / 2);
  vline(22.9);
  vline(LENGTH - 22.9);
  // Shooting circles, solid, with the dotted line five metres further out.
  for (let y = 0; y <= WIDTH; y += 0.05) {
    for (const [rad, dashed] of [[CIRCLE_R, false], [CIRCLE_R + 5, true]] as const) {
      const ny = Math.max(0, Math.abs(y - CY) - GOAL_HALF);
      if (ny > rad) continue;
      const dx = Math.sqrt(rad * rad - ny * ny);
      if (dashed && Math.floor(y / 1.4) % 2) continue;
      dot(LENGTH - dx, y);
      dot(dx, y);
    }
  }
  for (let x = LENGTH - CIRCLE_R; x <= LENGTH; x += 0.05) {
    for (const s of [-1, 1]) {
      const reach = Math.sqrt(Math.max(0, CIRCLE_R ** 2 - (LENGTH - x) ** 2));
      const y = CY + s * (GOAL_HALF + reach);
      if (goalDist(x, y) <= CIRCLE_R + 0.1) {
        dot(x, y);
        dot(LENGTH - x, y);
      }
    }
  }
  b.rect(Math.round(wx(LENGTH - STROKE_SPOT)), Math.round(wy(CY)), 2, 1, line);
  b.rect(Math.round(wx(STROKE_SPOT)), Math.round(wy(CY)), 2, 1, line);
  paintBoards(b, v, c);
  paintDugouts(b, c, v);
  return b;
}

function paintBoards(b: Pix, v: Venue, c: (h: string) => string): void {
  const y = TOP - 22;
  const r = new Rng(v.seed + 3);
  const cols = [P.paper, v.colours[0], P.night, P.ball, v.colours[1], P.dusk, P.coral, P.green];
  let x = 0;
  while (x < WORLD_W) {
    const w = r.int(38, 64);
    const bg = c(r.pick(cols));
    b.rect(x, y, w, 9, bg);
    b.rect(x, y + 8, w, 1, shade(bg, 0.35));
    b.rect(x + w - 1, y, 1, 9, c(P.ink));
    // Abstract marks instead of words, so nothing reads as a real brand.
    const fg = c(luma2(bg) > 0.5 ? P.night : P.paper);
    const kind = r.int(0, 4);
    const mx = x + 6;
    if (kind === 0) for (let i = 0; i < 5; i++) b.rect(mx + i * 6, y + 2, 4, 4, fg);
    else if (kind === 1) {
      b.disc(mx + 3, y + 4, 2, fg);
      b.rect(mx + 9, y + 3, w - 24, 1, fg);
      b.rect(mx + 9, y + 5, w - 30, 1, fg);
    } else if (kind === 2) for (let i = 0; i < w - 14; i++) b.set(mx + i, y + 4 + Math.round(Math.sin(i / 2.4) * 1.6), fg);
    else if (kind === 3) for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) b.rect(mx + i * 7 + k, y + 2 + k, 2, 1, fg);
    else {
      b.rect(mx, y + 2, 3, 5, fg);
      b.rect(mx + 5, y + 2, w - 20, 5, fg);
      b.rect(mx + 7, y + 4, w - 24, 1, bg);
    }
    x += w;
  }
  b.rect(0, y + 9, WORLD_W, 1, c(P.runDark));
}
const luma2 = (h: string): number => {
  const n = parseInt(h.slice(1), 16);
  return (((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255;
};

function paintDugouts(b: Pix, c: (h: string) => string, v: Venue): void {
  for (const [i, x] of [300, 440].entries()) {
    b.rect(x, TOP - 28, 60, 16, c(P.night));
    b.rect(x, TOP - 30, 60, 3, c(i ? P.cloud : v.colours[0]));
    b.rect(x + 1, TOP - 14, 58, 2, c(P.dusk));
    for (let k = 0; k < 6; k++) {
      b.rect(x + 5 + k * 9, TOP - 23, 4, 4, SKINS[(k * 3 + i + v.seed) % 6]!);
      b.rect(x + 5 + k * 9, TOP - 25, 4, 2, HAIRS[(k * 5 + i + v.seed) % 7]!);
      b.rect(x + 4 + k * 9, TOP - 19, 6, 5, c(i ? P.fog : v.colours[0]));
    }
  }
}

/** Sky, trees and the structure of the stand. The people are drawn separately so that they can move. */
export function paintBack(v: Venue): Pix {
  const h = TOP - 22;
  const b = new Pix(WORLD_W, h);
  const sky = skyOf(v);
  const r = new Rng(v.seed + 5);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < WORLD_W; x++) {
      const t = (y / h) * 2 + (((x + y) % 2) - 0.5) * 0.35;
      b.set(x, y, sky[Math.max(0, Math.min(2, Math.floor(t)))]!);
    }
  if (v.time === 'night') for (let i = 0; i < 70; i++) b.set(r.int(0, WORLD_W), r.int(0, h - 16), r.chance(0.3) ? P.cloud : P.slate);
  const tree = v.time === 'day' ? ['#2c7a4c', '#23613f'] : v.time === 'dusk' ? ['#3a3565', '#2c2852'] : ['#141a33', '#10142a'];
  for (let x = -8; x < WORLD_W; x += r.int(7, 15)) {
    const rad = r.int(6, 12);
    b.disc(x, h - r.int(2, 9), rad, tree[r.int(0, 1)]!);
  }
  if (v.stand > 0) {
    const rows = standRows(v);
    const top = h - rows * 9 - 3;
    const [l, rr] = standSpan(v);
    b.rect(l, top, rr - l, h - top, P.night);
    for (let k = 0; k < rows; k++) {
      b.rect(l, top + 3 + k * 9 + 6, rr - l, 3, k % 2 ? P.dusk : mix(v.colours[0], P.night, 0.55));
    }
    if (v.stand >= 3) {
      b.rect(l - 4, top - 9, rr - l + 8, 4, mix(P.fog, P.night, 0.3));
      b.rect(l - 4, top - 5, rr - l + 8, 1, P.ink);
      for (let x = l + 20; x < rr; x += 96) b.rect(x, top - 5, 2, 8, P.slate);
    }
  } else {
    // A grass bank and a rope: this is where it starts.
    const g = v.time === 'day' ? '#4f9f55' : v.time === 'dusk' ? '#57507a' : '#1c2a40';
    b.rect(0, h - 9, WORLD_W, 9, g);
    for (let x = 0; x < WORLD_W; x += 3) b.set(x + (x % 2), h - 10, g);
  }
  // Floodlights.
  if (v.stand >= 1 || v.time !== 'day') {
    for (const x of [70, 260, 560, 750]) {
      b.rect(x, 6, 2, h - 6, P.slate);
      b.rect(x - 7, 3, 16, 6, P.dusk);
      const lit = v.time === 'day' ? P.cloud : P.paper;
      for (let i = 0; i < 4; i++) {
        b.rect(x - 6 + i * 4, 4, 2, 1, lit);
        b.rect(x - 6 + i * 4, 6, 2, 1, lit);
      }
    }
  }
  return b;
}
export const skyOf = (v: Venue): string[] =>
  v.time === 'day' ? ['#7cc4ea', '#a5d8f0', '#d5eef5'] : v.time === 'dusk' ? ['#39407f', '#8a5a94', '#e8876b'] : ['#0d0f24', '#141937', '#1f2750'];
export const standRows = (v: Venue): number => (v.stand <= 0 ? 1 : Math.min(4, 1 + Math.ceil(v.stand * 0.65)));
export const standSpan = (v: Venue): [number, number] => {
  const w = v.stand <= 0 ? WORLD_W : Math.min(WORLD_W, 330 + v.stand * 110);
  return [Math.round((WORLD_W - w) / 2), Math.round((WORLD_W + w) / 2)];
};

/** One row of spectators. */
export function paintCrowdRow(v: Venue, row: number): Pix {
  const [l, r1] = standSpan(v);
  const b = new Pix(r1 - l, 11);
  const r = new Rng(v.seed * 31 + row);
  for (let x = 1; x < r1 - l - 6; x += 6) {
    if (!r.chance(v.crowd * (v.stand <= 0 ? 0.35 : 0.95))) continue;
    const skin = r.pick(SKINS);
    const wear = r.chance(0.55) ? r.pick(v.colours) : r.pick([P.cloud, P.slate, P.amber, P.violet, P.paper, P.greenDark]);
    const j = r.int(0, 1);
    b.rect(x, 5 + j, 6, 6, mix(wear, P.night, 0.18));
    b.rect(x + 1, 2 + j, 4, 4, skin);
    b.rect(x + 1, 1 + j, 4, 2, r.pick(HAIRS));
    if (r.chance(0.18)) b.rect(x - 1, 5 + j, 8, 2, r.pick(v.colours));
  }
  return b;
}

/** The goal seen from the side: back part and front part, so that players can stand inside it. */
export function paintGoal(front: boolean): Pix {
  const deep = 11;
  const up = Math.round(GOAL_H * SZ);
  const span = Math.round(GOAL_HALF * 2 * SY);
  const b = new Pix(deep + 4, up + span + 3);
  const net = '#dfe8f6';
  const yf = up; // foot of the far post
  const yn = up + span; // foot of the near post
  if (!front) {
    for (let y = 0; y <= span + up; y++)
      for (let x = 1; x < deep; x++) {
        const topEdge = Math.round(x * 0.35);
        if (y < topEdge) continue;
        if ((x + y) % 3 === 0 || (x - y + 300) % 3 === 0) if (y < yn + 1) b.set(x + 1, y, net, 150);
      }
    b.rect(deep, 4, 1, yn - 3, P.fog);
    // Backboard along the ground, 46 centimetres high.
    b.rect(deep - 1, yf - 3, 2, span + 3, P.coralDark);
    b.rect(1, yf - up, 2, up, P.paper);
    b.rect(1, 0, 2, 1, P.white);
  } else {
    b.rect(1, 0, 2, span, P.white);
    b.rect(2, 0, 1, span, P.cloud);
    b.rect(1, yn - up, 2, up, P.white);
    b.rect(2, yn - up, 1, up, P.cloud);
    b.rect(1, yn, 2, 1, P.ink);
    for (let y = yn - up + 2; y < yn; y++)
      for (let x = 3; x < deep; x++) if ((x + y) % 3 === 0 || (x - y + 300) % 3 === 0) b.set(x, y, net, 120);
    b.rect(3, yn - 3, deep - 3, 3, P.coral);
  }
  return b;
}
