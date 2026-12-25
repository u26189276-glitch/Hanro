import type { Kit } from '../match/types';
import type { Look } from './looks';
import { P, shade, tint } from './palette';
import { Pix } from './pix';

export const BIG_W = 150;
export const BIG_H = 124;

/** Close-up player for the goal views. Positions are offsets from the point between the feet, y upwards. */
export interface BigPose {
  hip: [number, number];
  neck: [number, number];
  handL: [number, number];
  handR: [number, number];
  footL: [number, number];
  footR: [number, number];
  stick?: [number, number];
  /** Seen from behind. */
  back: boolean;
}

export function bigFigure(pose: BigPose, kit: Kit, look: Look, keeper: boolean): Pix {
  const b = new Pix(BIG_W, BIG_H);
  const X = BIG_W / 2;
  const Y = BIG_H - 6;
  const at = (p: [number, number]): [number, number] => [X + p[0], Y - p[1]];
  const [hx, hy] = at(pose.hip);
  const [nx, ny] = at(pose.neck);
  const shirtS = shade(kit.shirt, 0.25);

  const leg = (f: [number, number], s: number): void => {
    const [fx, fy] = at(f);
    const kx = (hx + s * 5 + fx) / 2 + s * 3;
    const ky = (hy + fy) / 2 - 1;
    if (keeper) {
      b.line(hx + s * 5, hy, kx, ky, kit.shorts, 9);
      b.line(kx, ky - 1, fx, fy - 3, P.paper, 11);
      b.line(kx + 3, ky, fx + 3, fy - 3, P.paperMid, 3);
      b.line(kx - 4, ky + 3, kx + 5, ky + 3, P.coral, 1);
      b.rect(Math.round(fx) - 6, Math.round(fy) - 4, 13, 5, P.paperMid);
    } else {
      b.line(hx + s * 4, hy, kx, ky, look.skin, 5);
      b.line(kx, ky, fx, fy - 2, kit.socks, 5);
      b.rect(Math.round(fx) - 3, Math.round(fy) - 2, 7, 3, P.white);
      b.rect(Math.round(fx) - 3, Math.round(fy), 7, 1, P.fog);
    }
  };
  leg(pose.footL, -1);
  leg(pose.footR, 1);

  // Shorts and shirt: slices between hip and neck.
  b.line(hx - 4, hy + 2, hx + 4, hy + 2, kit.shorts, 7);
  const n = Math.max(8, Math.round(Math.hypot(hx - nx, hy - ny)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const cx = nx + (hx - nx) * t;
    const cy = ny + (hy - ny) * t;
    const half = Math.round((keeper ? 11 : 9) - t * 3);
    for (let k = -half; k <= half; k++) {
      let c = k > half - 3 ? shirtS : kit.shirt;
      const on =
        (kit.pattern === 'hoops' && Math.floor(i / 4) % 2 === 1) || (kit.pattern === 'stripes' && Math.floor((k + 40) / 4) % 2 === 1) ||
        (kit.pattern === 'halves' && k >= 0) || (kit.pattern === 'sash' && Math.abs(k + i - 12) <= 2) ||
        (kit.pattern === 'chevron' && Math.abs(i - 5 - Math.abs(k)) <= 1.2);
      if (on) c = k > half - 3 ? shade(kit.trim, 0.2) : kit.trim;
      b.set(cx + k, cy, c);
      b.set(cx + k, cy + 0.6, c);
    }
  }
  if (pose.back) {
    const c = kit.pattern === 'plain' ? kit.trim : tint(kit.trim, 0.2);
    b.rect(Math.round((nx + hx) / 2) - 3, Math.round(ny + 8), 2, 7, c);
    b.rect(Math.round((nx + hx) / 2) + 1, Math.round(ny + 8), 4, 2, c);
    b.rect(Math.round((nx + hx) / 2) + 3, Math.round(ny + 8), 2, 7, c);
  }

  if (pose.stick) {
    const [sx, sy] = at(pose.stick);
    const [ax, ay] = at(pose.handR);
    b.line(ax - (sx - ax) * 0.2, ay - (sy - ay) * 0.2, sx, sy, P.wood, 2);
    b.line(ax, ay, ax + (sx - ax) * 0.3, ay + (sy - ay) * 0.3, kit.trim, 2);
    b.line(sx, sy, sx + Math.sign(sx - ax || 1) * 4, sy - 1, P.woodDark, 3);
  }
  const arm = (h: [number, number], s: number): void => {
    const [ax, ay] = at(h);
    const mx = (nx + s * 9 + ax) / 2 + s * 2;
    const my = (ny + 4 + ay) / 2 + 2;
    b.line(nx + s * 9, ny + 4, mx, my, s > 0 ? shirtS : kit.shirt, 6);
    b.line(mx, my, ax, ay, keeper ? (s > 0 ? shirtS : kit.shirt) : look.skin, keeper ? 5 : 4);
    if (keeper) {
      b.rect(Math.round(ax) - 5, Math.round(ay) - 6, 11, 11, P.ball);
      b.rect(Math.round(ax) - 5, Math.round(ay) + 3, 11, 2, P.ballDark);
      b.rect(Math.round(ax) - 3, Math.round(ay) - 4, 2, 6, P.ballDark);
      b.rect(Math.round(ax) + 1, Math.round(ay) - 4, 2, 6, P.ballDark);
    } else b.rect(Math.round(ax) - 2, Math.round(ay) - 2, 5, 5, look.skin);
  };
  arm(pose.handL, -1);
  arm(pose.handR, 1);

  // Head.
  const cx = Math.round(nx);
  const cy = Math.round(ny - 8);
  b.rect(cx - 2, cy + 5, 5, 4, shade(look.skin, 0.2));
  b.rect(cx - 5, cy - 6, 11, 12, look.skin);
  if (keeper) {
    const h = kit.trim;
    b.rect(cx - 6, cy - 8, 13, 7, h);
    b.rect(cx - 7, cy - 6, 15, 9, h);
    b.rect(cx - 5, cy - 9, 11, 2, tint(h, 0.2));
    if (!pose.back) {
      b.rect(cx - 4, cy - 3, 9, 8, look.skin);
      b.rect(cx - 3, cy - 1, 2, 2, P.ink);
      b.rect(cx + 2, cy - 1, 2, 2, P.ink);
      for (let i = -4; i <= 4; i += 2) b.rect(cx + i, cy + 2, 1, 5, P.cloud);
      b.rect(cx - 5, cy + 3, 11, 1, P.cloud);
      b.rect(cx - 4, cy + 6, 9, 1, P.cloud);
    } else b.rect(cx - 5, cy + 2, 11, 2, shade(h, 0.3));
  } else {
    const h = look.hair;
    if (pose.back) {
      b.rect(cx - 6, cy - 8, 13, look.style === 'buzz' ? 8 : 12, h);
      if (look.style === 'tail') b.rect(cx - 2, cy + 3, 4, 11, h);
      if (look.style === 'long') b.rect(cx - 5, cy + 2, 11, 9, h);
      if (look.style === 'bun') b.disc(cx, cy - 9, 4, h);
      if (look.style === 'curls') b.disc(cx, cy - 4, 9, h);
      if (look.style === 'band') b.rect(cx - 6, cy - 3, 13, 2, P.ball);
      b.rect(cx - 6, cy + 1, 1, 3, look.skin);
      b.rect(cx + 6, cy + 1, 1, 3, look.skin);
    } else {
      b.rect(cx - 6, cy - 8, 13, 4, h);
      b.rect(cx - 6, cy - 5, 2, 5, h);
      b.rect(cx + 5, cy - 5, 2, 5, h);
      b.rect(cx - 3, cy - 1, 2, 2, P.ink);
      b.rect(cx + 2, cy - 1, 2, 2, P.ink);
      b.rect(cx - 1, cy + 3, 3, 1, P.coralDark);
      if (look.style === 'curls') b.disc(cx, cy - 8, 6, h);
    }
  }
  b.outline(P.ink);
  return b;
}
