import { avg, clamp } from '../core/math';
import { Rng } from '../core/rng';
import { emergencyCover } from './cover';
import { blankLedger, leaguePrize, pay, sponsorWeekly, wageCapFor } from './economy';
import { fixLineup, STAR_MAX } from './lineup';
import { nth } from './matchday';
import { departs, legendOf, news, refreshMarket } from './market';
import { DIV_NAMES, sponsorName } from './names';
import { avgRating, blankStats, developWeek, fairWage, fullName, ovr, playersOf, retireChance } from './players';
import { CUP_ROUNDS, divTable, rankOf, tieWinner } from './season';
import type { Club, GameState, JobOffer, Player, Review } from './types';
import { DIV_LEVEL, fillSquad, numberSquad, setObjective, startFixtures, takeOver } from './world';

export const MOVES = 2;
export const PROMOTION_BONUS = [0, 0, 90000, 35000];
/** Where a club of this standing should be. Keeps every division near its level for ever. */
const DIV_REP = [0, 80, 53, 26];
const levelFor = (c: Club): number => DIV_LEVEL[c.div]! + clamp((c.rep - DIV_REP[c.div]!) * 0.16, -4, 4);

function cupRun(s: GameState): string {
  let text = 'Did not enter';
  s.cup.rounds.forEach((c, i) => {
    const t = c.ties.find((f) => f.home === s.mine || f.away === s.mine);
    if (!t) return;
    text = tieWinner(t) === s.mine ? (i === 4 ? 'Winners' : text) : i === 4 ? 'Runners-up' : `Out in the ${CUP_ROUNDS[i]!.toLowerCase()}`;
  });
  return text;
}

function awards(s: GameState, div: number): Review['awards'] {
  const clubs = s.clubs.filter((c) => c.div === div);
  const all = clubs.flatMap((c) => playersOf(s, c.id).map((p) => ({ p, c })));
  const out: Review['awards'] = [];
  const give = (title: string, list: { p: Player; c: Club }[], score: (p: Player) => number): void => {
    if (!list.length) return;
    const best = list.reduce((a, b) => (score(b.p) > score(a.p) ? b : a));
    best.p.awards++;
    out.push({ title, name: fullName(best.p), club: best.c.name, ours: best.c.id === s.mine, look: best.p.look, kit: { ...best.c.kit } });
  };
  const regular = all.filter(({ p }) => p.season.apps >= 8);
  give('Player of the season', regular, (p) => avgRating(p.season) + p.season.apps * 0.02);
  give('Top scorer', all, (p) => p.season.goals + p.season.assists * 0.01);
  give('Young player of the season', regular.filter(({ p }) => p.age <= 21), (p) => avgRating(p.season));
  give('Keeper of the season', regular.filter(({ p }) => p.pos === 'GK'), (p) => avgRating(p.season) + ovr(p) * 0.02);
  return out;
}

function jobOffers(s: GameState, sacked: boolean, r: Rng): JobOffer[] {
  const mine = s.clubs[s.mine]!;
  const rep = s.manager.rep;
  const out: JobOffer[] = [];
  const others = s.clubs.filter((c) => c.id !== s.mine);
  if (sacked) {
    // Nobody hires a sacked coach straight after winning promotion.
    const stuck = others.filter((c) => c.div === 1 || rankOf(s, c.id) > MOVES);
    const lower = stuck.filter((c) => c.div >= mine.div && c.rep <= Math.max(45, rep + 25));
    const pool = lower.length >= 3 ? lower : stuck.filter((c) => c.div === 3);
    for (const c of r.shuffle([...pool]).slice(0, 3)) out.push({ club: c.id, why: 'They need a coach and will take a chance on you.' });
    return out;
  }
  const better = others.filter((c) => c.rep > mine.rep + 6 && c.rep < rep * 1.15 + 18);
  if (better.length && r.chance(clamp((rep - 22) / 60, 0.05, 0.75))) for (const c of r.shuffle(better).slice(0, r.int(1, 2))) out.push({ club: c.id, why: 'They have watched your work and want you in charge.' });
  return out;
}

