import { beforeEach, describe, expect, it } from 'vitest';
import { checkState } from '../tools/check';
import { manageWeek, moveOn, playSeason } from '../tools/coach';
import { sum } from '../src/core/math';
import { Rng } from '../src/core/rng';
import { attendance, pay, TICKETS, upgrade, upgradeCost, wageBill, wageCapFor } from '../src/career/economy';
import { answerEvent, applyFx, choiceText, eventOf, EVENTS, rollEvent } from '../src/career/events';
import { fixLineup, giveRole, pickLineup, SQUAD_MAX, STAR_MAX } from '../src/career/lineup';
import { acceptChance, bid, canAfford, completeSigning, demand, hire, makeCoach, negotiate, releasePlayer, scout, sell, severance } from '../src/career/market';
import { currentSlot, fixturesIn, matchSetup, myFixture, sheetFor, toMatch } from '../src/career/matchday';
import { developWeek, fairWage, makePlayer, overallOf, ovr, playersOf, retireChance, seenOvr, seenPot, valueOf } from '../src/career/players';
import { nextSeason } from '../src/career/review';
import { CALENDAR, doubleRoundRobin, table, tieWinner } from '../src/career/season';
import type { GameState } from '../src/career/types';
import { academyIntake, advance, promote, simulateMine } from '../src/career/week';
import { newGame } from '../src/career/world';

const start = (seed = 7, club = 18): GameState => newGame({ manager: 'Test', look: 3, club, seed });
const week = (s: GameState): ReturnType<typeof advance> => {
  s.event = null;
  return advance(s, myFixture(s) ? simulateMine(s) : null);
};
let s: GameState;
beforeEach(() => { s = start(); });

describe('league', () => {
  it('pairs everyone twice, once at home', () => {
    const rounds = doubleRoundRobin([0, 1, 2, 3, 4, 5, 6, 7], new Rng(1));
    expect(rounds).toHaveLength(14);
    const seen = new Set(rounds.flat().map((f) => `${f.home}-${f.away}`));
    expect(seen.size).toBe(56);
    for (const r of rounds) expect(new Set(r.flatMap((f) => [f.home, f.away])).size).toBe(8);
  });
  it('sorts by points, then goal difference, then goals', () => {
    const t = table([1, 2, 3, 4], [[{ home: 1, away: 2, hs: 3, as: 0 }, { home: 3, away: 4, hs: 1, as: 1 }], [{ home: 1, away: 3, hs: 0, as: 1 }, { home: 2, away: 4, hs: 2, as: 2 }]]);
    expect(t.map((r) => r.club)).toEqual([3, 1, 4, 2]);
    expect(t[0]).toMatchObject({ p: 2, w: 1, d: 1, l: 0, gf: 2, ga: 1, pts: 4 });
    expect(sum(t.map((r) => r.gf))).toBe(sum(t.map((r) => r.ga)));
  });
  it('settles level cup ties by the shootout winner', () => {
    expect(tieWinner({ home: 1, away: 2, hs: 2, as: 2, so: 2 })).toBe(2);
    expect(tieWinner({ home: 1, away: 2, hs: 3, as: 2 })).toBe(1);
    expect(() => tieWinner({ home: 1, away: 2, hs: 1, as: 1 })).toThrow();
  });
  it('plays every fixture of the season and one cup final', () => {
    playSeason(s, new Rng(1), 'steady');
    expect(s.league.flat(2).every((f) => f.hs !== undefined)).toBe(true);
    expect(s.cup.rounds.map((r) => r.ties.length)).toEqual([8, 8, 4, 2, 1]);
    expect(s.cup.alive).toHaveLength(1);
    expect(CALENDAR).toHaveLength(19);
  });
  it('moves two up and two down, and keeps eight in each division', () => {
    playSeason(s, new Rng(1), 'steady');
    const was = s.clubs.map((c) => c.div);
    const up = s.review!.promoted;
    const down = s.review!.relegated;
    moveOn(s, new Rng(2));
    for (const c of s.clubs) {
      const d = c.div - was[c.id]!;
      expect(d).toBe(up.includes(c.name) ? -1 : down.includes(c.name) ? 1 : 0);
    }
    checkState(s);
  });
});

