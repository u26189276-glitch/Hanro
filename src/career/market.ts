import { clamp } from '../core/math';
import { Rng } from '../core/rng';
import type { Pos } from '../match/types';
import { money, pay, wageBill } from './economy';
import { fixLineup, SQUAD_MAX, SQUAD_MIN, STAR_MAX } from './lineup';
import { randomName } from './names';
import { fairWage, fullName, makePlayer, ovr, playersOf, valueOf } from './players';
import type { Coach, GameState, Legend, Listing, Player, StaffRole } from './types';

const LEVEL = [0, 70, 58, 46];
const POSITIONS: Pos[] = ['GK', 'DF', 'DF', 'MF', 'MF', 'FW', 'FW'];

// ---- coaching staff ---------------------------------------------------------------------------

export const STAFF: Record<StaffRole, { name: string; what: (l: number) => string }> = {
  attack: { name: 'Attack coach', what: (l) => `Forwards and midfielders grow ${l * 7}% faster` },
  defence: { name: 'Defence coach', what: (l) => `Defenders and goalkeepers grow ${l * 7}% faster` },
  physio: { name: 'Physio', what: (l) => `+${l * 2} energy a week, ${l * 8}% fewer injuries` },
  scout: { name: 'Chief scout', what: (l) => `${1 + l} reports a week, sharper estimates` },
  setpiece: { name: 'Corner coach', what: (l) => `Corners ${l * 3}% easier to time and truer` },
};
export const staffWage = (level: number): number => 120 + level * level * 65;
export function makeCoach(r: Rng, role: StaffRole, level: number): Coach {
  const n = randomName(r);
  return { role, name: `${n.first} ${n.last}`, level, wage: staffWage(level), look: r.int(1, 1e6) };
}
export function hire(s: GameState, c: Coach): string | null {
  const o = s.office;
  const old = o.staff[c.role];
  // Leaving early costs four weeks' pay.
  const fee = old ? old.wage * 4 : 0;
  if (o.balance < fee) return `You need ${money(fee)} to release ${old!.name}.`;
  if (fee) pay(s, 'staff', -fee);
  o.staff[c.role] = c;
  o.candidates = o.candidates.filter((x) => x !== c);
  return null;
}
export function release(s: GameState, role: StaffRole): void {
  const old = s.office.staff[role];
  if (!old) return;
  pay(s, 'staff', -old.wage * 4);
  delete s.office.staff[role];
}

// ---- listings ---------------------------------------------------------------------------------

export function refreshMarket(s: GameState, r: Rng): void {
  const keep: Listing[] = [];
  for (const l of s.market) {
    l.weeks--;
    l.cold = false;
    const p = s.players[l.player];
    if (!p) continue;
    if (l.weeks > 0) keep.push(l);
    else if (l.from === null) delete s.players[l.player];
  }
  s.market = keep;
  const mine = s.clubs[s.mine]!;
  const base = LEVEL[mine.div]!;
  const listed = new Set(keep.map((l) => l.player));
  // Players at other clubs who might be prised away.
  const pool = s.clubs.filter((c) => c.id !== s.mine && Math.abs(c.div - mine.div) <= 1).flatMap((c) => playersOf(s, c.id).map((p) => ({ p, c })))
    .filter(({ p, c }) => !listed.has(p.id) && Math.abs(ovr(p) - base) < 15 && (c.div >= mine.div || ovr(p) < base + 9));
  let guard = 0;
  while (keep.filter((l) => l.from !== null).length < 8 && pool.length && guard++ < 60) {
    const { p, c } = r.pick(pool);
    if (listed.has(p.id)) continue;
    listed.add(p.id);
    const fee = Math.round((valueOf(p) * r.range(0.95, 1.4) * (p.star ? 1.15 : 1)) / 500) * 500;
    keep.push({ player: p.id, from: c.id, fee, weeks: r.int(2, 5), cold: false });
  }
  while (keep.filter((l) => l.from === null).length < 5) {
    const star = r.chance(0.1);
    const p = makePlayer(s, r, { pos: r.pick(POSITIONS), level: base + r.normal(-3, 4), age: r.chance(0.55) ? r.int(27, 34) : r.int(18, 26), star });
    p.years = 0;
    s.players[p.id] = p;
    keep.push({ player: p.id, from: null, fee: 0, weeks: r.int(2, 4), cold: false });
  }
  if (s.week % 4 === 0 || !s.office.candidates.length) {
    const roles: StaffRole[] = ['attack', 'defence', 'physio', 'scout', 'setpiece'];
    s.office.candidates = roles.map((role) => makeCoach(r, role, clamp((s.office.staff[role]?.level ?? 0) + r.int(0, 1) + (r.chance(0.3) ? 1 : 0), 1, 5)));
  }
}

// ---- contracts --------------------------------------------------------------------------------

