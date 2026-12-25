import { clamp } from '../core/math';
import { Rng } from '../core/rng';
import type { Pos, TraitId } from '../match/types';
import { randomName } from './names';
import type { AttrId, Attrs, GameState, Player, StatLine } from './types';

export const ATTRS: { id: AttrId; name: string; what: string }[] = [
  { id: 'pac', name: 'Pace', what: 'Running speed, with and without the ball.' },
  { id: 'stk', name: 'Stick', what: 'Longer dodges, softer first touch, harder to tackle.' },
  { id: 'pas', name: 'Pass', what: 'Straighter passes. Better injections.' },
  { id: 'sho', name: 'Shoot', what: 'Straighter, harder shots and flicks.' },
  { id: 'tac', name: 'Tackle', what: 'Wins duels and cuts out passes.' },
  { id: 'gk', name: 'Keep', what: 'Reach and reactions in goal.' },
  { id: 'sta', name: 'Engine', what: 'Tires more slowly and recovers faster.' },
];

export const WEIGHTS: Record<Pos, Partial<Attrs>> = {
  GK: { gk: 0.78, pas: 0.08, pac: 0.06, sta: 0.08 },
  DF: { tac: 0.45, pas: 0.2, pac: 0.13, stk: 0.12, sta: 0.1 },
  MF: { pas: 0.28, stk: 0.28, tac: 0.16, sta: 0.16, pac: 0.12 },
  FW: { sho: 0.4, stk: 0.25, pac: 0.2, pas: 0.1, sta: 0.05 },
};
export function overallOf(pos: Pos, a: Attrs): number {
  let t = 0;
  for (const [k, w] of Object.entries(WEIGHTS[pos])) t += a[k as AttrId] * w!;
  return t;
}
export const ovr = (p: Player): number => Math.round(overallOf(p.pos, p.attrs));

export const TRAITS: Record<TraitId, { name: string; line: string; good: boolean }> = {
  flicker: { name: 'Flick artist', line: 'Much truer drag flicks at corners.', good: true },
  engine: { name: 'Engine', line: 'Tires at two thirds of the usual rate.', good: true },
  silk: { name: 'Silk', line: 'A longer window to slip a tackle.', good: true },
  cannon: { name: 'Cannon', line: 'Hits ten per cent harder.', good: true },
  ice: { name: 'Ice', line: 'Steadier strokes, shootouts and shots under pressure.', good: true },
  magnet: { name: 'Magnet', line: 'Traps almost anything.', good: true },
  reader: { name: 'Reader', line: 'Cuts out more passes.', good: true },
  leader: { name: 'Leader', line: 'Lifts morale after a bad result.', good: true },
  poacher: { name: 'Poacher', line: 'Deadly with tips and deflections.', good: true },
  wall: { name: 'Wall', line: 'A bigger reach in goal.', good: true },
  showman: { name: 'Crowd pleaser', line: 'Brings in fans while playing well.', good: true },
  loyal: { name: 'Loyal', line: 'Asks for less to stay.', good: true },
  glass: { name: 'Fragile', line: 'Hurt more often.', good: false },
  hothead: { name: 'Hothead', line: 'Fouls more. Sees more cards.', good: false },
  drifter: { name: 'Restless', line: 'Morale fades unless the team wins.', good: false },
};
const BY_POS: Record<Pos, TraitId[]> = {
  GK: ['wall', 'wall', 'ice', 'leader', 'loyal'],
  DF: ['reader', 'engine', 'flicker', 'leader', 'cannon', 'loyal', 'magnet'],
  MF: ['engine', 'silk', 'magnet', 'reader', 'leader', 'flicker', 'ice', 'showman', 'loyal'],
  FW: ['silk', 'cannon', 'poacher', 'ice', 'showman', 'flicker', 'magnet', 'loyal'],
};
const FLAWS: TraitId[] = ['glass', 'hothead', 'drifter'];

