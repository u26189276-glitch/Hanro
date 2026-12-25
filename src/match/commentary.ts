import type { Rng } from '../core/rng';

/** {a} attacker, {b} second attacker, {d} our defender, {k} our goalkeeper, {t} their club. */
export const LINES = {
  build: [
    '{t} work it out from the back.', '{a} takes a self-pass and goes.', '{a} finds {b} on the sideline.',
    '{t} switch the play. {b} has space.', 'Patient stuff from {t}.', '{a} drags it past the first challenge.',
    '{b} picks it up between the lines.', '{t} keep it moving, one touch each.', '{a} overheads it to {b}!',
    '{a} slaps it hard into midfield.', 'Quick free hit from {a}.', '{t} push their full backs on.',
  ],
  enter: [
    '{a} drives at the 23...', '{b} slips it into the circle!', '{a} beats one along the baseline!',
    'Crash ball from {a}!', '{a} spins inside...', '{b} has a sight of goal...', '{t} pour forward.',
    '{a} wriggles into the circle.',
  ],
  lostHigh: [
    'We squeeze up and {d} nicks it high!', '{d} reads the pass out. Great press.', '{a} is swarmed. Our ball up the pitch!',
    'Loose trap from {a}, and {d} pounces.',
  ],
  lostMid: [
    '{d} steps in and takes it cleanly.', '{a} runs into traffic. Our ball.', 'Flat stick from {d}. Turnover.',
    '{b} lets it run under the stick.', '{d} jabs it away and we are off.', 'Overhit by {a}. Over the sideline.',
  ],
  lostDeep: [
    '{d} blocks on the edge of the circle!', '{k} kicks it clear.', '{d} gets a stick down just in time.',
    'Smothered by {d}. We start deep.', '{a} over-runs it across the baseline.',
  ],
  saved: ['{k} pads it away!', 'Big save by {k}!', '{k} gets a glove to it.', 'Straight at {k}. Held.'],
  missed: ['{a} drags it wide.', '{a} smacks the outside of the post.', '{a} lifts it over the bar.', 'Fresh air from {a}. What a let-off.'],
  goal: ['{a} buries it. Goal for {t}.', '{a} reverse-sticks it home.', 'Tapped in by {a} at the far post.', '{a} finds the backboard. That sound.'],
  corner: ['Foot in the circle. Corner to {t}.', '{d} mistimes it. Short corner, {t}.', 'The umpire points to the spot at the top. Corner.'],
  cornerGoal: ['{a} drag flicks it into the roof.', 'Low and hard from {a}. In off the backboard.'],
  cornerOut: ['{d} charges it down off the line!', 'The trap breaks down. Cleared.', '{k} kicks the corner away.', '{a} flicks it wide.'],
  stroke: ['{d} brings {a} down with the goal open. Penalty stroke.'],
  card: ['{d} sees {c} for a breakdown tackle. Ten on the pitch.'],
  oppCard: ['{a} is shown {c}. They are a player short.'],
} as const;

export type LineKey = keyof typeof LINES;

/** Picks a line, avoiding the last few used. */
export class Commentator {
  private recent: string[] = [];
  constructor(private rng: Rng) {}
  say(key: LineKey, names: Record<string, string>): string {
    const pool = LINES[key].filter((l) => !this.recent.includes(l));
    const line = this.rng.pick<string>(pool.length ? pool : LINES[key]);
    this.recent.push(line);
    if (this.recent.length > 14) this.recent.shift();
    return line.replace(/\{(\w)\}/g, (_, k: string) => names[k] ?? '');
  }
}
