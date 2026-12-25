import { avg, clamp, sum } from '../core/math';
import { Rng } from '../core/rng';
import { Director, type MatchResult } from '../match/director';
import { quickMatch } from '../match/strength';
import { attendance, CUP_PRIZE, gateIncome, money, o_effect, pay, staffBill, upkeep, wageBill } from './economy';
import { rollEvent } from './events';
import { fixLineup, SQUAD_MAX, SQUAD_MIN, STAR_MAX } from './lineup';
import { currentSlot, fixturesIn, isFinal, matchSetup, myFixture, opponentOf, sheetFor } from './matchday';
import { joinUs, makeOffers, news, refreshMarket, scoutsPerWeek } from './market';
import { CUP_NAME } from './names';
import { developWeek, fullName, makePlayer, ovr, playersOf } from './players';
import { endSeason } from './review';
import { drawCup, rankOf, tieWinner } from './season';
import type { AttrId, Fixture, GameState, Player, StatLine, TrainFocus } from './types';

export const TRAINING: Record<TrainFocus, { name: string; what: string; lean: AttrId[] }> = {
  attack: { name: 'Attack', what: 'Shooting and stick skills', lean: ['sho', 'stk'] },
  defence: { name: 'Defence', what: 'Tackling and passing out', lean: ['tac', 'pas'] },
  fitness: { name: 'Fitness', what: 'Pace and stamina, +3 energy', lean: ['pac', 'sta'] },
  setpiece: { name: 'Set pieces', what: 'Corners 5% better this week, passing and shooting', lean: ['pas', 'sho'] },
  rest: { name: 'Rest', what: '+12 energy, little growth', lean: [] },
};
export type FreeWeek = 'rest' | 'train' | 'friendly';
export const FREE_WEEKS: Record<FreeWeek, { name: string; what: string }> = {
  rest: { name: 'Give them a week off', what: '+20 energy, +4 morale' },
  train: { name: 'Training camp', what: 'Double growth, 6 energy' },
  friendly: { name: 'Play a friendly', what: 'Gate money and minutes for the bench' },
};

export interface WeekReport {
  result: MatchResult | null;
  fixture: Fixture | null;
  title: string;
  crowd: number;
  lines: { label: string; amount: number }[];
  gains: { id: number; name: string; attrs: AttrId[] }[];
  board: number;
  fans: number;
  notes: { text: string; tone: 'good' | 'bad' | 'plain' }[];
  rank: [number, number];
  seasonOver: boolean;
}

const rngOf = (s: GameState): Rng => new Rng(s.rng);
const keepRng = (s: GameState, r: Rng): void => { s.rng = Math.floor(r.next() * 4294967296); };

/** Settles our fixture by numbers alone, for players who want to skip a match. */
export function simulateMine(s: GameState): MatchResult {
  return new Director(matchSetup(s, { level: 0.5, pace: 1, moments: 'normal', autoSubs: true })).simulate();
}

function add(p: Player, f: (l: StatLine) => void, ours: boolean): void {
  f(p.season);
  f(p.career);
  if (ours) f(p.club);
}

function playOthers(s: GameState, r: Rng): void {
  const slot = currentSlot(s)!;
  for (const f of fixturesIn(s, slot)) {
    if (f.hs !== undefined || f.home === s.mine || f.away === s.mine) continue;
    const a = sheetFor(s, f.home);
    const b = sheetFor(s, f.away);
    const q = quickMatch(a, b, r.int(0, 2 ** 31), { knockout: slot.type === 'cup', neutral: isFinal(slot) });
    f.hs = q.a;
    f.as = q.b;
    if (q.so) f.so = q.so.a > q.so.b ? f.home : f.away;
    const all = [...a.players, ...b.players];
    const score = new Map<number, number>();
    for (const g of q.scorers) {
      const p = s.players[g.id];
      if (p) add(p, (l) => l.goals++, false);
      score.set(g.id, (score.get(g.id) ?? 0) + 0.9);
      const h = g.assist !== null ? s.players[g.assist] : null;
      if (h) {
        add(h, (l) => l.assists++, false);
        score.set(h.id, (score.get(h.id) ?? 0) + 0.5);
      }
    }
    for (const m of all) {
      const p = s.players[m.id];
      const home = a.players.includes(m);
      const diff = home ? q.a - q.b : q.b - q.a;
      if (p) add(p, (l) => { l.apps++; l.rating += clamp(6.2 + diff * 0.15 + (score.get(p.id) ?? 0) + r.normal(0, 0.3) + (p.star ? 0.25 : 0), 4, 10); }, false);
    }
  }
}

