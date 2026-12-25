import type { Director } from '../../match/director';
import type { MatchPlayer, Side } from '../../match/types';
import type { Person } from '../../render/goalScene';
import type { Stage } from '../../render/stage';
import type { Handler, Input } from '../input';
import type { Hud } from './hud';

/** What every part of a match may use. */
export interface Ctx {
  stage: Stage;
  hud: Hud;
  input: Input;
  dir: Director;
  /** Stops the action for a moment to give a hit some weight. Seconds. */
  freeze(s: number): void;
  person(p: MatchPlayer, side: Side): Person;
  /** Shows a first-time explanation once, ever. */
  tip(id: string): Promise<void>;
  /** Survives from one attack to the next while the lesson is running. */
  lesson: { step: number; done: boolean };
  colours: [string[], string[]];
}

/** One phase of a match on screen. */
export interface Mode {
  handler: Handler;
  finished: boolean;
  update(dt: number): void;
  exit?(): void;
}
