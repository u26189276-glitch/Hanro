import { clamp } from '../core/math';
import { hashSeed, Rng } from '../core/rng';
import type { Kit, Pos, Stance, Tempo } from '../match/types';
import { FORMATIONS } from '../match/types';
import { blankLedger, sponsorWeekly, wageCapFor } from './economy';
import { fixLineup, pickLineup } from './lineup';
import { CLUB_SEEDS, DIV_NAMES, sponsorName } from './names';
import { makePlayer, ovr, playersOf } from './players';
import { CALENDAR, divClubs, doubleRoundRobin, drawCup } from './season';
import { makeCoach, refreshMarket } from './market';
import type { Club, GameState, Office, StaffRole } from './types';

export const SAVE_VERSION = 2;
/** Typical first-team rating in each division. */
export const DIV_LEVEL = [0, 70, 58, 46];

export interface NewGame {
  manager: string;
  look: number;
  /** Which of the starting clubs to take over. */
  club: number;
  seed: number;
  rename?: { name: string; short: string; kit: Kit; badge: Club['badge'] };
}

const SQUAD_SHAPE: [Pos, number][] = [['GK', 2], ['DF', 5], ['MF', 5], ['FW', 5]];

/** Shirt numbers: keepers take 1 and 16, everyone else gets the lowest free one. */
export function numberSquad(s: GameState, club: Club): void {
  const used = new Set<number>();
  for (const p of playersOf(s, club.id)) {
    if (p.num && !used.has(p.num)) {
      used.add(p.num);
      continue;
    }
    const start = p.pos === 'GK' ? 1 : p.pos === 'DF' ? 2 : p.pos === 'MF' ? 6 : 9;
    let n = p.pos === 'GK' && used.has(1) ? 16 : start;
    while (used.has(n)) n = n >= 32 ? 2 : n + 1;
    p.num = n;
    used.add(n);
  }
}

export function fillSquad(s: GameState, club: Club, level: number, r: Rng, stars: number): void {
  for (const [pos, want] of SQUAD_SHAPE) {
    while (playersOf(s, club.id).filter((p) => p.pos === pos).length < want) {
      const have = playersOf(s, club.id).filter((p) => p.star).length;
      const star = pos !== 'GK' && have < stars && r.chance(0.35);
      const p = makePlayer(s, r, { pos, level: level + r.normal(0, 2.6), star });
      s.players[p.id] = p;
      club.squad.push(p.id);
    }
  }
}

export function makeOffice(club: Club, r: Rng): Office {
  const d = club.div;
  const base = 3 - d;
  const lvl = (): number => clamp(base + (r.chance(0.4) ? 1 : 0), 0, 5);
  const o: Office = {
    balance: [0, 260000, 120000, 52000][d]! + Math.round(club.rep * 300), fans: clamp(Math.round(34 + club.rep * 0.35), 20, 80), ticket: 'fair',
    facilities: { training: lvl(), medical: base, academy: lvl(), stadium: clamp(base + (d === 1 ? 1 : 0), 0, 5) }, staff: {}, candidates: [],
    sponsor: { name: sponsorName(r), weekly: sponsorWeekly(d, club.rep), bonus: 0, years: 1 }, ledger: blankLedger(), history: [], training: 'fitness', academy: [],
    scoutsLeft: 1, lineup: { xi: [], bench: [], injector: 0, trapper: 0, flicker: 0, stroke: 0 }, auto: true, wageCap: 0, debtWeeks: 0,
    objective: { rank: 4, text: '' }, confidence: 60, effects: [],
  };
  const roles: StaffRole[] = d === 1 ? ['attack', 'defence', 'physio', 'scout', 'setpiece'] : d === 2 ? ['attack', 'physio', 'scout'] : ['physio'];
  for (const role of roles) o.staff[role] = makeCoach(r, role, clamp(base + 1, 1, 5));
  return o;
}

/** The board asks for roughly what the squad should manage. */
export function setObjective(s: GameState): void {
  const club = s.clubs[s.mine]!;
  const rate = (c: Club): number => {
    const l = pickLineup(playersOf(s, c.id).map((p) => ({ ...p, energy: 100, injury: 0, ban: 0 })), c.formation);
    return l.xi.reduce((t, id) => t + ovr(s.players[id]!) * (s.players[id]!.star ? 1.15 : 1), 0) / 11;
  };
  const order = divClubs(s, club.div).sort((a, b) => rate(b) - rate(a));
  const exp = order.findIndex((c) => c.id === club.id) + 1;
  const rank = clamp(exp + (exp >= 6 ? -1 : exp === 1 ? 1 : 0), 1, 6);
  const text = rank === 1 ? 'Win the division' : rank === 2 ? (club.div === 1 ? 'Challenge for the title' : 'Win promotion') : rank === 6 ? 'Stay up' : rank === 5 ? 'Finish clear of trouble' : 'Finish in the top half';
  s.office.objective = { rank, text };
}