export interface Terms {
  wage: number;
  years: number;
  promise: boolean;
}
/** The wage this player has in mind, before any promise. */
export function demand(s: GameState, p: Player, renewing: boolean): number {
  const mine = s.clubs[s.mine]!;
  const step = LEVEL[mine.div]! - ovr(p);
  // Good players want more to drop a level. Unhappy ones want more to stay.
  const pull = 1 + clamp(-step - 6, 0, 20) * 0.022 + (renewing ? clamp(60 - p.morale, -20, 40) * 0.004 : 0.04) - clamp(s.manager.rep - 40, 0, 50) * 0.0015;
  return Math.max(50, Math.round((fairWage(p) * pull) / 10) * 10);
}
/** Chance from 0 to 1 that they sign. */
export function acceptChance(s: GameState, p: Player, t: Terms, renewing: boolean): number {
  const want = demand(s, p, renewing);
  const years = p.age >= 31 ? (t.years - 1) * 0.05 : p.age <= 23 && p.star ? -(t.years - 2) * 0.07 : 0;
  const x = t.wage / want + (t.promise ? 0.09 : 0) + years + (p.traits.includes('loyal') && renewing ? 0.06 : 0);
  return clamp((x - 0.82) / 0.2, 0, 1);
}
export const chanceWord = (c: number): string => (c >= 0.98 ? 'Ready to sign' : c >= 0.7 ? 'Likely' : c >= 0.35 ? 'Could go either way' : c > 0.05 ? 'Unlikely' : 'No chance');

export function canAfford(s: GameState, p: Player, wage: number, fee: number, renewing: boolean): string | null {
  const club = s.clubs[s.mine]!;
  if (!renewing && club.squad.length >= SQUAD_MAX) return `The squad is full at ${SQUAD_MAX}. Sell or release someone first.`;
  if (!renewing && p.star && playersOf(s, s.mine).filter((q) => q.star).length >= STAR_MAX) return `League rules allow ${STAR_MAX} stars. You have ${STAR_MAX}.`;
  const bill = wageBill(s) - (renewing ? p.wage : 0) + wage;
  // A renewal that does not raise the bill is always allowed.
  if (bill > s.office.wageCap && !(renewing && wage <= p.wage)) return `That takes wages to ${money(bill)} a week. The board allows ${money(s.office.wageCap)}.`;
  if (s.office.balance < fee) return `You need ${money(fee)}. The club has ${money(s.office.balance)}.`;
  return null;
}

/** Puts an offer to a player. Returns the reply. */
export function negotiate(s: GameState, p: Player, t: Terms, renewing: boolean, r: Rng): { ok: boolean; reply: string } {
  const c = acceptChance(s, p, t, renewing);
  if (r.chance(c)) {
    p.wage = t.wage;
    p.years = t.years + (renewing ? 1 : 0);
    p.promise = t.promise;
    p.morale = clamp(p.morale + 6, 0, 100);
    return { ok: true, reply: r.pick(['Where do I sign?', 'Good. Let us get to work.', 'That will do nicely.']) };
  }
  if (renewing) p.morale = clamp(p.morale - 4, 0, 100);
  return { ok: false, reply: c > 0.35 ? 'Close, but not quite.' : t.promise ? 'The place is nice. The pay is not.' : 'I am worth more than that.' };
}

// ---- moves ------------------------------------------------------------------------------------

/** Bids below the asking price may be refused, and the club will not talk again that week. */
export function bid(l: Listing, share: number, r: Rng): boolean {
  if (l.cold) return false;
  const ok = share >= 1 || r.chance(clamp(1 - (1 - share) * 3.6, 0, 1));
  if (!ok) l.cold = true;
  return ok;
}
export function completeSigning(s: GameState, l: Listing, fee: number): void {
  const p = s.players[l.player]!;
  if (l.from !== null) {
    const seller = s.clubs[l.from]!;
    // They bring in someone nearly as good, so that no club runs short, however many you buy.
    const r = new Rng((s.rng ^ Math.imul(p.id, 2654435761)) >>> 0);
    const cover = makePlayer(s, r, { pos: p.pos, level: ovr(p) - 3, star: false });
    cover.num = p.num;
    s.players[cover.id] = cover;
    seller.squad = seller.squad.map((id) => (id === p.id ? cover.id : id));
    pay(s, 'transfers', -fee);
    if (!s.records.buy || fee > s.records.buy.n) s.records.buy = { name: fullName(p), n: fee };
  }
  joinUs(s, p);
  s.market = s.market.filter((x) => x !== l);
  news(s, `${fullName(p)} signs${fee ? ` for ${money(fee)}` : ' on a free'}.`, 'good');
}
export function joinUs(s: GameState, p: Player): void {
  const club = s.clubs[s.mine]!;
  club.squad.push(p.id);
  p.known = 1;
  p.knownPot = Math.max(p.knownPot, 0.45);
  p.club = { apps: 0, goals: 0, assists: 0, rating: 0, cards: 0, stars: 0 };
  p.listed = false;
  p.focus = null;
  const used = new Set(playersOf(s, s.mine).filter((q) => q !== p).map((q) => q.num));
  let n = p.pos === 'GK' ? 1 : p.pos === 'DF' ? 2 : p.pos === 'MF' ? 6 : 9;
  while (used.has(n)) n++;
  p.num = n;
  fixLineup(s);
}
export const canLeave = (s: GameState): string | null =>
  s.clubs[s.mine]!.squad.length <= SQUAD_MIN ? `You need at least ${SQUAD_MIN} players.` : null;

