import type { Kit } from '../match/types';
import { lookFrom } from './looks';
import { P, shade, tint } from './palette';
import { Pix } from './pix';

export const FACE = 24;

/** Head and shoulders for lists and cards. Age adds grey hair and lines. */
export function portraitPix(seed: number, kit: Kit, age = 25): Pix {
  const l = lookFrom(seed);
  const p = new Pix(FACE, FACE);
  const hair = age >= 33 && l.style !== 'band' ? '#9aa0ad' : l.hair;
  const hs = shade(hair, 0.35);
  const skinS = shade(l.skin, 0.2);
  // Shoulders and collar.
  p.rect(4, 20, 16, 4, kit.shirt);
  p.rect(6, 19, 12, 1, kit.shirt);
  p.rect(16, 20, 4, 4, shade(kit.shirt, 0.2));
  if (kit.pattern === 'halves') p.rect(12, 19, 8, 5, kit.trim);
  if (kit.pattern === 'stripes') for (const x of [5, 9, 13, 17]) p.rect(x, 20, 2, 4, kit.trim);
  if (kit.pattern === 'hoops') p.rect(4, 22, 16, 1, kit.trim);
  if (kit.pattern === 'sash') p.line(5, 20, 9, 23, kit.trim, 2);
  if (kit.pattern === 'chevron') { p.line(6, 20, 12, 23, kit.trim, 1); p.line(18, 20, 12, 23, kit.trim, 1); }
  // Neck and head.
  p.rect(10, 16, 5, 4, skinS);
  p.rect(9, 19, 7, 1, kit.trim);
  const w = 9 + (l.jaw === 2 ? 2 : l.jaw === 1 ? 1 : 0);
  const x0 = 12 - Math.floor(w / 2);
  p.rect(x0, 6, w, 9, l.skin);
  p.rect(x0 + 1, 15, w - 2, 2, l.skin);
  p.rect(x0 + 1, 5, w - 2, 1, l.skin);
  p.rect(x0 + w - 2, 7, 2, 8, skinS);
  p.rect(x0 - 1, 10, 1, 3, l.skin);
  p.rect(x0 + w, 10, 1, 3, skinS);
  // Eyes, brows, nose and mouth.
  const ey = 10;
  for (const ex of [9, 14]) {
    p.rect(ex, ey, 2, 2, P.white);
    p.set(ex + 1, ey, P.ink);
    p.set(ex + 1, ey + 1, P.ink);
    if (l.brow > 0) p.rect(ex - (ex === 9 && l.brow === 2 ? 1 : 0), ey - 2, l.brow === 2 ? 3 : 2, 1, hs);
  }
  p.set(12, 12, skinS);
  p.set(12, 13, skinS);
  p.rect(11, 15, 3, 1, shade(l.skin, 0.45));
  if (l.freckles) for (const [a, b] of [[8, 13], [10, 13], [14, 13], [16, 13]] as const) p.set(a, b, shade(l.skin, 0.25));
  if (age >= 31) { p.set(8, 13, skinS); p.set(16, 13, skinS); }
  if (l.beard) {
    p.rect(x0, 14, w, 1, hair);
    p.rect(x0 + 1, 16, w - 2, 1, hair);
    p.rect(x0, 13, 1, 2, hair);
    p.rect(x0 + w - 1, 13, 1, 2, hs);
    p.set(10, 15, hair);
    p.set(14, 15, hair);
  }
  if (l.glasses) {
    p.rect(8, 9, 4, 1, P.ink); p.rect(8, 12, 4, 1, P.ink); p.rect(13, 9, 4, 1, P.ink); p.rect(13, 12, 4, 1, P.ink);
    for (const x of [8, 11, 13, 16]) p.rect(x, 10, 1, 2, P.ink);
    p.set(12, 10, P.ink);
  }
  // Hair.
  const cap = (h: number): void => {
    p.rect(x0, 4, w, h, hair);
    p.rect(x0 + 1, 3, w - 2, 1, tint(hair, 0.12));
    p.rect(x0 + w - 2, 4, 2, h, hs);
  };
  switch (l.style) {
    case 'buzz': cap(2); break;
    case 'short': cap(3); p.rect(x0 - 1, 5, 1, 4, hair); p.rect(x0 + w, 5, 1, 4, hs); break;
    case 'crop': cap(3); p.rect(x0, 7, 4, 1, hair); break;
    case 'tail': cap(3); p.rect(x0 - 1, 5, 1, 5, hair); p.rect(x0 + w, 5, 3, 3, hair); p.rect(x0 + w + 1, 8, 2, 7, hs); break;
    case 'bun': cap(3); p.disc(12, 2, 2, hair); p.rect(x0 - 1, 5, 1, 4, hair); break;
    case 'curls': cap(3); for (const [a, b] of [[-1, 5], [1, 3], [4, 2], [7, 2], [w - 1, 3], [w, 6]] as const) p.disc(x0 + a, b, 2, hair); p.rect(x0 - 2, 7, 2, 4, hair); p.rect(x0 + w, 7, 2, 4, hs); break;
    case 'long': cap(3); p.rect(x0 - 2, 5, 2, 13, hair); p.rect(x0 + w, 5, 2, 13, hs); break;
    case 'band': cap(3); p.rect(x0 - 1, 6, w + 2, 2, P.ball); p.rect(x0 - 1, 4, 1, 2, hair); break;
    case 'mohawk': p.rect(10, 1, 5, 5, hair); p.rect(13, 1, 2, 5, hs); break;
  }
  p.outline(P.ink);
  return p;
}