/** What the board and the fans expected, from -1 (heavy underdog) to 1. */
function favourite(s: GameState, opp: number): number {
  const top = (id: number): number => avg(playersOf(s, id).map(ovr).sort((a, b) => b - a).slice(0, 11));
  return clamp((top(s.mine) - top(opp)) / 10, -1, 1);
}

function applyMatch(s: GameState, f: Fixture, m: MatchResult, rep: WeekReport, r: Rng): void {
  const o = s.office;
  const slot = currentSlot(s)!;
  const home = f.home === s.mine;
  const opp = opponentOf(s, f);
  const oppClub = s.clubs[opp]!;
  f.hs = home ? m.us : m.them;
  f.as = home ? m.them : m.us;
  if (m.shootout) f.so = m.shootout.us > m.shootout.them ? s.mine : opp;
  const won = m.us > m.them || (!!m.shootout && m.shootout.us > m.shootout.them);
  const lost = m.us < m.them || (!!m.shootout && m.shootout.us < m.shootout.them);
  const edge = favourite(s, opp);

  // Players: minutes, goals, ratings, tired legs, knocks and cards.
  const squad = playersOf(s, s.mine);
  const mins = new Map(m.minutes.map((x) => [x.id, x]));
  const banned = squad.filter((p) => p.ban > 0);
  for (const p of banned) p.ban--;
  const leader = squad.some((p) => p.traits.includes('leader') && mins.has(p.id));
  for (const p of squad) {
    const x = mins.get(p.id);
    if (x) {
      const rating = m.ratings.find((q) => q.id === p.id)?.rating ?? 6;
      add(p, (l) => { l.apps++; l.rating += rating; }, true);
      p.energy = clamp(x.energy * 100, 5, 100);
      p.form = clamp(p.form * 0.8 + (rating - 6.5) * 1.6, -10, 10);
      p.morale += (won ? 3 : lost ? -3 : 0) + (rating >= 8 ? 2 : 0);
      if (p.traits.includes('showman') && rating >= 7) o.fans = clamp(o.fans + 0.4, 0, 100);
    } else {
      p.form *= 0.85;
      if (p.injury === 0) p.morale -= p.promise ? 6 : p.star ? 3 : p.age > 21 ? 1 : 0.4;
      if (won) p.morale += 1;
    }
    if (lost && leader) p.morale += 1.5;
    if (p.traits.includes('drifter') && !won) p.morale -= 2;
  }
  for (const g of m.goals) {
    if (g.side !== 0) continue;
    const p = s.players[g.id];
    if (p) add(p, (l) => l.goals++, true);
    const q = g.assist !== null ? s.players[g.assist] : null;
    if (q) add(q, (l) => l.assists++, true);
  }
  const star = s.players[m.star];
  if (star) add(star, (l) => l.stars++, true);
  for (const c of m.cards) {
    const p = c.side === 0 ? s.players[c.id] : undefined;
    if (!p) continue;
    add(p, (l) => l.cards++, true);
    if (c.card === 'red') {
      p.ban += 2;
      rep.notes.push({ text: `${fullName(p)} is banned for two matches after a red card.`, tone: 'bad' });
    }
  }
  const care = 1 - (o.staff.physio?.level ?? 0) * 0.08;
  for (const id of m.injured) {
    const p = s.players[id];
    if (!p || !r.chance(clamp(care + o_effect(o, 'injury'), 0.2, 1))) continue;
    p.injury = Math.max(1, Math.round(r.weighted([1, 2, 3, 5, 8], (w) => [0, 5, 4, 3, 0, 1.4, 0, 0, 0.6][w]!) * (1 - o.facilities.medical * 0.08)));
    rep.notes.push({ text: `${fullName(p)} is hurt and misses ${p.injury} week${p.injury > 1 ? 's' : ''}.`, tone: 'bad' });
  }

  // Money through the gate, and what everyone thinks of you now.
  if (home || isFinal(slot)) {
    const crowd = isFinal(slot) ? 7800 : attendance(s, oppClub.rep, slot.type === 'cup');
    const income = isFinal(slot) ? 22000 : gateIncome(s, crowd);
    pay(s, 'gate', income);
    rep.crowd = crowd;
    rep.lines.push({ label: 'Gate', amount: income });
    if (!isFinal(slot) && (!s.records.crowd || crowd > s.records.crowd.n)) s.records.crowd = { n: crowd, text: `v ${oppClub.name}, season ${s.season}` };
  }
  const feel = won ? 2 - edge * 1.2 : lost ? -2 - edge * 1.2 : -edge * 1.2;
  o.fans += feel * 0.8 + (m.us >= 4 ? 0.6 : 0);
  o.confidence += feel * (slot.type === 'cup' ? 0.7 : 1);
  s.manager[won ? 'w' : lost ? 'l' : 'd']++;
  s.streak = won ? Math.max(1, s.streak + 1) : lost ? Math.min(-1, s.streak - 1) : 0;
  s.records.streak = Math.max(s.records.streak, s.streak);
  const line = `${m.us}-${m.them} v ${oppClub.name}, season ${s.season}`;
  const gap = m.us - m.them;
  if (gap > 0 && gap > (s.records.bigWin?.margin ?? 0)) s.records.bigWin = { text: line, margin: gap };
  if (gap < 0 && -gap > (s.records.bigLoss?.margin ?? 0)) s.records.bigLoss = { text: line, margin: -gap };
  // Matches decided without the player say nothing about how hard they find it.
  if (!m.simulated) s.adaptive = clamp(s.adaptive + (won ? 0.028 + Math.min(3, gap) * 0.008 : lost ? -0.045 : 0.004), 0.05, 0.95);
  s.tally.corners += m.stats[0].corners;
  s.tally.cornerGoals += m.stats[0].cornerGoals;
  s.tally.saves += m.saves;
  news(s, `${won ? 'Won' : lost ? 'Lost' : 'Drew'} ${m.us}-${m.them} ${home ? 'at home to' : 'away at'} ${oppClub.name}${m.shootout ? ` (${m.shootout.us}-${m.shootout.them} in the shootout)` : ''}.`, won ? 'good' : lost ? 'bad' : 'plain');
}

