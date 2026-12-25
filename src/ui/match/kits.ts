import type { Kit } from '../../match/types';
import { KIT_COLOURS, P, colourGap, luma } from '../../render/palette';

/** The visitors change if the shirts are too alike, in brightness as well as in hue. */
export function awayKit(home: Kit, away: Kit): Kit {
  if (colourGap(home.shirt, away.shirt) > 0.36 && colourGap(away.shirt, P.turf) > 0.16) return away;
  const swap: Kit = { ...away, shirt: away.trim, trim: away.shirt, socks: away.trim };
  if (colourGap(home.shirt, swap.shirt) > 0.36 && colourGap(swap.shirt, P.turf) > 0.16) return swap;
  const plain = luma(home.shirt) > 0.55 ? '#23232f' : '#f6f6f0';
  return { ...away, shirt: plain, socks: plain, shorts: plain, trim: colourGap(plain, away.shirt) > 0.3 ? away.shirt : away.trim, pattern: away.pattern };
}
/** Goalkeepers wear whatever stands out from both sides. */
export function keeperKit(a: Kit, b: Kit, skip?: string): Kit {
  const pick = KIT_COLOURS.map((k) => k.hex)
    .filter((c) => c !== skip)
    .sort((x, y) => score(y) - score(x))[0]!;
  function score(c: string): number {
    return Math.min(colourGap(c, a.shirt), colourGap(c, b.shirt), colourGap(c, P.turf));
  }
  return { shirt: pick, trim: luma(pick) > 0.5 ? '#23232f' : '#f6f6f0', shorts: '#23232f', socks: '#f6f6f0', pattern: 'plain' };
}
