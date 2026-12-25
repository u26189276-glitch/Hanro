import { Rng } from '../core/rng';
import { HAIRS, SKINS } from './palette';

export type HairStyle = 'buzz' | 'short' | 'crop' | 'tail' | 'bun' | 'curls' | 'long' | 'band' | 'mohawk';
export interface Look {
  skin: string;
  hair: string;
  style: HairStyle;
  beard: boolean;
  brow: number;
  jaw: number;
  freckles: boolean;
  glasses: boolean;
}
/** A person's appearance, always the same for the same number. */
export function lookFrom(seed: number): Look {
  const r = new Rng(seed * 2654435761);
  const skin = r.int(0, SKINS.length - 1);
  const style = r.pick<HairStyle>(['buzz', 'short', 'short', 'crop', 'tail', 'tail', 'bun', 'curls', 'long', 'band', 'mohawk']);
  const dark = skin >= 3;
  return {
    skin: SKINS[skin]!, hair: HAIRS[dark ? r.int(0, 2) : r.int(0, 5)]!, style,
    beard: !['tail', 'bun', 'long', 'band'].includes(style) && r.chance(0.35),
    brow: r.int(0, 2), jaw: r.int(0, 2), freckles: !dark && r.chance(0.15), glasses: r.chance(0.07),
  };
}