describe('money', () => {
  it('the ledger always explains the balance', () => {
    const opening = s.office.balance;
    const r = new Rng(4);
    for (let i = 0; i < 12; i++) {
      manageWeek(s, r, 'spender');
      advance(s, myFixture(s) ? simulateMine(s) : null);
    }
    expect(s.office.balance).toBe(opening + sum(Object.values(s.office.ledger)));
  });
  it('the week report lists what was paid', () => {
    const before = s.office.balance;
    const rep = week(s);
    expect(before + sum(rep.lines.map((l) => l.amount))).toBe(s.office.balance);
  });
  it('dear tickets fill fewer seats', () => {
    const at = (t: keyof typeof TICKETS): number => { s.office.ticket = t; return attendance(s, 40, false); };
    expect(at('low')).toBeGreaterThan(at('fair'));
    expect(at('fair')).toBeGreaterThan(at('high'));
  });
  it('buildings cost more each level and need the cash', () => {
    s.office.balance = upgradeCost('academy', s.office.facilities.academy);
    const l = s.office.facilities.academy;
    expect(upgrade(s, 'academy')).toBeNull();
    expect(s.office.facilities.academy).toBe(l + 1);
    expect(s.office.balance).toBe(0);
    expect(upgrade(s, 'academy')).toMatch(/need/);
    expect(upgradeCost('stadium', 3)).toBeGreaterThan(upgradeCost('stadium', 2));
  });
  it('the board bails the club out of a long debt, at a price', () => {
    s.office.balance = -60000;
    s.office.confidence = 80;
    for (let i = 0; i < 6; i++) week(s);
    expect(s.office.balance).toBeGreaterThan(-20000);
    expect(s.office.confidence).toBeLessThan(75);
  });
  it('richer divisions allow higher wages', () => {
    expect(wageCapFor(1, 50, 60)).toBeGreaterThan(wageCapFor(2, 50, 60));
  });
});

describe('contracts and transfers', () => {
  it('better pay, promises and loyalty raise the chance to sign', () => {
    const p = playersOf(s, s.mine)[5]!;
    p.traits = [];
    const w = demand(s, p, true);
    const c = (k: number, promise = false): number => acceptChance(s, p, { wage: w * k, years: 2, promise }, true);
    expect(c(1.05)).toBeGreaterThan(c(0.9));
    expect(c(0.9, true)).toBeGreaterThan(c(0.9));
    expect(c(0.6)).toBe(0);
    expect(c(1.1)).toBe(1);
  });
  it('keeps to squad size, stars, wages and cash', () => {
    const l = s.market.find((x) => x.from !== null)!;
    const p = s.players[l.player]!;
    p.star = false;
    s.office.balance = 1e7;
    s.office.wageCap = 1e6;
    expect(canAfford(s, p, p.wage, l.fee, false)).toBeNull();
    s.office.balance = 0;
    expect(canAfford(s, p, p.wage, 5000, false)).toMatch(/You need/);
    s.office.balance = 1e7;
    s.office.wageCap = 10;
    expect(canAfford(s, p, p.wage, l.fee, false)).toMatch(/board allows/);
    s.office.wageCap = 1e6;
    p.star = true;
    playersOf(s, s.mine).slice(0, STAR_MAX).forEach((q) => { q.star = true; });
    expect(canAfford(s, p, p.wage, l.fee, false)).toMatch(/stars/);
  });
  it('a full deal moves the player and the money', () => {
    const l = s.market.find((x) => x.from !== null)!;
    const p = s.players[l.player]!;
    const from = l.from!;
    s.office.balance = 1e6;
    expect(bid(l, 1, new Rng(1))).toBe(true);
    expect(negotiate(s, p, { wage: demand(s, p, false) * 1.2, years: 3, promise: false }, false, new Rng(1)).ok).toBe(true);
    completeSigning(s, l, l.fee);
    expect(s.office.balance).toBe(1e6 - l.fee);
    expect(s.clubs[from]!.squad).not.toContain(p.id);
    expect(s.clubs[s.mine]!.squad).toContain(p.id);
    expect(p.years).toBe(3);
    checkState(s);
  });
  it('low bids fail and end talks for the week', () => {
    const l = { player: 1, from: 2, fee: 1000, weeks: 2, cold: false };
    expect(bid(l, 0.5, new Rng(1))).toBe(false);
    expect(l.cold).toBe(true);
    expect(bid(l, 1, new Rng(1))).toBe(false);
  });
  it('selling and releasing settle up', () => {
    const [a, b] = playersOf(s, s.mine).filter((p) => p.pos === 'MF');
    const bal = s.office.balance;
    sell(s, a!.id, 3, 20000);
    expect(s.office.balance).toBe(bal + 20000);
    expect(s.clubs[3]!.squad).toContain(a!.id);
    const cost = severance(b!);
    releasePlayer(s, b!);
    expect(s.office.balance).toBe(bal + 20000 - cost);
    expect(s.players[b!.id]).toBeUndefined();
    checkState(s);
  });
  it('contracts run down and end', () => {
    const p = playersOf(s, s.mine).find((q) => q.age < 28)!;
    p.years = 1;
    playSeason(s, new Rng(3), 'idle');
    s.review!.sacked = false;
    nextSeason(s, null);
    expect(s.clubs[s.mine]!.squad).not.toContain(p.id);
    checkState(s);
  });
  it('replacing a coach costs four weeks of pay', () => {
    const c = makeCoach(new Rng(1), 'physio', 3);
    const old = s.office.staff.physio!;
    const bal = s.office.balance;
    expect(hire(s, c)).toBeNull();
    expect(s.office.balance).toBe(bal - old.wage * 4);
    expect(s.office.staff.physio).toBe(c);
  });
  it('leaves every rival able to field a team, however many players you buy from it', () => {
    const rival = s.clubs.find((c) => c.id !== s.mine)!;
    const size = rival.squad.length;
    const keepers = playersOf(s, rival.id).filter((p) => p.pos === 'GK').length;
    s.office.balance = 1e9;
    for (let i = 0; i < 6; i++) {
      const p = playersOf(s, rival.id).find((q) => q.pos === (i < 3 ? 'GK' : 'DF'))!;
      completeSigning(s, { player: p.id, from: rival.id, fee: 1, cold: false } as never, 1);
      expect(s.clubs[s.mine]!.squad).toContain(p.id);
    }
    expect(rival.squad.length).toBe(size);
    expect(playersOf(s, rival.id).filter((p) => p.pos === 'GK').length).toBe(keepers);
    expect(new Set(rival.squad).size).toBe(size);
  });
});

