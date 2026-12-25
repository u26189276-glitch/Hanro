import { clamp, lerp } from '../core/math';

/** Everything the difficulty level changes, in one place. */
export interface Tuning {
  /** Seconds defenders take to see that something changed. */
  lag: number;
  /** Seconds of warning before a lunge. */
  windup: number;
  defSpeed: number;
  interceptReach: number;
  /** Metres defenders give the attacker they mark. */
  markGap: number;
  keeperReach: number;
  keeperReact: number;
  /** Real seconds of slow motion per aim. */
  focus: number;
  /** How many defenders may lunge together. */
  lungers: number;
  /** Multiplies the danger of simulated opposition attacks. */
  oppAttack: number;
  /** Width of the timing windows in duels and corners. */
  window: number;
}

export function tuningFor(level: number): Tuning {
  const l = clamp(level, 0, 1);
  return {
    lag: lerp(0.62, 0.16, l),
    windup: lerp(0.62, 0.3, l),
    defSpeed: lerp(0.84, 1.0, l),
    interceptReach: lerp(0.75, 1.3, l),
    markGap: lerp(4.6, 2.2, l),
    keeperReach: lerp(0.84, 1.1, l),
    keeperReact: lerp(0.32, 0.17, l),
    focus: lerp(5, 2.6, l),
    lungers: l > 0.7 ? 2 : 1,
    oppAttack: lerp(0.92, 1.28, l),
    window: lerp(1.35, 0.8, l),
  };
}

export const DIFFICULTIES = [
  { id: 'rookie', name: 'Rookie', level: 0.12, note: 'Slow tackles, long looks, a kind goalkeeper.' },
  { id: 'club', name: 'Club', level: 0.36, note: 'A fair contest once you know the controls.' },
  { id: 'pro', name: 'Pro', level: 0.6, note: 'Tight marking. Passes need thought.' },
  { id: 'elite', name: 'Elite', level: 0.85, note: 'Two tacklers at once and very little time.' },
] as const;
export type DifficultyId = (typeof DIFFICULTIES)[number]['id'] | 'adaptive';

/** Turns a 1 to 99 attribute into roughly 0 to 1. */
export const norm = (attr: number): number => clamp((attr - 25) / 70, 0, 1.05);
