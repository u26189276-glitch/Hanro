import { Bot, playDrive } from './bot';
import { Director, type MatchResult, type MatchSetup } from './director';
import { CornerDuel, CORNER_DEFENCES, SaveDuel, ShotDuel, TackleDuel, type Routine } from './duels';
import { LiveSim } from './live';
import { GOAL_HALF } from './pitch';
import { Rng } from '../core/rng';

const DT = 1 / 60;

export function botShot(d: ShotDuel, skill: number, rng: Rng): void {
  const side = rng.chance(0.5) ? 1 : -1;
  const z = d.s.maxZ < 1 ? 0.3 : rng.range(0.3, 2.2);
  const wait = rng.range(0.4, 0.9) * Math.min(1, d.s.limit / 2);
  const good = 0.65 - skill * 0.45;
  // A good player shows one side, then switches.
  const fake = rng.chance(skill * 0.7);
  while (!d.done) {
    d.aim((fake && d.time < wait * 0.8 ? -side : side) * GOAL_HALF * rng.range(0.72, 0.86), z);
    d.step(DT);
    if (!d.done && d.time > wait && (d.ring() < good || d.time > d.s.limit - 0.12)) d.release();
  }
}
export function botSave(d: SaveDuel, skill: number, rng: Rng): void {
  const react = 0.42 - skill * 0.22;
  const ey = rng.normal(0, 0.5 * (1.1 - skill));
  while (!d.done) {
    if (d.time > d.strikeAt + react) {
      const m = d.marker();
      d.steer(m.y + ey, m.z);
    }
    d.step(DT);
  }
}
export function botTackle(d: TackleDuel, skill: number, rng: Rng): void {
  const react = rng.normal(0.4 - skill * 0.14, 0.06);
  const fooled = rng.chance(0.4 - skill * 0.3);
  while (!d.done) {
    const c = d.current();
    if (c && d.time > c.at + react * 0.7 && (c.real || fooled)) d.commit(rng.chance(0.93) ? c.dir : (-c.dir as 1 | -1));
    d.step(DT);
  }
}
export function botCorner(d: CornerDuel, skill: number, rng: Rng): void {
  const read = rng.chance(0.25 + skill * 0.5);
  d.choose(read ? CORNER_DEFENCES[d.s.defence].weak : rng.pick<Routine>(['flick', 'hit', 'slip', 'tip']));
  const err = () => rng.normal(0, 0.09 * (1.15 - skill));
  let injectAt = d.inject.period * 1.5 + err();
  let trapAt = d.trap.length + err();
  let tipAt = 0;
  for (let i = 0; i < 1200 && d.stage !== 'done'; i++) {
    if (d.stage === 'inject' && d.inject.time >= injectAt) d.tap();
    else if (d.stage === 'trap' && d.trap.time >= trapAt) d.tap();
    else if (d.stage === 'tip' && d.tip) {
      tipAt ||= d.tip.length + err();
      if (d.tip.time >= tipAt) d.tap();
    } else if (d.stage === 'shot' && d.shot) {
      botShot(d.shot, skill, rng);
    }
    d.step(DT);
  }
}

/** Plays a whole match without a screen. `realTime` estimates how long a person would have taken. */
export function playMatch(setup: MatchSetup, skill: number): { result: MatchResult; director: Director; realTime: number } {
  const dir = new Director(setup);
  const rng = new Rng(setup.seed ^ 0x5bd1e995);
  let real = 0;
  for (let guard = 0; guard < 400; guard++) {
    const p = dir.phase;
    switch (p.kind) {
      case 'intro':
      case 'break':
        real += 3;
        dir.proceed();
        break;
      case 'drive': {
        const sim = new LiveSim(p.live);
        playDrive(sim, new Bot(skill, rng.int(1, 1e9)));
        for (const e of sim.takeEvents()) if (e.t === 'card') dir.card(1, sim.actors[e.by]!.p.id, e.card, sim.clock);
        // A person spends about a second lining up each pass, and two seconds reading the start.
        real += sim.time + sim.stats.passes * 1.1 + 3;
        dir.driveDone(sim);
        break;
      }
      case 'opp':
        real += p.lines.length * 1.1;
        dir.oppDone();
        break;
      case 'tackle': {
        const d = new TackleDuel(p.setup);
        botTackle(d, skill, rng);
        real += 4;
        dir.tackleDone(d.outcome!);
        break;
      }
      case 'save': {
        const d = new SaveDuel(p.setup);
        botSave(d, skill, rng);
        real += 4;
        dir.saveDone(d.outcome!);
        break;
      }
      case 'corner': {
        const d = new CornerDuel(p.setup);
        botCorner(d, skill, rng);
        real += 9;
        dir.cornerDone(d.outcome === 'goal', d.outcome !== 'fumble');
        break;
      }
      case 'stroke': {
        const d = new ShotDuel(p.setup);
        botShot(d, skill, rng);
        real += 5;
        dir.strokeDone(d.outcome === 'goal');
        break;
      }
      case 'shootout':
        if (!p.live) dir.proceed();
        else {
          const sim = new LiveSim(p.live);
          playDrive(sim, new Bot(skill, rng.int(1, 1e9)));
          let ok = sim.result!.kind === 'goal';
          if (sim.result!.kind === 'stroke') {
            const d = new ShotDuel(dir.shootoutStroke());
            botShot(d, skill, rng);
            ok = d.outcome === 'goal';
          }
          real += 10;
          dir.shootoutDone(ok);
        }
        break;
      case 'end':
        return { result: dir.result(), director: dir, realTime: real };
    }
  }
  throw new Error('match never ended');
}