describe('players', () => {
  const make = (age: number, seed = 1) => makePlayer({ nextId: seed }, new Rng(seed), { pos: 'FW', level: 55, age });
  it('are made at the level asked for', () => {
    for (let i = 1; i < 60; i++) {
      const p = make(25, i);
      expect(Math.abs(ovr(p) - 55)).toBeLessThanOrEqual(2);
      expect(p.pot).toBeGreaterThanOrEqual(overallOf(p.pos, p.attrs));
    }
  });
  it('grow when young, never past their ceiling by much, and fade when old', () => {
    const r = new Rng(5);
    const kid = make(18);
    kid.pot = 72;
    const before = ovr(kid);
    for (let i = 0; i < 38; i++) developWeek(kid, { quality: 1.2, minutes: 50, lean: ['sho'] }, r);
    expect(ovr(kid)).toBeGreaterThan(before + 3);
    for (let i = 0; i < 600; i++) developWeek(kid, { quality: 2, minutes: 60, lean: ['sho'] }, r);
    expect(ovr(kid)).toBeLessThanOrEqual(75);
    const old = make(34);
    const was = old.attrs.pac;
    for (let i = 0; i < 38; i++) developWeek(old, { quality: 1.2, minutes: 50, lean: [] }, r);
    expect(old.attrs.pac).toBeLessThan(was);
  });
  it('minutes and a training target matter', () => {
    const run = (minutes: number, focus: 'pac' | null): number => {
      const p = make(19, 3);
      p.pot = 85;
      p.focus = focus;
      const a = p.attrs.pac;
      const o = overallOf(p.pos, p.attrs);
      const r = new Rng(9);
      for (let i = 0; i < 19; i++) developWeek(p, { quality: 1, minutes, lean: ['sho'] }, r);
      return focus ? p.attrs.pac - a : overallOf(p.pos, p.attrs) - o;
    };
    expect(run(60, null)).toBeGreaterThan(run(0, null));
    expect(run(45, 'pac')).toBeGreaterThan(3);
  });
  it('retire some time between 32 and 38', () => {
    expect(retireChance(make(31))).toBe(0);
    expect(retireChance(make(35))).toBeGreaterThan(0.3);
    expect(retireChance(make(38))).toBe(1);
  });
  it('are worth more when young, good and under contract', () => {
    const p = make(22);
    const v = valueOf(p);
    p.age = 33;
    expect(valueOf(p)).toBeLessThan(v / 2);
    expect(fairWage(p)).toBeGreaterThan(0);
  });
  it('scouting narrows the estimate and it always holds the truth in reach', () => {
    const p = s.players[s.market[0]!.player]!;
    p.known = 0.3;
    p.knownPot = 0.1;
    const w = (x: { lo: number; hi: number }): number => x.hi - x.lo;
    const a = w(seenOvr(p));
    const b = w(seenPot(p));
    s.office.scoutsLeft = 5;
    expect(scout(s, p)).toBe(true);
    expect(w(seenOvr(p))).toBeLessThan(a);
    expect(w(seenPot(p))).toBeLessThan(b);
    expect(seenOvr(p).lo).toBeLessThanOrEqual(ovr(p));
    expect(seenOvr(p).hi).toBeGreaterThanOrEqual(ovr(p));
    s.office.scoutsLeft = 0;
    expect(scout(s, p)).toBe(false);
  });
  it('form, morale and energy reach the pitch', () => {
    const p = playersOf(s, s.mine)[6]!;
    p.form = 10;
    p.morale = 100;
    const up = toMatch(p);
    p.form = -10;
    p.morale = 0;
    p.energy = 40;
    const low = toMatch(p);
    expect(up.sho).toBeGreaterThan(low.sho + 4);
    expect(low.energy).toBeCloseTo(0.4);
  });
});

