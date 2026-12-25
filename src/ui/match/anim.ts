import type { Actor, LiveSim } from '../../match/live';
import type { Side } from '../../match/types';
import { sheetKey, type DrawActor } from '../../render/pitchScene';
import type { AnimName } from '../../render/sprites';

/** Remembers which animation each actor is in and for how long. */
export class AnimBook {
  private m = new Map<number, { name: AnimName; t: number }>();
  play(key: number, name: AnimName, dt: number, rate = 1): number {
    const e = this.m.get(key);
    if (!e || e.name !== name) {
      this.m.set(key, { name, t: 0 });
      return 0;
    }
    e.t += dt * rate;
    return e.t;
  }
  reset(): void {
    this.m.clear();
  }
}

export function animFor(a: Actor, sim: LiveSim, stroke: AnimName): AnimName {
  const v = Math.hypot(a.vx, a.vy);
  switch (a.state) {
    case 'windup': return 'windup';
    case 'lunge': return 'lunge';
    case 'dive': return 'gkDive';
    case 'dodge': return 'dodge';
    case 'back': return 'back';
    case 'strike': return stroke;
    case 'trap': return 'trap';
    case 'cheer': return 'cheer';
    case 'slump': return 'slump';
    case 'stun': return a.role === 'GK' ? 'gkDive' : a.side === 0 ? 'trap' : 'stun';
    default:
      if (a.role === 'GK') return v > 1 ? 'gkRun' : 'gkIdle';
      if (v < 0.8) return 'idle';
      return sim.ball.owner === a.key ? 'dribble' : 'run';
  }
}

export function drawActor(a: Actor, anim: AnimName, time: number): DrawActor {
  return {
    key: a.key, sheet: sheetKey(a.p.id, a.side as Side), x: a.x, y: a.y, face: a.face, anim, time, side: a.side, star: a.p.star,
    hidden: a.y < -4,
  };
}
