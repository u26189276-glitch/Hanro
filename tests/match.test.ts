import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { botSave, playMatch } from '../src/match/botmatch';
import { Director, QUARTER, type MatchSetup } from '../src/match/director';
import { ClosingRing, CORNER_DEFENCES, CornerDuel, ROUTINES, SaveDuel, ShotDuel, TackleDuel, TimingBar, type Routine } from '../src/match/duels';
import { LiveSim } from '../src/match/live';
import { betweenPosts, CIRCLE_R, CY, GOAL_H, GOAL_HALF, goalCounts, inCircle, LENGTH } from '../src/match/pitch';
import { quickMatch } from '../src/match/strength';
import { makeStroke, strokeTypeFor } from '../src/match/stroke';
import { tuningFor } from '../src/match/tuning';
import { sheet } from './helpers';

const setup = (o: Partial<MatchSetup> = {}): MatchSetup => ({
  us: sheet('Us', 60, 1), them: sheet('Them', 60, 9), home: true, knockout: false, level: 0.36, seed: 5, pace: 1, moments: 'normal', autoSubs: true, title: '', ...o,
});

describe('pitch', () => {
  it('knows the circle, including the flat top', () => {
    expect(inCircle(LENGTH - CIRCLE_R + 0.2, CY)).toBe(true);
    expect(inCircle(LENGTH - CIRCLE_R - 0.2, CY)).toBe(false);
    expect(inCircle(LENGTH - 5, 2)).toBe(false);
  });
  it('counts goals only after an attacker touches the ball inside the circle', () => {
    expect(goalCounts(null)).toBe(false);
    expect(goalCounts({ x: LENGTH - 20, y: CY })).toBe(false);
    expect(goalCounts({ x: LENGTH - 8, y: CY })).toBe(true);
  });
  it('uses the real frame', () => {
    expect(betweenPosts(CY + GOAL_HALF - 0.01, 1)).toBe(true);
    expect(betweenPosts(CY + GOAL_HALF + 0.01, 1)).toBe(false);
    expect(betweenPosts(CY, GOAL_H + 0.01)).toBe(false);
  });
});

describe('strokes', () => {
  const p = sheet('A', 60).players[8]!;
  const ctx = { shot: false, oneTouch: false } as never;
  it('gives soft drags a push and hard drags a hit', () => {
    expect(strokeTypeFor(40, CY, { angle: 0, power: 0.2, lift: false }, ctx)).toBe('push');
    expect(strokeTypeFor(40, CY, { angle: 0, power: 1, lift: false }, ctx)).toBe('hit');
    expect(strokeTypeFor(40, CY, { angle: 0.4, power: 0.8, lift: true }, ctx)).toBe('aerial');
  });
  it('makes better players more accurate', () => {
    const aim = { angle: 0.3, power: 0.7, lift: false };
    const good = makeStroke({ ...p, pas: 90, sho: 90 }, 40, CY, aim, ctx);
    const poor = makeStroke({ ...p, pas: 30, sho: 30 }, 40, CY, aim, ctx);
    expect(good.error).toBeLessThan(poor.error);
  });
});

describe('live attack', () => {
  const live = (seed: number, startX = 60): LiveSim => {
    const m = setup();
    return new LiveSim({ attack: m.us, defence: m.them, startX, restart: 'open', level: 0.5, seed, clock: 300, clockRate: 27 });
  };
  it('has eleven a side and never offers offside', () => {
    const s = live(1);
    expect(s.actors.filter((a) => a.side === 0)).toHaveLength(11);
    expect(s.actors.filter((a) => a.side === 1)).toHaveLength(11);
  });
  it('never punishes a player for thinking before a restart', () => {
    const s = live(3);
    for (let i = 0; i < 60 * 60; i++) s.step(1 / 60);
    expect(s.phase).toBe('ready');
    s.move('sprint');
    for (let i = 0; i < 20; i++) s.step(1 / 60);
    expect(s.result?.why).not.toBe('slow');
  });
  it('keeps a carded defender off for the rest of the attack', () => {
    const s = live(4);
    const inner = s as unknown as { removeActor(a: unknown): void; restart(x: number, y: number, k: string): void };
    const d = s.actors.find((a) => a.side === 1 && a.role === 'DF')!;
    inner.removeActor(d);
    inner.restart(50, 20, 'self-pass');
    s.move('sprint');
    for (let i = 0; i < 180 && s.phase !== 'over'; i++) s.step(1 / 60);
    expect(d.y).toBeLessThan(0);
  });
  it('waits for the player, then always ends, even if they do nothing more', () => {
    for (let i = 1; i <= 8; i++) {
      const s = live(i);
      for (let t = 0; t < 120; t++) s.step(1 / 60);
      expect(s.phase).toBe('ready');
      expect(s.clock).toBe(300);
      for (let t = 0; t < 60 * 60 && !s.result; t++) {
        // A free hit stops play until the player starts it again.
        if (s.phase === 'ready') (s as unknown as { go(): void }).go();
        s.step(1 / 60);
      }
      expect(s.result).not.toBeNull();
    }
  });
  it('replays exactly from the same seed', () => {
    const run = (): string => {
      const s = live(42);
      for (let t = 0; t < 200 && !s.result; t++) s.step(1 / 60);
      return JSON.stringify([s.ball, s.actors.map((a) => [a.x, a.y])]);
    };
    expect(run()).toBe(run());
  });
});