function finishCupRound(s: GameState, round: number, rep: WeekReport, r: Rng): void {
  const c = s.cup.rounds[round]!;
  const through = c.ties.map(tieWinner);
  const wasIn = c.ties.find((t) => t.home === s.mine || t.away === s.mine);
  s.cup.alive = [...c.byes, ...through];
  if (wasIn && through.includes(s.mine)) {
    const prize = CUP_PRIZE[round + 1]!;
    pay(s, 'prize', prize);
    rep.lines.push({ label: 'Cup prize', amount: prize });
    if (round < 4) rep.notes.push({ text: `Through to the next round of the ${CUP_NAME}.`, tone: 'good' });
    else {
      s.honours.push({ season: s.season, club: s.clubs[s.mine]!.name, title: CUP_NAME });
      rep.notes.push({ text: `You have won the ${CUP_NAME}!`, tone: 'good' });
      s.office.fans += 8;
      s.office.confidence += 15;
      s.manager.rep = clamp(s.manager.rep + 8, 0, 100);
    }
  }
  if (round < 4) s.cup.rounds.push(drawCup(s, round + 1, s.cup.alive, r));
}

export const PROSPECT_MAX = 6;
export function academyIntake(s: GameState, r: Rng): Player[] {
  const o = s.office;
  const l = o.facilities.academy;
  const base = [0, 70, 58, 46][s.clubs[s.mine]!.div]!;
  const got: Player[] = [];
  for (let i = 0; i < 2 + Math.floor(l / 2) && o.academy.length < PROSPECT_MAX; i++) {
    const special = r.chance(0.05 + l * 0.022);
    const p = makePlayer(s, r, { pos: r.pick(['GK', 'DF', 'DF', 'MF', 'MF', 'FW', 'FW']), level: base - 17 + l * 1.4 + r.normal(0, 3), age: r.int(16, 18), star: special, promise: l * 1.6 + (special ? 5 : 0) });
    p.wage = 40;
    p.years = 2;
    p.known = 0.7;
    p.knownPot = 0.1 + l * 0.05 + (o.staff.scout?.level ?? 0) * 0.04;
    s.players[p.id] = p;
    o.academy.push(p.id);
    got.push(p);
  }
  return got;
}
export function promote(s: GameState, p: Player): string | null {
  const club = s.clubs[s.mine]!;
  if (club.squad.length >= SQUAD_MAX) return `The squad is full at ${SQUAD_MAX}. Sell or release someone first.`;
  if (p.star && playersOf(s, s.mine).filter((q) => q.star).length >= STAR_MAX) return `League rules allow ${STAR_MAX} stars. You have ${STAR_MAX}.`;
  s.office.academy = s.office.academy.filter((id) => id !== p.id);
  joinUs(s, p);
  p.years = 3;
  p.wage = Math.max(90, Math.round((ovr(p) * 3.2) / 10) * 10);
  p.morale = clamp(p.morale + 12, 0, 100);
  news(s, `${fullName(p)} steps up from the academy.`, 'good');
  return null;
}
export function letGo(s: GameState, p: Player): void {
  s.office.academy = s.office.academy.filter((id) => id !== p.id);
  delete s.players[p.id];
}