/** Closes the books on a season. The player reads the review, then calls nextSeason. */
export function endSeason(s: GameState, r: Rng): void {
  const o = s.office;
  const club = s.clubs[s.mine]!;
  const tables = [1, 2, 3].map((d) => divTable(s, d));
  const rank = tables[club.div - 1]!.findIndex((x) => x.club === s.mine) + 1;
  const up = rank <= MOVES && club.div > 1;
  const down = rank > 8 - MOVES && club.div < 3;
  const prize = leaguePrize(club.div, rank);
  const objectiveMet = rank <= o.objective.rank;
  pay(s, 'prize', prize);
  // Going up is expensive, so the board helps with the first summer.
  if (up) pay(s, 'other', PROMOTION_BONUS[club.div]!);
  const cupWinner = tieWinner(s.cup.rounds[4]!.ties[0]!);
  o.confidence = clamp(o.confidence + (objectiveMet ? 14 : -10 - Math.min(3, rank - o.objective.rank) * 4) + (up ? 12 : 0) + (down ? -14 : 0) + (rank === 1 ? 8 : 0), 1, 100);
  s.manager.rep = clamp(s.manager.rep + (objectiveMet ? 3 : -4) + (up ? 7 : 0) + (rank === 1 ? 5 : 0) + (down ? -6 : 0) + (4 - club.div) * 0.8, 1, 100);
  s.manager.seasons++;
  if (rank === 1) s.honours.push({ season: s.season, club: club.name, title: `${DIV_NAMES[club.div - 1]} champions` });
  else if (up) s.honours.push({ season: s.season, club: club.name, title: `Promoted to the ${DIV_NAMES[club.div - 2]}` });
  const given = awards(s, club.div);
  const squad = playersOf(s, s.mine);
  const best = [...squad].sort((a, b) => b.season.goals - a.season.goals)[0];
  if (best && best.season.goals > (s.records.seasonGoals?.n ?? 0)) s.records.seasonGoals = { name: fullName(best), n: best.season.goals, season: s.season };
  for (const p of squad) {
    if (p.club.goals > (s.records.topScorer?.n ?? 0)) s.records.topScorer = { name: fullName(p), n: p.club.goals };
    if (p.club.apps > (s.records.mostApps?.n ?? 0)) s.records.mostApps = { name: fullName(p), n: p.club.apps };
  }
  const developed = squad.map((p) => ({ name: fullName(p), from: s.startRatings[p.id] ?? ovr(p), to: ovr(p) })).filter((d) => d.to !== d.from).sort((a, b) => b.to - b.from - (a.to - a.from));
  // The board needs both a reason and a run of doubt. The first season earns some patience.
  const sacked = !objectiveMet && o.confidence < (s.manager.seasons <= 1 ? 10 : 19);
  if (sacked) {
    s.manager.sacked++;
    s.manager.rep = clamp(s.manager.rep - 8, 1, 100);
  }
  s.review = {
    season: s.season, div: club.div, rank, move: rank === 1 && club.div === 1 ? 'champion' : up ? 'up' : down ? 'down' : 'stay', objectiveMet, prize, cup: cupRun(s), awards: given,
    retired: [],
    promoted: [2, 3].flatMap((d) => tables[d - 1]!.slice(0, MOVES).map((x) => s.clubs[x.club]!.name)),
    relegated: [1, 2].flatMap((d) => tables[d - 1]!.slice(-MOVES).map((x) => s.clubs[x.club]!.name)),
    champions: tables.map((t, i) => ({ div: i + 1, club: t[0]!.club })), cupWinner, sacked, offers: jobOffers(s, sacked, r), developed: developed.length > 6 ? [...developed.slice(0, 4), ...developed.slice(-2)] : developed,
  };
  // Decided now, so the review can say goodbye properly.
  for (const p of squad) if (r.chance(retireChance(p))) s.review.retired.push({ id: p.id, name: fullName(p), legend: !!legendOf(s, p) });
  s.phase = 'review';
  news(s, `Season ${s.season}: finished ${nth(rank)} in the ${DIV_NAMES[club.div - 1]}.`, objectiveMet ? 'good' : 'bad');
}

/** Other clubs age, grow, retire and recruit back towards the level of their division. */
function refreshClub(s: GameState, c: Club, r: Rng): void {
  for (const p of playersOf(s, c.id)) {
    for (let w = 0; w < 19; w++) developWeek(p, { quality: 1.1, minutes: 40, lean: [] }, r);
    p.age++;
    if (r.chance(retireChance(p))) {
      c.squad = c.squad.filter((id) => id !== p.id);
      delete s.players[p.id];
    }
  }
  const level = levelFor(c);
  const mean = (): number => avg(playersOf(s, c.id).map((p) => ovr(p) - (p.star ? 7 : 0)));
  for (let i = 0; i < 8 && Math.abs(mean() - level) > 1.2; i++) {
    const low = mean() < level;
    const list = playersOf(s, c.id).sort((a, b) => (low ? ovr(a) - ovr(b) : ovr(b) - ovr(a)));
    const out = list.find((p) => !low || !p.star);
    if (!out) break;
    c.squad = c.squad.filter((id) => id !== out.id);
    delete s.players[out.id];
    fillSquad(s, c, level + (low ? 2 : -2), r, 2);
  }
  // A little turnover even at settled clubs.
  const weak = playersOf(s, c.id).sort((a, b) => ovr(a) - ovr(b))[0];
  if (weak && r.chance(0.6)) {
    c.squad = c.squad.filter((id) => id !== weak.id);
    delete s.players[weak.id];
  }
  fillSquad(s, c, level, r, 2 + (r.chance(0.3) ? 1 : 0));
  numberSquad(s, c);
}