/** Long servants and prize winners are remembered. */
export function legendOf(s: GameState, p: Player): Legend | null {
  const c = p.club;
  const score = c.apps + c.goals * 1.6 + c.stars * 3 + p.awards * 25;
  if (score < 90 || c.apps < 30) return null;
  const club = s.clubs[s.mine]!;
  return { name: fullName(p), pos: p.pos, look: p.look, club: club.name, kit: { ...club.kit }, apps: c.apps, goals: c.goals, awards: p.awards, season: s.season };
}
export function departs(s: GameState, p: Player): boolean {
  const l = legendOf(s, p);
  if (l) s.legends.push(l);
  const club = s.clubs[s.mine]!;
  club.squad = club.squad.filter((id) => id !== p.id);
  s.office.academy = s.office.academy.filter((id) => id !== p.id);
  s.offers = s.offers.filter((o) => o.player !== p.id);
  if (s.event?.who.includes(p.id)) s.event = null;
  return !!l;
}
export function sell(s: GameState, playerId: number, toClub: number, fee: number): void {
  const p = s.players[playerId]!;
  departs(s, p);
  const buyer = s.clubs[toClub]!;
  buyer.squad.push(p.id);
  // The buying club lets its weakest player in that position go.
  const same = playersOf(s, toClub).filter((q) => q.pos === p.pos && q !== p).sort((a, b) => ovr(a) - ovr(b));
  if (same.length > 3 || (p.pos === 'GK' && same.length > 1)) {
    const out = same[0]!;
    buyer.squad = buyer.squad.filter((id) => id !== out.id);
    s.market = s.market.filter((l) => l.player !== out.id);
    delete s.players[out.id];
  }
  p.listed = false;
  p.promise = false;
  p.years = 3;
  p.num = 0;
  pay(s, 'sales', fee);
  if (!s.records.sale || fee > s.records.sale.n) s.records.sale = { name: fullName(p), n: fee };
  news(s, `${fullName(p)} joins ${buyer.name} for ${money(fee)}.`, 'plain');
  fixLineup(s);
}
export function releasePlayer(s: GameState, p: Player): void {
  // Paying up the contract costs a quarter of what is left.
  pay(s, 'wages', -severance(p));
  departs(s, p);
  delete s.players[p.id];
  news(s, `${fullName(p)} leaves by agreement.`, 'plain');
  fixLineup(s);
}
export const severance = (p: Player): number => Math.round(p.wage * Math.max(1, p.years) * 19 * 0.25);

export function makeOffers(s: GameState, r: Rng): void {
  s.offers = s.offers.filter((o) => --o.weeks > 0 && s.players[o.player]);
  const mine = s.clubs[s.mine]!;
  for (const p of playersOf(s, s.mine)) {
    if (s.offers.some((o) => o.player === p.id)) continue;
    const chance = p.listed ? 0.42 : p.star ? 0.022 : 0.006;
    if (!r.chance(chance)) continue;
    const o = ovr(p);
    const buyers = s.clubs.filter((c) => c.id !== s.mine && Math.abs(LEVEL[c.div]! - o) < 13 && (p.listed || c.div <= mine.div));
    if (!buyers.length) continue;
    const k = p.listed ? r.range(0.7, 1.05) : r.range(1.1, 1.6);
    s.offers.push({ player: p.id, from: r.pick(buyers).id, fee: Math.round((valueOf(p) * k) / 500) * 500, weeks: 3 });
  }
}

// ---- scouting ---------------------------------------------------------------------------------

export const scoutsPerWeek = (s: GameState): number => 1 + (s.office.staff.scout?.level ?? 0);
export function scout(s: GameState, p: Player): boolean {
  if (s.office.scoutsLeft <= 0 || (p.known >= 0.97 && p.knownPot >= 0.92)) return false;
  s.office.scoutsLeft--;
  const l = s.office.staff.scout?.level ?? 0;
  p.known = Math.min(1, p.known + 0.3 + l * 0.06);
  // Nobody can be sure how good a teenager will become.
  p.knownPot = Math.min(p.age <= 18 ? 0.8 : 0.95, p.knownPot + 0.2 + l * 0.05);
  return true;
}

export function news(s: GameState, text: string, tone: 'good' | 'bad' | 'plain' = 'plain'): void {
  s.news.unshift({ week: s.week, season: s.season, text, tone });
  if (s.news.length > 40) s.news.length = 40;
}