/** The club can always field a side: trialists fill any gap. */
export function emergencyCover(s: GameState, r: Rng, notes: WeekReport['notes']): void {
  const club = s.clubs[s.mine]!;
  const base = [0, 70, 58, 46][club.div]!;
  const fit = (gk: boolean): number => playersOf(s, s.mine).filter((p) => p.injury === 0 && p.ban === 0 && (p.pos === 'GK') === gk).length;
  let n = 0;
  const bring = (pos: Player['pos']): void => {
    const p = makePlayer(s, r, { pos, level: base - 9 + r.normal(0, 2), age: r.int(18, 32), star: false });
    p.years = 1;
    p.wage = Math.round((p.wage * 0.7) / 10) * 10;
    s.players[p.id] = p;
    joinUs(s, p);
    n++;
  };
  if (fit(true) < 1) bring('GK');
  while (fit(false) < 11 || club.squad.length < SQUAD_MIN) {
    const c = (pos: string): number => playersOf(s, s.mine).filter((p) => p.pos === pos && p.injury === 0).length;
    bring(c('DF') < 4 ? 'DF' : c('MF') < 4 ? 'MF' : c('FW') < 3 ? 'FW' : r.pick(['DF', 'MF', 'FW']));
  }
  if (n) {
    notes.push({ text: `${n === 1 ? 'A trialist joins' : `${n} trialists join`} on short contracts so you can field a side.`, tone: 'plain' });
    news(s, `${n} trialist${n > 1 ? 's' : ''} signed to fill the squad.`);
  }
}

function handleDebt(s: GameState, rep: WeekReport): void {
  const o = s.office;
  if (o.balance >= 0) {
    o.debtWeeks = 0;
    return;
  }
  o.debtWeeks++;
  o.confidence -= 1.5;
  if (o.debtWeeks === 1) rep.notes.push({ text: 'The club is in debt. Get back above zero within six weeks or the board will act.', tone: 'bad' });
  if (o.debtWeeks < 6) return;
  // The board pays the debt off, and it costs you their trust.
  const sum = -o.balance + 4000;
  pay(s, 'other', sum);
  o.confidence -= 14;
  o.debtWeeks = 0;
  rep.notes.push({ text: `The board pays ${money(sum)} to clear the debt. They are not happy.`, tone: 'bad' });
  news(s, `The board steps in with ${money(sum)}.`, 'bad');
}