describe('set piece roles', () => {
  const setup = () => {
    const s = newGame({ manager: 'T', look: 1, club: 17, seed: 5 });
    fixLineup(s);
    return s;
  };
  it('never asks one player to do two jobs at a corner', () => {
    const s = setup();
    const l = s.office.lineup;
    const was = l.trapper;
    giveRole(l, 'injector', l.trapper);
    expect(l.injector).toBe(was);
    fixLineup(s);
    const { injector, trapper, flicker } = s.office.lineup;
    expect(new Set([injector, trapper, flicker]).size).toBe(3);
    expect(injector).toBe(was);
  });
  it('moves an automatic role to a better player but leaves a chosen one alone', () => {
    const s = setup();
    const xi = s.office.lineup.xi.filter((id) => s.players[id]!.pos !== 'GK' && id !== s.office.lineup.flicker && id !== s.office.lineup.stroke);
    const star = s.players[xi[0]!]!;
    star.attrs.sho = 99;
    fixLineup(s);
    expect(s.office.lineup.flicker).toBe(star.id);
    giveRole(s.office.lineup, 'stroke', xi[1]!);
    fixLineup(s);
    expect(s.office.lineup.stroke).toBe(xi[1]);
  });
  it('gives a chosen taker the job back after an injury', () => {
    const s = setup();
    const id = s.office.lineup.xi.find((q) => s.players[q]!.pos === 'FW' && q !== s.office.lineup.flicker)!;
    giveRole(s.office.lineup, 'flicker', id);
    s.players[id]!.injury = 2;
    fixLineup(s);
    expect(s.office.lineup.flicker).not.toBe(id);
    s.players[id]!.injury = 0;
    s.players[id]!.attrs.pac = 99;
    fixLineup(s);
    expect(s.office.lineup.xi).toContain(id);
    expect(s.office.lineup.flicker).toBe(id);
  });
  it('counts the goals other clubs score against us', () => {
    const s = setup();
    let against = 0;
    for (let i = 0; i < 6; i++) {
      const m = myFixture(s) ? simulateMine(s) : null;
      against += m?.goals.filter((g) => g.side === 1).length ?? 0;
      advance(s, m);
    }
    const scored = s.clubs.filter((c) => c.id !== s.mine).flatMap((c) => c.squad).reduce((n, id) => n + s.players[id]!.season.goals, 0);
    const played = [...s.league.flat(2), ...s.cup.rounds.flatMap((c) => c.ties)].filter((f) => f.hs !== undefined);
    const all = played.reduce((n, f) => n + f.hs! + f.as! - (f.home === s.mine ? f.hs! : f.away === s.mine ? f.as! : 0), 0);
    expect(against).toBeGreaterThan(0);
    expect(scored).toBe(all);
  });
});

