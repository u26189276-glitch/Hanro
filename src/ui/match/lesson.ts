import type { LiveSim, MoveDir } from '../../match/live';
import { goalDist, inCircle } from '../../match/pitch';
import type { Ctx } from './ctx';
import type { Prompt } from './hud';

/**
 * The first match teaches by stopping time at the right moment and asking for one action.
 * Steps: run, pass, dodge, shoot. It carries on in the next attack if the ball is lost.
 */
export class Lesson {
  private waiting = false;
  private since = 0;
  active = true;

  constructor(private c: Ctx, private sim: LiveSim) {
    sim.truce = c.lesson.step < 2;
    this.active = !c.lesson.done;
  }
  private get step(): number {
    return this.c.lesson.step;
  }

  allowMove(dir: MoveDir): boolean {
    if (!this.active) return true;
    if (this.step === 0) {
      if (dir !== 'sprint') return false;
      this.next();
      return true;
    }
    if (this.waiting && this.step === 2) {
      if (dir === 'sprint') return false;
      this.next();
      return true;
    }
    return !this.waiting;
  }
  /** The first pass has to be one that will probably arrive. */
  allowStrike(receiver: number | null, risk: number): boolean {
    if (!this.active) return true;
    if (this.step === 0) return false;
    if (this.step === 1 && this.waiting) {
      if (receiver === null || risk > 0.6) {
        this.c.hud.banner('TRY ANOTHER LINE', 'plain', receiver === null ? 'Aim until a team-mate is marked' : 'Crosses mean it will be cut out', 1500);
        return false;
      }
      this.next();
      return true;
    }
    if (this.step === 3 && this.waiting) {
      this.next();
      return true;
    }
    return !this.waiting;
  }
  private next(): void {
    this.c.lesson.step++;
    this.waiting = false;
    this.since = 0;
    if (this.step >= 2) this.sim.truce = false;
    if (this.step >= 4) {
      this.active = false;
      this.c.lesson.done = true;
    }
  }

  /** Returns a multiplier for game speed: 0 holds everything while a prompt is up. */
  update(dt: number, aiming: boolean): number {
    if (!this.active) return 1;
    const { sim } = this;
    this.since += dt;
    const carrier = sim.carrier();
    if (sim.phase === 'over') return 1;
    if (this.step === 0) this.waiting = true;
    else if (this.step === 1 && carrier && this.since > 0.9) this.waiting = true;
    else if (this.step === 2) {
      const t = sim.threat();
      if (t && carrier && t.state === 'windup' && t.t < sim.tune.windup * 0.8) this.waiting = true;
    } else if (this.step === 3 && carrier && inCircle(carrier.x, carrier.y) && goalDist(carrier.x, carrier.y) < 12.5) this.waiting = true;
    if (!this.waiting) return 1;
    return aiming && this.step !== 2 ? 0.02 : 0;
  }

  prompt(): Prompt | null {
    const d = this.c.input.device;
    const touch = d !== 'keys';
    if (!this.waiting && this.sim.phase === 'ready') {
      return { text: touch ? 'Free hit. Swipe right to run, or pull back to pass' : 'Free hit. Press ▶ to run, or hold Space to pass', sub: 'Take your time' };
    }
    if (!this.waiting) {
      if (this.step === 2) return { text: 'Keep going', sub: 'A defender will come to you' };
      if (this.step === 3) return { text: 'Get into the shooting circle', sub: 'The solid white arc. Pass or run' };
      return null;
    }
    switch (this.step) {
      case 0: return { text: touch ? 'Swipe right to set off' : 'Press ▶ to set off', sub: 'You always attack to the right' };
      case 1: return touch
        ? { text: 'Pull back, line up a team-mate, let go', sub: 'A longer pull is a harder ball. Time slows while you aim' }
        : { text: 'Hold Space, aim with the arrows, let go', sub: '▲▼ turn, ◀▶ change power. Time slows while you aim' };
      case 2: return touch
        ? { text: 'Swipe up or down, now', sub: 'The ! means a tackle is coming' }
        : { text: 'Press ▲ or ▼, now', sub: 'The ! means a tackle is coming' };
      default: return { text: touch ? 'Pull back and shoot for a corner' : 'Hold Space, aim for a corner, let go', sub: 'Goals only count from inside this circle' };
    }
  }

  end(scored: boolean): void {
    if (this.c.lesson.step >= 3) {
      this.c.lesson.done = true;
      this.active = false;
    }
    if (!scored && !this.c.lesson.done) this.c.hud.banner('NO HARM DONE', 'plain', 'You will get the ball back', 1400);
  }
}