/** Starts the next season, at a new club if an offer was taken. */
export function nextSeason(s: GameState, takeClub: number | null): void {
  const rv = s.review;
  if (s.phase !== 'review' || !rv) throw new Error('no season to close');
  if (rv.sacked && takeClub === null) throw new Error('a new club is needed');
  if (takeClub !== null && !rv.offers.some((o) => o.club === takeClub)) throw new Error('that club has not made an offer');
  const r = new Rng(s.rng);
  const o = s.office;
  const tables = [1, 2, 3].map((d) => divTable(s, d).map((x) => x.club));

  // Our own squad first, while the season it belongs to still stands.
  for (const p of playersOf(s, s.mine)) {
    p.age++;
    p.years--;
    if (rv.retired.some((x) => x.id === p.id)) {
      departs(s, p);
      delete s.players[p.id];
    } else if (p.years <= 0) {
      departs(s, p);
      // Out of contract, but around for a while if you change your mind.
      p.years = 0;
      p.num = 0;
      s.market.push({ player: p.id, from: null, fee: 0, weeks: 3, cold: false });
    }
  }
  for (const id of [...o.academy]) {
    const p = s.players[id];
    if (p) p.age++;
    if (!p || p.age > 20) {
      o.academy = o.academy.filter((x) => x !== id);
      delete s.players[id];
    }
  }

  // Up and down.
  for (const d of [1, 2]) {
    for (const id of tables[d - 1]!.slice(-MOVES)) s.clubs[id]!.div = (d + 1) as Club['div'];
    for (const id of tables[d]!.slice(0, MOVES)) s.clubs[id]!.div = d as Club['div'];
  }
  tables.forEach((t) => t.forEach((id, i) => {
    const c = s.clubs[id]!;
    c.rep = clamp(c.rep + (DIV_REP[c.div]! - c.rep) * 0.14 + (3.5 - i) * 0.9 + (id === rv.cupWinner ? 3 : 0), 4, 99);
  }));
  for (const c of s.clubs) if (c.id !== s.mine) refreshClub(s, c, r);
  s.market = s.market.filter((l) => s.players[l.player] && (l.from === null || s.clubs[l.from]!.squad.includes(l.player)));

  const old = s.mine;
  if (takeClub !== null) {
    for (const id of o.academy) delete s.players[id];
    const c = s.clubs[old]!;
    takeOver(s, takeClub, r);
    refreshClub(s, c, r);
    s.market = s.market.filter((l) => s.players[l.player] && l.from !== takeClub);
    s.flags = [];
    news(s, `You take over at ${s.clubs[takeClub]!.name}.`, 'good');
  } else {
    const club = s.clubs[s.mine]!;
    o.history.push({ season: s.season, balance: o.balance });
    o.wageCap = wageCapFor(club.div, o.fans, club.rep);
    if (--o.sponsor.years <= 0 || rv.move === 'up' || rv.move === 'down') o.sponsor = { name: sponsorName(r), weekly: sponsorWeekly(club.div, club.rep), bonus: 0, years: r.int(1, 3) };
    o.confidence = clamp(o.confidence * 0.7 + 58 * 0.3, 1, 100);
    o.effects = [];
    o.debtWeeks = 0;
    // A regular who outgrows the division becomes a star, with the pay to match next time.
    for (const p of playersOf(s, s.mine)) {
      if (!p.star && p.age <= 28 && ovr(p) >= DIV_LEVEL[club.div]! + 9 && p.season.apps >= 10 && playersOf(s, s.mine).filter((q) => q.star).length < STAR_MAX) {
        p.star = true;
        news(s, `${fullName(p)} is now a star of the division.`, 'good');
      }
    }
  }
  o.ledger = blankLedger();
  s.office.ledger = blankLedger();
  for (const p of Object.values(s.players)) {
    p.season = blankStats();
    p.injury = Math.max(0, p.injury - 5);
    p.ban = 0;
    p.energy = 100;
    p.form = Math.round(p.form * 0.3);
    if (!s.clubs[s.mine]!.squad.includes(p.id) && !s.office.academy.includes(p.id)) {
      p.known = Math.max(0.3, p.known - 0.15);
      p.wage = fairWage(p);
    }
  }
  // Anyone no club or list points to is gone for good, which keeps saves small.
  const live = new Set([...s.clubs.flatMap((c) => c.squad), ...s.office.academy, ...s.market.map((l) => l.player)]);
  for (const id of Object.keys(s.players)) if (!live.has(Number(id))) delete s.players[Number(id)];
  s.season++;
  s.offers = [];
  s.event = null;
  s.review = null;
  s.phase = 'week';
  startFixtures(s, r);
  refreshMarket(s, r);
  const notes: { text: string; tone: 'good' | 'bad' | 'plain' }[] = [];
  emergencyCover(s, r, notes);
  numberSquad(s, s.clubs[s.mine]!);
  s.startRatings = {};
  for (const p of playersOf(s, s.mine)) s.startRatings[p.id] = ovr(p);
  setObjective(s);
  fixLineup(s);
  s.rng = Math.floor(r.next() * 4294967296);
}