describe('squad and week', () => {
  it('picks eleven fit players with a goalkeeper', () => {
    const squad = playersOf(s, s.mine);
    squad.find((p) => p.pos === 'FW')!.injury = 3;
    for (const f of ['4-3-3', '3-4-3', '4-4-2', '3-3-4', '5-3-2']) {
      const l = pickLineup(squad, f);
      expect(new Set(l.xi).size).toBe(11);
      expect(s.players[l.xi[0]!]!.pos).toBe('GK');
      expect(l.xi.every((id) => s.players[id]!.injury === 0)).toBe(true);
    }
  });
  it('repairs a hand-picked side without shuffling it', () => {
    s.office.auto = false;
    const was = [...s.office.lineup.xi];
    s.players[was[4]!]!.injury = 2;
    fixLineup(s);
    expect(s.office.lineup.xi).toHaveLength(11);
    expect(s.office.lineup.xi).not.toContain(was[4]);
    was.forEach((id, i) => { if (i !== 4) expect(s.office.lineup.xi[i]).toBe(id); });
  });
  it('never leaves the player without a team', () => {
    for (const p of playersOf(s, s.mine)) p.injury = 5;
    week(s);
    checkState(s);
    expect(() => matchSetup(s, { level: 0.5, pace: 1, moments: 'normal', autoSubs: true })).not.toThrow();
  });
  it('bans tick down only when a match is played', () => {
    const p = playersOf(s, s.mine)[7]!;
    p.ban = 2;
    fixLineup(s);
    expect(sheetFor(s, s.mine).players.some((q) => q.id === p.id)).toBe(false);
    week(s);
    expect(p.ban).toBe(1);
  });
  it('refuses to skip a match or run past the season', () => {
    expect(() => advance(s, null)).toThrow();
    playSeason(s, new Rng(1), 'idle');
    expect(() => advance(s, null)).toThrow();
  });
  it('brings youngsters and lets them step up until the squad is full', () => {
    s.office.facilities.academy = 5;
    const kids = academyIntake(s, new Rng(2));
    expect(kids.length).toBeGreaterThanOrEqual(3);
    expect(kids.every((k) => k.age <= 18 && k.pot > ovr(k))).toBe(true);
    kids.forEach((k) => { k.star = false; });
    expect(promote(s, kids[0]!)).toBeNull();
    expect(s.clubs[s.mine]!.squad).toContain(kids[0]!.id);
    while (s.clubs[s.mine]!.squad.length < SQUAD_MAX) {
      const p = makePlayer(s, new Rng(s.nextId), { pos: 'MF', level: 40 });
      s.players[p.id] = p;
      s.clubs[s.mine]!.squad.push(p.id);
    }
    expect(promote(s, kids[1]!)).toMatch(/full/);
  });
  it('tells the same story from the same seed', () => {
    const run = (): string => {
      const g = start(11);
      playSeason(g, new Rng(5), 'steady');
      return JSON.stringify(g);
    };
    expect(run()).toBe(run());
  });
  it('sacking leads to a new club, never a dead end', () => {
    playSeason(s, new Rng(1), 'idle');
    s.review!.sacked = true;
    s.review!.offers = [{ club: 20, why: 'x' }];
    expect(() => nextSeason(s, null)).toThrow();
    expect(() => nextSeason(s, 2)).toThrow();
    nextSeason(s, 20);
    expect(s.mine).toBe(20);
    expect(wageBill(s)).toBeLessThanOrEqual(s.office.wageCap * 1.1);
    expect(fixturesIn(s, currentSlot(s)!).some((f) => f.home === 20 || f.away === 20)).toBe(true);
    checkState(s);
  });
});

describe('dilemmas', () => {
  it('have unique names, real choices and a clear description', () => {
    expect(new Set(EVENTS.map((e) => e.id)).size).toBe(EVENTS.length);
    expect(EVENTS.length).toBeGreaterThanOrEqual(40);
    const who = playersOf(s, s.mine).slice(0, 3);
    for (const e of EVENTS) {
      expect(e.choices.length).toBeGreaterThanOrEqual(2);
      const need = Math.max(0, ...[...JSON.stringify(e).matchAll(/\{(\d)\}|"who":(\d)/g)].map((x) => Number(x[1] ?? x[2]) + 1));
      expect(e.who?.length ?? 0, e.id).toBeGreaterThanOrEqual(need);
      for (const c of e.choices) expect(choiceText(s, c, who).length).toBeGreaterThan(3);
    }
  });
  it('every choice can be made without breaking anything', () => {
    for (const e of EVENTS) for (let i = 0; i < e.choices.length; i++) for (const seed of [1, 2, 3]) {
      const g = start(seed);
      g.event = { id: e.id, who: playersOf(g, g.mine).slice(1, 1 + (e.who?.length ?? 0)).map((p) => p.id), n: 0 };
      answerEvent(g, i, new Rng(seed));
      expect(g.event).toBeNull();
      checkState(g);
    }
  });
  it('do not come back soon', () => {
    const r = new Rng(3);
    const seen: string[] = [];
    for (let i = 0; i < 20; i++) {
      rollEvent(s, r, 1);
      const e = eventOf(s)!;
      expect(seen).not.toContain(e.e.id);
      seen.push(e.e.id);
    }
  });
  it('do what they say', () => {
    const p = playersOf(s, s.mine)[4]!;
    const m = p.morale;
    const b = s.office.balance;
    applyFx(s, [{ k: 'money', n: -1000 }, { k: 'mood', n: -7, who: 0 }], [p]);
    expect(p.morale).toBe(m - 7);
    expect(s.office.balance).toBe(b - 1000);
    pay(s, 'other', 5);
    expect(s.office.balance).toBe(b - 995);
  });
});