export function takeOver(s: GameState, clubId: number, r: Rng): void {
  s.mine = clubId;
  const club = s.clubs[clubId]!;
  s.office = makeOffice(club, r);
  for (const p of playersOf(s, clubId)) {
    p.known = 1;
    p.knownPot = 0.5;
    p.club = { apps: 0, goals: 0, assists: 0, rating: 0, cards: 0, stars: 0 };
    p.promise = false;
  }
  // A new coach inherits a wage bill the board has already accepted.
  const bill = playersOf(s, clubId).reduce((t, p) => t + p.wage, 0);
  s.office.wageCap = Math.max(wageCapFor(club.div, s.office.fans, club.rep), Math.round((bill * 1.05) / 100) * 100);
  s.offers = [];
  s.event = null;
}

export function startFixtures(s: GameState, r: Rng): void {
  s.league = [1, 2, 3].map((d) => doubleRoundRobin(divClubs(s, d).map((c) => c.id), r));
  const alive = s.clubs.map((c) => c.id);
  s.cup = { rounds: [drawCup(s, 0, alive, r)], alive };
  s.calendar = CALENDAR;
  s.week = 0;
  s.startRatings = {};
  for (const p of playersOf(s, s.mine)) s.startRatings[p.id] = ovr(p);
}

export function newGame(o: NewGame): GameState {
  const r = new Rng(o.seed);
  const s = {
    v: SAVE_VERSION, rng: 0, id: `c${hashSeed(o.manager + o.seed).toString(36)}`, savedAt: 0,
    manager: { name: o.manager, look: o.look, rep: 20, w: 0, d: 0, l: 0, seasons: 0, sacked: 0 },
    mine: o.club, clubs: [], players: {}, nextId: 1, season: 1, week: 0, calendar: CALENDAR, league: [], cup: { rounds: [], alive: [] },
    market: [], offers: [], news: [], event: null, recentEvents: [], flags: [], honours: [], legends: [],
    records: { bigWin: null, bigLoss: null, seasonGoals: null, topScorer: null, mostApps: null, sale: null, buy: null, crowd: null, streak: 0 },
    streak: 0, adaptive: 0.24, phase: 'week', review: null, tutorialDone: false, startRatings: {}, tally: { corners: 0, cornerGoals: 0, saves: 0 },
  } as unknown as GameState;
  const forms = Object.keys(FORMATIONS);
  CLUB_SEEDS.forEach(([town, name, short, shirt, trim, shorts, pattern, icon, shape], i) => {
    const div = (Math.floor(i / 8) + 1) as 1 | 2 | 3;
    s.clubs.push({
      id: i, name, short, town, div, rep: Math.round(92 - i * 3.4), squad: [], formation: r.pick(forms), stance: r.pick<Stance>(['press', 'hold', 'hold', 'drop']),
      tempo: r.pick<Tempo>(['patient', 'balanced', 'balanced', 'direct']),
      kit: { shirt, trim, shorts, socks: shirt, pattern: pattern as Kit['pattern'] }, badge: { shape, icon, main: shirt, accent: trim },
    });
  });
  for (const c of s.clubs) {
    const place = c.id % 8;
    fillSquad(s, c, DIV_LEVEL[c.div]! + 3.5 - place, r, 2 + (r.chance(0.4) ? 1 : 0));
    numberSquad(s, c);
  }
  const mine = s.clubs[o.club]!;
  if (o.rename) {
    mine.name = o.rename.name;
    mine.town = o.rename.name;
    mine.short = o.rename.short;
    mine.kit = o.rename.kit;
    mine.badge = o.rename.badge;
  }
  mine.formation = '4-3-3';
  mine.stance = 'hold';
  mine.tempo = 'balanced';
  // Every club has at least one star to build around.
  if (!playersOf(s, mine.id).some((p) => p.star)) {
    const p = makePlayer(s, r, { pos: 'FW', level: DIV_LEVEL[mine.div]!, star: true, age: 22 });
    s.players[p.id] = p;
    const out = playersOf(s, mine.id).filter((q) => q.pos === 'FW').sort((a, b) => ovr(a) - ovr(b))[0]!;
    mine.squad = mine.squad.filter((id) => id !== out.id).concat(p.id);
    delete s.players[out.id];
    numberSquad(s, mine);
  }
  takeOver(s, o.club, r);
  startFixtures(s, r);
  setObjective(s);
  refreshMarket(s, r);
  fixLineup(s);
  s.news.push({ week: 0, season: 1, tone: 'plain', text: `${o.manager} takes charge of ${mine.name} in the ${DIV_NAMES[mine.div - 1]}.` });
  s.rng = Math.floor(r.next() * 4294967296);
  return s;
}