/** A small shirt with shorts, for kit pickers and match cards. */
export function kitPix(k: Kit): Pix {
  const p = new Pix(22, 24);
  const inShirt = (x: number, y: number): boolean => (y >= 2 && y < 16 && x >= 6 && x < 16) || (y >= 2 && y < 8 && x >= 2 && x < 20 && y - 2 >= Math.max(0, 5 - x) * 0.6 && y - 2 >= Math.max(0, x - 16) * 0.6);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 22; x++) {
    if (!inShirt(x, y)) continue;
    const on = (k.pattern === 'hoops' && Math.floor((y - 2) / 3) % 2 === 1) || (k.pattern === 'stripes' && Math.floor(x / 2) % 2 === 1) || (k.pattern === 'halves' && x >= 11) ||
      (k.pattern === 'sash' && Math.abs(x - 6 - (y - 2) * 0.75) < 1.8) || (k.pattern === 'chevron' && Math.abs(y - 5 - (5 - Math.abs(x - 10.5)) * 0.9) < 1.3);
    const c = on ? k.trim : k.shirt;
    p.set(x, y, x > 13 ? shade(c, 0.16) : c);
  }
  p.rect(9, 2, 4, 1, k.trim);
  p.rect(10, 3, 2, 1, k.trim);
  p.rect(6, 17, 10, 3, k.shorts);
  p.rect(6, 20, 4, 3, k.shorts);
  p.rect(12, 20, 4, 3, shade(k.shorts, 0.16));
  p.outline(P.ink);
  return p;
}

export function cupPix(colour: string, small = false): Pix {
  const p = new Pix(20, 24);
  const d = shade(colour, 0.3);
  const l = tint(colour, 0.45);
  p.rect(5, 2, 10, 2, l);
  for (let y = 4; y < 13; y++) {
    const w = y < 9 ? 10 : 10 - (y - 8) * 2;
    p.rect(10 - w / 2, y, w, 1, colour);
    p.rect(10 + w / 2 - 2, y, 2, 1, d);
    if (y < 11) p.set(10 - w / 2 + 1, y, l);
  }
  if (!small) for (const s of [-1, 1]) {
    p.rect(s < 0 ? 2 : 15, 4, 3, 1, colour);
    p.rect(s < 0 ? 2 : 17, 4, 1, 4, colour);
    p.rect(s < 0 ? 3 : 15, 8, 2, 1, d);
  }
  p.rect(9, 13, 2, 4, d);
  p.rect(6, 17, 8, 2, colour);
  p.rect(5, 19, 10, 3, P.board);
  p.outline(P.ink);
  return p;
}