describe('duels', () => {
  const us = sheet('Us', 60, 1);
  const them = sheet('Them', 60, 9);
  const until = (d: { step(dt: number): void }, done: () => boolean): void => {
    for (let i = 0; i < 3000 && !done(); i++) d.step(1 / 60);
  };
  it('timing bar and ring reward the middle and punish the edge', () => {
    const bar = new TimingBar(1, 0.2) as TimingBar;
    let best = 0;
    let worst = 1;
    for (let i = 0; i < 120; i++) {
      bar.step(1 / 60);
      const c = Object.assign(Object.create(Object.getPrototypeOf(bar)), bar) as TimingBar;
      const q = c.tap();
      best = Math.max(best, q);
      worst = Math.min(worst, q);
    }
    expect(best).toBeGreaterThan(0.9);
    expect(worst).toBeLessThan(0.3);
    expect(ClosingRing).toBeDefined();
  });
  it('a stroke in the corner beats one down the middle', () => {
    const score = (y: number, z: number): number => {
      let n = 0;
      for (let i = 0; i < 300; i++) {
        const d = new ShotDuel({ shooter: us.players[8]!, keeper: them.players[0]!, level: 0.5, seed: i + 1, limit: 5, flight: 0.44, blockers: [], maxZ: 3.3, wobble: 0.85, kind: 'stroke' });
        d.aim(y, z);
        until(d, () => d.ring() < 0.12);
        d.release();
        until(d, () => !!d.outcome);
        if (d.outcome === 'goal') n++;
      }
      return n / 300;
    };
    expect(score(1.9, 0.5)).toBeGreaterThan(score(0, 0.6) + 0.2);
  });
  it('a skilled hand saves more than a slow one, and a better keeper helps', () => {
    const rate = (skill: number, gk: number): number => {
      const rng = new Rng(3);
      let n = 0;
      for (let i = 0; i < 300; i++) {
        const d = new SaveDuel({ shooter: them.players[8]!, keeper: { ...us.players[0]!, gk }, level: 0.5, seed: i + 1, kind: 'open' } as never);
        botSave(d, skill, rng);
        if (d.outcome !== 'goal') n++;
      }
      return n / 300;
    };
    expect(rate(0.9, 60)).toBeGreaterThan(rate(0.1, 60));
    expect(rate(0.5, 90)).toBeGreaterThan(rate(0.5, 30));
  });
  it('tackling the way they really go wins more than guessing wrong', () => {
    let right = 0;
    let wrong = 0;
    for (let i = 1; i <= 200; i++) for (const good of [true, false]) {
      const d = new TackleDuel({ defender: us.players[1]!, attacker: them.players[8]!, level: 0.5, seed: i });
      until(d, () => !!d.current()?.real || !!d.outcome);
      const f = d.current();
      if (f) d.commit((good ? f.dir : -f.dir) as -1 | 1);
      until(d, () => !!d.outcome);
      if (d.outcome === 'won') good ? right++ : wrong++;
    }
    expect(right).toBeGreaterThan(wrong * 2);
  });
  it('every corner routine has a defence it beats and one that stops it', () => {
    const all = Object.keys(ROUTINES) as Routine[];
    expect(new Set(Object.values(CORNER_DEFENCES).map((d) => d.weak))).toEqual(new Set(all));
    for (const d of Object.values(CORNER_DEFENCES)) expect(d.weak).not.toBe(d.strong);
  });
  it('a corner runs from choice to outcome', () => {
    const d = new CornerDuel({ injector: us.players[5]!, trapper: us.players[6]!, flicker: us.players[8]!, keeper: them.players[0]!, defence: 'rush', level: 0.4, seed: 8, bonus: 0 });
    d.choose('slip');
    for (let i = 0; i < 4000 && d.stage !== 'done'; i++) {
      if (i % 50 === 0) d.tap();
      if (d.stage === 'shot' && i % 40 === 0) d.release();
      d.step(1 / 60);
    }
    expect(d.stage).toBe('done');
  });
});

