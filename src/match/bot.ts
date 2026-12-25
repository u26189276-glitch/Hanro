import { dist, segDist } from '../core/math';
import { Rng } from '../core/rng';
import { LiveSim } from './live';
import { CY, GOAL_HALF, LENGTH, goalDist, inCircle } from './pitch';
import type { Aim } from './types';

/**
 * A stand-in for a human, used to balance the match without a screen.
 * Skill 0 is someone's first match; 1 is a very good player.
 */
export class Bot {
  private wait = 0;
  private sawWindup = -1;
  private rng: Rng;
  constructor(private skill: number, seed: number) {
    this.rng = new Rng(seed);
  }

  update(sim: LiveSim, dt: number): void {
    this.wait -= dt;
    const c = sim.carrier();
    if (!c) {
      const r = sim.tapWindow();
      if (r && this.rng.chance(this.skill * 0.12)) sim.tap();
      return;
    }
    if (sim.phase === 'ready') {
      const pass = this.bestPass(sim, 0.35);
      if (pass && this.rng.chance(0.4)) sim.strike(pass);
      else sim.move('sprint');
      this.wait = 0.4;
      return;
    }
    const threat = sim.threat();
    if (threat) {
      if (this.sawWindup !== threat.key && threat.t < 0.16) {
        this.sawWindup = threat.key;
        if (this.rng.chance(0.25 + this.skill * 0.6)) {
          const up = sim.nearest(1, c.x + 2, c.y - 4, threat.key);
          const down = sim.nearest(1, c.x + 2, c.y + 4, threat.key);
          const du = up ? dist(up.x, up.y, c.x + 2, c.y - 4) : 9;
          const dd = down ? dist(down.x, down.y, c.x + 2, c.y + 4) : 9;
          sim.move(c.y < 5 ? 'down' : c.y > 50 ? 'up' : du > dd ? 'up' : 'down');
          return;
        }
      }
    } else this.sawWindup = -1;
    if (this.wait > 0) return;
    this.wait = 0.45 - this.skill * 0.15;
    if (inCircle(c.x, c.y)) {
      const d = goalDist(c.x, c.y);
      if (d < 11 || this.rng.chance(0.25)) {
        const k = sim.keeper();
        const side = k.y > CY ? -1 : 1;
        const ty = CY + side * GOAL_HALF * (0.55 + this.rng.normal(0, 0.3) * (1.3 - this.skill));
        const lift = this.rng.chance(0.3);
        sim.strike({
          angle: Math.atan2(ty - c.y, LENGTH - c.x),
          power: lift ? 0.6 + this.rng.normal(0, 0.12) : 0.7 + this.rng.next() * 0.3,
          lift,
        });
        return;
      }
    }
    const pressed = sim.nearest(1, c.x + 1, c.y);
    const near = pressed ? dist(pressed.x, pressed.y, c.x, c.y) : 99;
    const pass = this.bestPass(sim, near < 4 ? 0.6 : 0.35);
    if (pass && (near < 6 || this.rng.chance(0.4))) sim.strike(pass);
    else if (near > 7 && this.rng.chance(0.3)) sim.move('sprint');
  }

  private bestPass(sim: LiveSim, maxRisk: number): Aim | null {
    const c = sim.carrier()!;
    let best: Aim | null = null;
    let bs = -1e9;
    for (const m of sim.actors) {
      if (m.side !== 0 || m === c || m.role === 'GK') continue;
      const d = dist(m.x, m.y, c.x, c.y);
      if (d < 4 || d > 42) continue;
      let lane = 4;
      for (const o of sim.actors) if (o.side === 1 && o.role !== 'GK') lane = Math.min(lane, segDist(o.x, o.y, c.x, c.y, m.x, m.y).d);
      const lift = lane < 1.2 && d > 14 && this.rng.chance(0.3 * this.skill);
      const power = lift ? (d - 12) / 30 : Math.min(0.95, 0.2 + d / 34);
      const v = lift ? 14 : 8 + power * 20;
      const t = d / v;
      const noise = this.rng.normal(0, 0.07 * (1.2 - this.skill));
      const aim = { angle: Math.atan2(m.y + m.vy * t - c.y, m.x + m.vx * t - c.x) + noise, power, lift };
      const pv = sim.preview(aim, c);
      if (pv.shot || pv.risk > maxRisk) continue;
      const gain = m.x - c.x + (inCircle(m.x, m.y) ? 8 : 0);
      const score = gain - pv.risk * 26;
      if (score > bs && score > -8) {
        bs = score;
        best = aim;
      }
    }
    return best;
  }
}

/** Plays one attack to its end without a screen. */
export function playDrive(sim: LiveSim, bot: Bot): void {
  const dt = 1 / 60;
  for (let i = 0; i < 60 * 90 && sim.phase !== 'over'; i++) {
    bot.update(sim, dt);
    sim.step(dt);
  }
  if (sim.phase !== 'over') throw new Error('drive never ended');
}