export const blankStats = (): StatLine => ({ apps: 0, goals: 0, assists: 0, rating: 0, cards: 0, stars: 0 });
export const fullName = (p: Player): string => `${p.first} ${p.last}`;
export const shortName = (p: Player): string => (p.last.length > 10 ? p.last.slice(0, 9) + '.' : p.last);
export const avgRating = (s: StatLine): number => (s.apps ? s.rating / s.apps : 0);

export interface GenOptions {
  level: number;
  pos: Pos;
  age?: number;
  star?: boolean;
  /** Extra room for growth. */
  promise?: number;
}

export function makePlayer(s: { nextId: number }, r: Rng, o: GenOptions): Player {
  const age = o.age ?? clamp(Math.round(r.normal(25, 4.2)), 17, 35);
  const target = clamp(o.level + (o.star ? r.range(7, 12) : 0), 20, 94);
  const attrs = {} as Attrs;
  const w = WEIGHTS[o.pos];
  for (const { id } of ATTRS) {
    const key = w[id] ?? 0;
    const base = id === 'gk' && o.pos !== 'GK' ? 8 : key > 0.1 ? target : target * 0.72;
    attrs[id] = Math.round(clamp(base + r.normal(0, key > 0.1 ? 5 : 7), 5, 97));
  }
  // Nudge to the wanted overall rating so that level means what it says.
  const off = target - overallOf(o.pos, attrs);
  for (const k of Object.keys(w) as AttrId[]) attrs[k] = Math.round(clamp(attrs[k] + off, 5, 97));
  const now = overallOf(o.pos, attrs);
  const room = age <= 18 ? r.range(6, 24) : age <= 21 ? r.range(3, 16) : age <= 24 ? r.range(1, 9) : age <= 27 ? r.range(0, 4) : 0;
  const traits: TraitId[] = [];
  if (o.star || r.chance(0.12)) traits.push(r.pick(BY_POS[o.pos]));
  if (o.star && r.chance(0.35)) {
    const t = r.pick(BY_POS[o.pos]);
    if (!traits.includes(t)) traits.push(t);
  }
  if (r.chance(o.star ? 0.22 : 0.07)) traits.push(r.pick(FLAWS));
  const p: Player = {
    id: s.nextId++, ...randomName(r), age, pos: o.pos, attrs, pot: clamp(now + room + (o.promise ?? 0), now, 97), star: !!o.star, traits,
    look: r.int(1, 1e6), num: 0, form: 0, morale: r.int(55, 75), energy: 100, injury: 0, ban: 0, wage: 0, years: r.int(1, 3),
    season: blankStats(), club: blankStats(), career: blankStats(), xp: {}, known: 0.35, knownPot: 0.15, promise: false, focus: null, listed: false, awards: 0,
  };
  p.wage = fairWage(p);
  return p;
}

const round10 = (n: number): number => Math.max(50, Math.round(n / 10) * 10);
/** Weekly pay a player of this level expects. */
export function fairWage(p: Player): number {
  const base = 210 * Math.exp((ovr(p) - 45) * 0.058);
  return round10(base * (p.star ? 1.45 : 1) * (p.age <= 20 ? 0.7 : 1) * (p.traits.includes('loyal') ? 0.88 : 1));
}
/** Transfer value. Youth and room to grow add to it; a contract about to end takes away. */
export function valueOf(p: Player): number {
  const o = ovr(p);
  const base = 9500 * Math.exp((o - 45) * 0.066);
  const age = p.age <= 21 ? 1.35 : p.age <= 26 ? 1.2 : p.age <= 29 ? 1 : p.age <= 31 ? 0.65 : p.age <= 33 ? 0.35 : 0.15;
  const room = 1 + Math.max(0, p.pot - o) * 0.035;
  const years = p.years <= 1 ? 0.65 : p.years === 2 ? 0.9 : 1;
  return Math.max(500, Math.round((base * age * room * years * (p.star ? 1.5 : 1)) / 500) * 500);
}

// ---- what the player is allowed to know -------------------------------------------------------

