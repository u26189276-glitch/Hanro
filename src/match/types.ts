export type Pos = 'GK' | 'DF' | 'MF' | 'FW';
export type Side = 0 | 1;

export type TraitId =
  | 'flicker' | 'engine' | 'silk' | 'cannon' | 'ice' | 'magnet' | 'reader' | 'leader'
  | 'glass' | 'hothead' | 'drifter' | 'loyal' | 'showman' | 'poacher' | 'wall';

/** What the match needs to know about a player. The career builds this; the match never sees contracts. */
export interface MatchPlayer {
  id: number;
  name: string;
  short: string;
  pos: Pos;
  num: number;
  pac: number;
  stk: number;
  pas: number;
  sho: number;
  tac: number;
  gk: number;
  sta: number;
  ovr: number;
  star: boolean;
  traits: TraitId[];
  look: number;
  /** 0 to 1. Falls during a match. */
  energy: number;
}

export type StrokeType = 'push' | 'slap' | 'hit' | 'aerial' | 'reverse' | 'flick' | 'deflect';

export interface Aim {
  /** Radians. 0 points at the goal being attacked; positive turns towards the bottom of the screen. */
  angle: number;
  /** 0 to 1. */
  power: number;
  lift: boolean;
}

export type Stance = 'press' | 'hold' | 'drop';
export type Tempo = 'patient' | 'balanced' | 'direct';

export interface Kit {
  shirt: string;
  trim: string;
  shorts: string;
  socks: string;
  pattern: 'plain' | 'hoops' | 'sash' | 'halves' | 'stripes' | 'chevron';
}

export interface TeamSheet {
  name: string;
  short: string;
  kit: Kit;
  /** Outfield players on the pitch, then the bench. Index 0 is the goalkeeper. */
  players: MatchPlayer[];
  bench: MatchPlayer[];
  formation: string;
  stance: Stance;
  tempo: Tempo;
  /** Player ids for set pieces. */
  injector: number;
  trapper: number;
  flicker: number;
  strokeTaker: number;
  /** Extra set piece quality from staff, 0 to 0.2. */
  cornerBonus: number;
}

export interface Difficulty {
  /** 0 is gentle, 1 is as hard as it gets. */
  level: number;
}

export const FORMATIONS: Record<string, { df: number; mf: number; fw: number; note: string }> = {
  '4-3-3': { df: 4, mf: 3, fw: 3, note: 'Balanced. No weak spot, no surprise.' },
  '3-4-3': { df: 3, mf: 4, fw: 3, note: 'More passing options, thinner at the back.' },
  '4-4-2': { df: 4, mf: 4, fw: 2, note: 'Hard to play through, fewer runners.' },
  '3-3-4': { df: 3, mf: 3, fw: 4, note: 'Floods the circle. Expect counters.' },
  '5-3-2': { df: 5, mf: 3, fw: 2, note: 'Protects a lead. Attacks need patience.' },
};
