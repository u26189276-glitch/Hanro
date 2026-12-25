import type { Kit, Pos, Stance, Tempo, TraitId } from '../match/types';

export type AttrId = 'pac' | 'stk' | 'pas' | 'sho' | 'tac' | 'gk' | 'sta';
export type Attrs = Record<AttrId, number>;

export interface StatLine {
  apps: number;
  goals: number;
  assists: number;
  /** Sum of match ratings, for averages. */
  rating: number;
  cards: number;
  stars: number;
}
export interface Player {
  id: number;
  first: string;
  last: string;
  age: number;
  pos: Pos;
  attrs: Attrs;
  /** True ceiling for the overall rating. The player only ever sees an estimate. */
  pot: number;
  star: boolean;
  traits: TraitId[];
  look: number;
  num: number;
  /** -10 to 10. */
  form: number;
  /** 0 to 100. */
  morale: number;
  /** 0 to 100. */
  energy: number;
  /** Weeks until fit. */
  injury: number;
  /** Matches still to sit out. */
  ban: number;
  wage: number;
  /** Seasons left, counting this one. */
  years: number;
  season: StatLine;
  /** Totals for the current club only. */
  club: StatLine;
  career: StatLine;
  /** Fractions of a point towards each attribute. */
  xp: Partial<Attrs>;
  /** How well we know their level and ceiling, 0 to 1. */
  known: number;
  knownPot: number;
  /** Promised a regular place. */
  promise: boolean;
  /** Personal training target. */
  focus: AttrId | null;
  listed: boolean;
  awards: number;
}

export interface Club {
  id: number;
  name: string;
  short: string;
  town: string;
  kit: Kit;
  badge: { shape: number; icon: number; main: string; accent: string };
  /** 1 is the top division. */
  div: 1 | 2 | 3;
  /** 0 to 100. Slow to change. */
  rep: number;
  squad: number[];
  formation: string;
  stance: Stance;
  tempo: Tempo;
}

export type StaffRole = 'attack' | 'defence' | 'physio' | 'scout' | 'setpiece';
export interface Coach {
  role: StaffRole;
  name: string;
  level: number;
  wage: number;
  look: number;
}
export type FacilityId = 'training' | 'medical' | 'academy' | 'stadium';
export type TrainFocus = 'attack' | 'defence' | 'fitness' | 'setpiece' | 'rest';

export type Role = 'injector' | 'trapper' | 'flicker' | 'stroke';
export interface Lineup {
  /** Goalkeeper first, then in formation order. */
  xi: number[];
  bench: number[];
  injector: number;
  trapper: number;
  flicker: number;
  stroke: number;
  /** Players picked for set pieces by hand. The rest follow the best attributes. */
  chosen?: Partial<Record<Role, number>>;
}

export type Ledger = Record<'gate' | 'sponsor' | 'prize' | 'sales' | 'other' | 'wages' | 'staff' | 'upkeep' | 'transfers' | 'building', number>;

export interface Office {
  balance: number;
  fans: number;
  ticket: 'low' | 'fair' | 'high';
  facilities: Record<FacilityId, number>;
  staff: Partial<Record<StaffRole, Coach>>;
  candidates: Coach[];
  sponsor: { name: string; weekly: number; bonus: number; years: number };
  ledger: Ledger;
  history: { season: number; balance: number }[];
  training: TrainFocus;
  academy: number[];
  scoutsLeft: number;
  lineup: Lineup;
  auto: boolean;
  /** Weekly wage limit set by the board. */
  wageCap: number;
  debtWeeks: number;
  objective: { rank: number; text: string };
  confidence: number;
  /** Lasting effects from choices: each ends after some weeks. */
  effects: { kind: 'corner' | 'growth' | 'gate' | 'energy' | 'injury'; amount: number; weeks: number; note: string }[];
}

export interface Fixture {
  home: number;
  away: number;
  hs?: number;
  as?: number;
  /** Shootout winner, if there was one. */
  so?: number;
}
export interface Slot {
  type: 'league' | 'cup';
  round: number;
}
export interface Row {
  club: number;
  p: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
}
export interface CupRound {
  name: string;
  ties: Fixture[];
  byes: number[];
}
export interface Listing {
  player: number;
  /** Null for a free agent. */
  from: number | null;
  fee: number;
  weeks: number;
  /** Refused once already this week. */
  cold: boolean;
}
export interface Offer {
  player: number;
  from: number;
  fee: number;
  weeks: number;
}
export interface News {
  week: number;
  season: number;
  text: string;
  tone: 'good' | 'bad' | 'plain';
}
export interface Honour {
  season: number;
  club: string;
  title: string;
}
export interface Legend {
  name: string;
  pos: Pos;
  look: number;
  club: string;
  kit: Kit;
  apps: number;
  goals: number;
  awards: number;
  season: number;
}
export interface Records {
  bigWin: { text: string; margin: number } | null;
  bigLoss: { text: string; margin: number } | null;
  seasonGoals: { name: string; n: number; season: number } | null;
  topScorer: { name: string; n: number } | null;
  mostApps: { name: string; n: number } | null;
  sale: { name: string; n: number } | null;
  buy: { name: string; n: number } | null;
  crowd: { n: number; text: string } | null;
  streak: number;
}
export interface EventState {
  id: string;
  /** Players the text talks about. */
  who: number[];
  /** A number the text may use, such as a sum of money. */
  n: number;
}
export interface JobOffer {
  club: number;
  why: string;
}
export interface Review {
  season: number;
  div: number;
  rank: number;
  move: 'up' | 'down' | 'stay' | 'champion';
  objectiveMet: boolean;
  prize: number;
  cup: string;
  awards: { title: string; name: string; club: string; ours: boolean; look: number; kit: Kit }[];
  retired: { id: number; name: string; legend: boolean }[];
  promoted: string[];
  relegated: string[];
  champions: { div: number; club: number }[];
  cupWinner: number;
  sacked: boolean;
  offers: JobOffer[];
  developed: { name: string; from: number; to: number }[];
}

export interface GameState {
  v: number;
  rng: number;
  id: string;
  savedAt: number;
  manager: { name: string; look: number; rep: number; w: number; d: number; l: number; seasons: number; sacked: number };
  mine: number;
  office: Office;
  clubs: Club[];
  players: Record<number, Player>;
  nextId: number;
  season: number;
  week: number;
  calendar: Slot[];
  /** league[div - 1][round] is that round's fixtures. */
  league: Fixture[][][];
  cup: { rounds: CupRound[]; alive: number[] };
  market: Listing[];
  offers: Offer[];
  news: News[];
  event: EventState | null;
  recentEvents: string[];
  flags: string[];
  honours: Honour[];
  legends: Legend[];
  records: Records;
  streak: number;
  /** Difficulty that follows results, 0 to 1. */
  adaptive: number;
  phase: 'week' | 'review';
  review: Review | null;
  tutorialDone: boolean;
  /** Ratings at the start of the season, for the review. */
  startRatings: Record<number, number>;
  /** Weekly objectives and other running totals. */
  tally: { corners: number; cornerGoals: number; saves: number };
}