const bias = (p: Player, salt: number): number => new Rng(p.id * 7919 + salt).range(-1, 1);
export function seenOvr(p: Player): { lo: number; hi: number } {
  const w = (1 - p.known) * 9;
  const mid = ovr(p) + bias(p, 1) * w * 0.7;
  return { lo: Math.max(1, Math.round(mid - w)), hi: Math.min(99, Math.round(mid + w)) };
}
export function seenPot(p: Player): { lo: number; hi: number } {
  const w = (1 - p.knownPot) * 13;
  const mid = p.pot + bias(p, 2) * w * 0.7;
  const floor = seenOvr(p).lo;
  return { lo: Math.max(floor, Math.round(mid - w)), hi: Math.max(floor, Math.min(99, Math.round(mid + w))) };
}
export const rangeText = (x: { lo: number; hi: number }): string => (x.lo === x.hi ? String(x.lo) : `${x.lo}–${x.hi}`);

// ---- growth and decline -----------------------------------------------------------------------

/** How quickly someone this age improves. Zero from thirty. */
export const growthAt = (age: number): number => (age <= 19 ? 1.35 : age <= 22 ? 1.1 : age <= 25 ? 0.75 : age <= 28 ? 0.4 : age <= 29 ? 0.2 : 0);
export const declineAt = (age: number): number => (age < 30 ? 0 : 0.035 + (age - 30) * 0.028);

export function addXp(p: Player, k: AttrId, amount: number): number {
  const v = (p.xp[k] ?? 0) + amount;
  const step = Math.trunc(v);
  p.xp[k] = v - step;
  if (!step) return 0;
  const before = p.attrs[k];
  p.attrs[k] = clamp(before + step, 5, 97);
  return p.attrs[k] - before;
}

export interface GrowthInput {
  /** 1 is a normal week with a normal training ground. */
  quality: number;
  minutes: number;
  lean: AttrId[];
}
/** One week of training. Returns the attributes that went up. */
export function developWeek(p: Player, g: GrowthInput, r: Rng): AttrId[] {
  const gains: AttrId[] = [];
  const o = overallOf(p.pos, p.attrs);
  const w = WEIGHTS[p.pos];
  const room = p.pot - o;
  if (room > 0 && p.injury === 0) {
    const pace = growthAt(p.age) * clamp(room / 12, 0.15, 1.2) * g.quality * (0.65 + 0.55 * clamp(g.minutes / 45, 0, 1)) * (0.8 + p.morale / 250) * (p.star ? 1.15 : 1);
    // Two attributes each week: one the position needs, one the coach asked for.
    const keys = Object.keys(w) as AttrId[];
    const main = r.weighted(keys, (k) => w[k]!);
    const lean = p.focus && (p.pos === 'GK' || p.focus !== 'gk') ? p.focus : g.lean.length ? r.pick(g.lean) : main;
    const extra = lean === 'gk' && p.pos !== 'GK' ? main : lean;
    if (addXp(p, main, pace * 0.3) > 0) gains.push(main);
    if (addXp(p, extra, pace * (p.focus ? 0.26 : 0.18)) > 0) gains.push(extra);
  }
  const d = declineAt(p.age);
  if (d > 0) {
    addXp(p, 'pac', -d * r.range(0.8, 1.6));
    addXp(p, 'sta', -d * r.range(0.5, 1.2));
    if (p.age >= 32) addXp(p, r.pick(Object.keys(w) as AttrId[]), -d * 0.9);
  }
  return gains;
}

export function retireChance(p: Player): number {
  const a = p.age - (p.pos === 'GK' ? 3 : 0);
  return a < 32 ? 0 : a >= 38 ? 1 : (a - 31) * 0.14 + (p.injury > 4 ? 0.2 : 0);
}
export const playersOf = (s: GameState, clubId: number): Player[] =>
  (s.clubs[clubId]?.squad ?? []).map((id) => s.players[id]).filter((p): p is Player => !!p);