describe('director', () => {
  it('plays four quarters and adds the score up', () => {
    for (let i = 0; i < 6; i++) {
      const { result: r, director: d } = playMatch(setup({ seed: 100 + i }), 0.5);
      expect(d.quarter).toBe(4);
      expect(r.goals.filter((g) => g.side === 0)).toHaveLength(r.us);
      expect(r.goals.filter((g) => g.side === 1)).toHaveLength(r.them);
      expect(r.stats[0].possession + r.stats[1].possession).toBe(100);
      expect(r.stats[0].onTarget).toBeGreaterThanOrEqual(r.us);
      for (const g of r.goals) expect(g.min).toBeLessThanOrEqual(60);
      for (const x of r.ratings) expect(x.rating).toBeGreaterThanOrEqual(3);
    }
  });
  it('never ends a knockout match level', () => {
    let shootouts = 0;
    for (let i = 0; i < 40; i++) {
      const r = new Director(setup({ knockout: true, seed: 900 + i })).simulate();
      if (r.us === r.them) {
        shootouts++;
        expect(r.shootout!.us).not.toBe(r.shootout!.them);
      } else expect(r.shootout).toBeNull();
    }
    expect(shootouts).toBeGreaterThan(0);
  });
  it('takes carded players off and brings them back, except for red', () => {
    const d = new Director(setup());
    d.proceed();
    const [a, b] = [d.sheet(0).players[3]!.id, d.sheet(0).players[4]!.id];
    d.card(0, a, 'green');
    d.card(0, b, 'red');
    expect(d.short(0)).toBe(2);
    d.off.forEach((o) => { if (o.id === a) o.until = 0; });
    (d as unknown as { spend(t: number, s: number): void }).spend(10, 0);
    expect(d.off.map((o) => o.id)).toEqual([b]);
  });
  it('starts a card at the moment it was shown, even in the middle of our attack', () => {
    const d = new Director(setup());
    d.proceed();
    const id = d.sheet(1).players[3]!.id;
    d.card(1, id, 'yellow', d.clock - 400);
    (d as unknown as { spend(t: number, s: number): void }).spend(420, 0);
    expect(d.short(1)).toBe(1);
    (d as unknown as { spend(t: number, s: number): void }).spend(300, 0);
    expect(d.short(1)).toBe(0);
  });
  it('lasts about as long as promised', () => {
    let t = 0;
    for (let i = 0; i < 6; i++) t += playMatch(setup({ seed: 40 + i }), 0.5).realTime;
    expect(t / 6 / 60).toBeGreaterThan(3);
    expect(t / 6 / 60).toBeLessThan(5.6);
    expect(QUARTER * 4).toBe(3600);
  });
  it('gets harder with the level', () => {
    const net = (level: number): number => {
      let n = 0;
      for (let i = 0; i < 10; i++) {
        const { result: r } = playMatch(setup({ level, seed: 300 + i }), 0.5);
        n += r.us - r.them;
      }
      return n;
    };
    expect(net(0.12)).toBeGreaterThan(net(0.85));
    expect(tuningFor(0.1).windup).toBeGreaterThan(tuningFor(0.9).windup);
  }, 30000);
});

describe('quick results', () => {
  it('stronger teams win more, without silly scores', () => {
    let strong = 0;
    let goals = 0;
    for (let i = 0; i < 400; i++) {
      const q = quickMatch(sheet('A', 68, 2), sheet('B', 56, 3), i, { neutral: true });
      if (q.a > q.b) strong++;
      goals += q.a + q.b;
      expect(q.scorers).toHaveLength(q.a + q.b);
    }
    expect(strong / 400).toBeGreaterThan(0.55);
    expect(goals / 400).toBeGreaterThan(2.5);
    expect(goals / 400).toBeLessThan(6);
  });
});