/** Everything that happens between one match and the next. */
export function advance(s: GameState, result: MatchResult | null, free: FreeWeek = 'rest'): WeekReport {
  if (s.phase !== 'week') throw new Error('the season is over');
  const r = rngOf(s);
  const o = s.office;
  const slot = currentSlot(s)!;
  const f = myFixture(s);
  if (f && !result) throw new Error('the match has not been played');
  const before = { board: o.confidence, fans: o.fans, rank: rankOf(s, s.mine) };
  const rep: WeekReport = {
    result, fixture: f, title: '', crowd: 0, lines: [], gains: [], board: 0, fans: 0, notes: [], rank: [before.rank, before.rank], seasonOver: false,
  };
  const minutes = new Map(result?.minutes.map((x) => [x.id, x.min]) ?? []);
  if (f && result) applyMatch(s, f, result, rep, r);
  playOthers(s, r);
  if (slot.type === 'cup') finishCupRound(s, slot.round, rep, r);

  let growth = 1 + o.facilities.training * 0.09 + o_effect(o, 'growth');
  let rest = 0;
  if (!f) {
    const squad = playersOf(s, s.mine);
    if (free === 'rest') {
      rest = 20;
      for (const p of squad) p.morale += 4;
    } else if (free === 'train') {
      growth *= 2;
      rest = -6;
    } else {
      const crowd = Math.round(attendance(s, 20, false) * 0.55);
      const income = gateIncome(s, crowd);
      pay(s, 'gate', income);
      rep.lines.push({ label: 'Friendly gate', amount: income });
      rest = -4;
      for (const p of squad) if (!o.lineup.xi.includes(p.id)) {
        minutes.set(p.id, 50);
        p.form = clamp(p.form + 1.5, -10, 10);
        p.morale += 3;
      }
    }
  }

  // The weekly books.
  const book = (label: string, kind: 'sponsor' | 'wages' | 'staff' | 'upkeep', n: number): void => {
    if (!n) return;
    pay(s, kind, n);
    rep.lines.push({ label, amount: n });
  };
  book('Sponsor', 'sponsor', o.sponsor.weekly);
  book('Player wages', 'wages', -wageBill(s));
  book('Coaches', 'staff', -staffBill(s));
  book('Buildings', 'upkeep', -upkeep(o.facilities));

  // Training, recovery and mood.
  const t = TRAINING[o.training];
  const physio = o.staff.physio?.level ?? 0;
  for (const p of [...playersOf(s, s.mine), ...o.academy.map((id) => s.players[id]!).filter(Boolean)]) {
    const coach = p.pos === 'GK' || p.pos === 'DF' ? o.staff.defence : o.staff.attack;
    const youth = o.academy.includes(p.id);
    const gains = developWeek(p, { quality: (o.training === 'rest' ? 0.35 : 1) * growth * (1 + (coach?.level ?? 0) * 0.07) * (youth ? 0.8 + o.facilities.academy * 0.06 : 1), minutes: youth ? 30 : (minutes.get(p.id) ?? 0), lean: t.lean }, r);
    if (gains.length) rep.gains.push({ id: p.id, name: fullName(p), attrs: gains });
    p.energy = clamp(p.energy + 21 + p.attrs.sta * 0.13 + o.facilities.medical * 3 + physio * 2 + rest + (o.training === 'rest' ? 12 : o.training === 'fitness' ? 3 : 0) + o_effect(o, 'energy') - Math.max(0, p.age - 30) * 1.2, 8, 100);
    if (p.injury > 0 && !(result?.injured.includes(p.id) && minutes.has(p.id))) {
      p.injury--;
      if (p.injury === 0) {
        p.energy = Math.max(p.energy, 80);
        if (!youth) rep.notes.push({ text: `${fullName(p)} is fit again.`, tone: 'good' });
      }
    }
    p.morale = clamp(p.morale + (60 - p.morale) * 0.05, 0, 100);
    // Miserable players let you know.
    if (!youth && p.morale < 22 && r.chance(0.25)) {
      p.listed = true;
      rep.notes.push({ text: `${fullName(p)} is unhappy and wants to leave.`, tone: 'bad' });
    }
  }
  o.effects = o.effects.filter((e) => --e.weeks > 0);

  // Standing with the fans and the board.
  if (slot.type === 'league' && slot.round >= 3) o.confidence += clamp((o.objective.rank - rankOf(s, s.mine)) * 0.55, -2.2, 1.6);
  o.fans = clamp(o.fans + { low: 0.35, fair: 0, high: -0.5 }[o.ticket] + (48 - o.fans) * 0.012, 3, 100);
  o.confidence = clamp(o.confidence, 1, 100);
  handleDebt(s, rep);
  o.confidence = clamp(o.confidence, 1, 100);
  if (o.confidence < 20 && before.board >= 20) rep.notes.push({ text: 'The board is losing patience. Your job is at risk this summer.', tone: 'bad' });

  s.week++;
  o.scoutsLeft = scoutsPerWeek(s);
  if (s.week === 10) {
    const kids = academyIntake(s, r);
    if (kids.length) {
      rep.notes.push({ text: `${kids.length} new prospect${kids.length > 1 ? 's have' : ' has'} joined the academy.`, tone: 'good' });
      news(s, 'The academy has new faces. Have a look.', 'good');
    }
  }
  if (s.week === 12) {
    const ending = playersOf(s, s.mine).filter((p) => p.years <= 1);
    if (ending.length) rep.notes.push({ text: `${ending.length} contract${ending.length > 1 ? 's end' : ' ends'} this summer. Open the squad to renew.`, tone: 'plain' });
  }
  refreshMarket(s, r);
  makeOffers(s, r);
  for (const x of s.offers.filter((q) => q.weeks === 3)) rep.notes.push({ text: `${s.clubs[x.from]!.name} offer ${money(x.fee)} for ${fullName(s.players[x.player]!)}.`, tone: 'plain' });
  emergencyCover(s, r, rep.notes);
  fixLineup(s);
  rep.board = Math.round(o.confidence - before.board);
  rep.fans = Math.round(o.fans - before.fans);
  rep.rank = [before.rank, rankOf(s, s.mine)];
  if (s.week >= s.calendar.length) {
    s.event = null;
    endSeason(s, r);
    rep.seasonOver = true;
  } else rollEvent(s, r);
  keepRng(s, r);
  return rep;
}
export const weekTotal = (w: WeekReport): number => sum(w.lines.map((l) => l.amount));
