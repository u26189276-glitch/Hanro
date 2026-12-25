import { Bot } from '../../match/bot';
import { LiveSim } from '../../match/live';
import { LENGTH } from '../../match/pitch';
import { sheetFor } from '../../career/matchday';
import { newGame } from '../../career/world';
import type { Stage } from '../../render/stage';
import { AnimBook, animFor, drawActor } from '../match/anim';
import { awayKit, keeperKit } from '../match/kits';
import { settings } from '../settings';

/** Two computer teams play behind the title screen. */
export class Attract {
  private raf = 0;
  private sim: LiveSim | null = null;
  private bot!: Bot;
  private book = new AnimBook();
  private n = 1;
  private hold = 0;
  private stopped = false;

  constructor(private stage: Stage) {
    void this.start();
  }
  private async start(): Promise<void> {
    await this.stage.ready;
    if (this.stopped) return;
    const s = newGame({ manager: '', look: 1, club: 2, seed: 4 });
    const a = sheetFor(s, 1);
    const b = sheetFor(s, 5);
    const kb = awayKit(a.kit, b.kit);
    const ka = keeperKit(a.kit, kb);
    const { pitch } = this.stage;
    pitch.setVenue({ stand: 4, time: 'dusk', colours: [a.kit.shirt, a.kit.trim], crowd: 0.85, seed: 9 });
    pitch.setTeams([{ players: [...a.players, ...a.bench], kit: a.kit, keeperKit: ka, side: 0 }, { players: [...b.players, ...b.bench], kit: kb, keeperKit: keeperKit(a.kit, kb, ka.shirt), side: 1 }]);
    pitch.reducedMotion = settings.reducedMotion;
    pitch.markers = false;
    this.stage.show('pitch');
    let last = performance.now();
    const next = (): void => {
      this.sim = new LiveSim({ attack: a, defence: b, startX: 56, restart: 'open', level: 0.3, seed: 40 + this.n++, clock: 900, clockRate: 20 });
      this.bot = new Bot(0.8, this.n);
      this.hold = 1.6;
      pitch.snapCamera();
    };
    next();
    const loop = (t: number): void => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const sim = this.sim!;
      const slow = settings.reducedMotion ? 0.35 : 0.8;
      if (!sim.result) {
        for (let i = 0; i < 2 && !sim.result; i++) sim.step((dt * slow) / 2);
        this.bot.update(sim, dt * slow);
      } else if ((this.hold -= dt) <= 0) return next();
      sim.events.length = 0;
      const x = sim.ball.x;
      pitch.draw({ actors: sim.actors.map((q) => { const n = animFor(q, sim, 'hit'); return drawActor(q, n, this.book.play(q.key, n, dt * slow)); }), ball: { ...sim.ball },
        focus: -1, aim: null, warn: null, ring: null, arrow: null, camX: Math.min(LENGTH - 12, x - 4), camY: sim.ball.y, slow: 0 }, dt);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    this.stage.show('none');
  }
}
