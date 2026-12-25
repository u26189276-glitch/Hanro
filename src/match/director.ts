import { clamp, lerp } from '../core/math';
import { Rng } from '../core/rng';
import { Commentator } from './commentary';
import type { CornerDefence, CornerSetup, SaveSetup, ShotSetup, TackleOutcome, TackleSetup } from './duels';
import type { Card, LiveOptions, LiveResult, LiveSim } from './live';
import { LENGTH } from './pitch';
import { expectedGoals, pickScorer, strengthOf } from './strength';
import { tuningFor } from './tuning';
import type { MatchPlayer, Side, Stance, TeamSheet, Tempo } from './types';
import { FORMATIONS } from './types';

export const QUARTER = 900;

export interface MatchSetup {
  us: TeamSheet;
  them: TeamSheet;
  home: boolean;
  knockout: boolean;
  level: number;
  seed: number;
  /** Extra match seconds per second of play: 1 is normal, lower gives longer matches. */
  pace: number;
  /** How often the player is handed a defensive moment. */
  moments: 'few' | 'normal' | 'many';
  autoSubs: boolean;
  tutorial?: boolean;
  title: string;
}

export interface GoalRecord {
  side: Side;
  id: number;
  name: string;
  assist: number | null;
  min: number;
  type: 'field' | 'corner' | 'stroke';
}
export interface CardRecord {
  side: Side;
  id: number;
  name: string;
  card: Card;
  min: number;
}
export interface SideStats {
  shots: number;
  onTarget: number;
  corners: number;
  cornerGoals: number;
  entries: number;
  possession: number;
}
export interface MatchResult {
  us: number;
  them: number;
  shootout: { us: number; them: number } | null;
  goals: GoalRecord[];
  cards: CardRecord[];
  stats: [SideStats, SideStats];
  ratings: { id: number; rating: number }[];
  /** Everyone who got on the pitch, with minutes. */
  minutes: { id: number; min: number; energy: number }[];
  injured: number[];
  saves: number;
  tacklesWon: number;
  star: number;
  simulated: boolean;
}

export interface OppLine {
  text: string;
  /** Where the ball is, 0 is our goal line. */
  x: number;
  y: number;
  tone: 'plain' | 'danger' | 'good' | 'bad';
}

export type Phase =
  | { kind: 'intro' }
  | { kind: 'drive'; live: LiveOptions; caption: string }
  | { kind: 'opp'; lines: OppLine[] }
  | { kind: 'tackle'; setup: TackleSetup }
  | { kind: 'save'; setup: SaveSetup }
  | { kind: 'corner'; setup: CornerSetup }
  | { kind: 'stroke'; setup: ShotSetup }
  | { kind: 'break'; quarter: number }
  | { kind: 'shootout'; us: boolean[]; them: boolean[]; live: LiveOptions | null }
  | { kind: 'end' };

type After = 'open' | 'corner' | 'stroke';

/** Runs a match as a list of phases. It never waits, draws or reads input. */
export class Director {
  readonly rng: Rng;
  phase: Phase = { kind: 'intro' };
  quarter = 1;
  clock = QUARTER;
  score: [number, number] = [0, 0];
  goals: GoalRecord[] = [];
  cards: CardRecord[] = [];
  /** Players off the pitch, and the match second at which they may return. */
  off: { side: Side; id: number; until: number }[] = [];
  stats: [SideStats, SideStats];
  so: { us: boolean[]; them: boolean[] } | null = null;
  feed: string[] = [];
  autoSubs: boolean;
  saves = 0;
  tacklesWon = 0;
  drives = 0;
  private voice: Commentator;
  private points = new Map<number, number>();
  private mins = new Map<number, number>();
  private nextX = 45.7;
  private nextRestart: LiveOptions['restart'] = 'centre';
  private caption = '';
  private oppNext: null | { kind: 'tackle' | 'save' | 'corner' | 'stroke' | 'shot'; shooter: MatchPlayer; from: After } = null;
  private usBall: boolean;
  private momentsLeft: number;
  private held = [0, 0];

  constructor(readonly m: MatchSetup) {
    this.rng = new Rng(m.seed);
    this.voice = new Commentator(this.rng);
    const blank = (): SideStats => ({ shots: 0, onTarget: 0, corners: 0, cornerGoals: 0, entries: 0, possession: 0 });
    this.stats = [blank(), blank()];
    this.usBall = m.tutorial ? true : this.rng.chance(0.5);
    this.autoSubs = m.autoSubs;
    this.momentsLeft = m.moments === 'few' ? 2 : m.moments === 'many' ? 7 : 4;
    this.caption = 'Centre pass';
  }

  // ---- facts ----------------------------------------------------------------------------------

  get elapsed(): number {
    return this.quarter * QUARTER - this.clock;
  }
  get minute(): number {
    return clamp(Math.ceil(this.elapsed / 60), 1, 60);
  }
  sheet(side: Side): TeamSheet {
    return side === 0 ? this.m.us : this.m.them;
  }
  onPitch(side: Side): MatchPlayer[] {
    return this.sheet(side).players.filter((p) => !this.off.some((o) => o.side === side && o.id === p.id));
  }
  short(side: Side): number {
    return this.off.filter((o) => o.side === side).length;
  }
  private player(side: Side, id: number): MatchPlayer {
    const s = this.sheet(side);
    return [...s.players, ...s.bench].find((p) => p.id === id) ?? s.players[1]!;
  }
  private special(side: Side, id: number, best: (p: MatchPlayer) => number): MatchPlayer {
    const on = this.onPitch(side).filter((p) => p.pos !== 'GK');
    return on.find((p) => p.id === id) ?? on.reduce((a, b) => (best(b) > best(a) ? b : a));
  }
  private credit(id: number, n: number): void {
    this.points.set(id, (this.points.get(id) ?? 0) + n);
  }

  // ---- time -----------------------------------------------------------------------------------

  private spend(seconds: number, holder: Side): void {
    const s = Math.min(seconds, this.clock);
    this.clock -= s;
    this.held[holder] = (this.held[holder] ?? 0) + s;
    for (const side of [0, 1] as Side[]) {
      for (const p of this.onPitch(side)) {
        this.mins.set(p.id, (this.mins.get(p.id) ?? 0) + s / 60);
        const tired = lerp(0.000135, 0.00006, clamp((p.sta - 25) / 70, 0, 1)) * (p.traits.includes('engine') ? 0.6 : 1);
        const work = side === 0 && this.m.us.stance === 'press' ? 1.45 : 1;
        p.energy = clamp(p.energy - s * tired * work, 0.05, 1);
      }
    }
    const now = this.elapsed;
    this.off = this.off.filter((o) => o.until > now);
  }

  // ---- flow -----------------------------------------------------------------------------------

  /** Leave the intro, a quarter break or the shootout intro. */
  proceed(): void {
    if (this.phase.kind === 'intro') this.next();
    else if (this.phase.kind === 'break') {
      this.quarter++;
      this.clock = QUARTER;
      this.usBall = this.quarter % 2 === 0 ? !this.usBall : this.usBall;
      this.nextX = 45.7;
      this.nextRestart = 'centre';
      this.caption = 'Centre pass';
      this.next();
    } else if (this.phase.kind === 'shootout') this.nextShootout();
  }

  private next(): void {
    if (this.clock <= 0) {
      if (this.quarter < 4) {
        this.endQuarter();
        return;
      }
      if (this.m.knockout && this.score[0] === this.score[1]) {
        this.so = { us: [], them: [] };
        this.phase = { kind: 'shootout', us: [], them: [], live: null };
        return;
      }
      this.phase = { kind: 'end' };
      return;
    }
    if (this.usBall) this.startDrive();
    else this.startOpp();
  }

  private endQuarter(): void {
    for (const side of [0, 1] as Side[]) {
      const s = this.sheet(side);
      for (const p of s.players) p.energy = clamp(p.energy + 0.05, 0, 1);
      for (const p of s.bench) p.energy = clamp(p.energy + 0.16, 0, 1);
      if (side === 1 || this.autoSubs) this.rotate(side);
    }
    this.phase = { kind: 'break', quarter: this.quarter };
  }

  /** Swap tired players for fresher ones of the same position when that makes the team better. */
  rotate(side: Side): string[] {
    const s = this.sheet(side);
    const done: string[] = [];
    for (let i = 1; i < s.players.length; i++) {
      const p = s.players[i]!;
      if (p.energy > 0.72 || this.off.some((o) => o.id === p.id)) continue;
      const now = (q: MatchPlayer): number => q.ovr * (0.72 + 0.28 * q.energy);
      let best = -1;
      for (let j = 0; j < s.bench.length; j++) {
        const q = s.bench[j]!;
        if (q.pos !== p.pos || this.off.some((o) => o.id === q.id)) continue;
        if (now(q) > now(p) && (best < 0 || now(q) > now(s.bench[best]!))) best = j;
      }
      if (best >= 0) {
        done.push(`${s.bench[best]!.short} for ${p.short}`);
        this.swap(side, i, best);
      }
    }
    return done;
  }
  swap(side: Side, on: number, bench: number): void {
    const s = this.sheet(side);
    [s.players[on], s.bench[bench]] = [s.bench[bench]!, s.players[on]!];
  }
  setTactics(t: { stance?: Stance; tempo?: Tempo }): void {
    Object.assign(this.m.us, t);
  }

  // ---- our attack -----------------------------------------------------------------------------

  private startDrive(): void {
    const tempo = this.m.us.tempo;
    const rate = 27 * this.m.pace * (tempo === 'patient' ? 1.2 : tempo === 'direct' ? 0.92 : 1);
    this.drives++;
    this.phase = {
      kind: 'drive',
      caption: this.caption,
      live: {
        attack: { ...this.m.us, players: this.onPitch(0) },
        defence: { ...this.m.them, players: this.onPitch(1) },
        startX: this.nextX, restart: this.nextRestart, level: this.m.level, seed: this.rng.int(1, 2 ** 31),
        clock: this.clock, clockRate: rate, defStance: this.m.them.stance,
        tutorial: !!this.m.tutorial && this.drives === 1,
      },
    };
  }

  driveDone(sim: LiveSim): void {
    const r = sim.result as LiveResult;
    this.spend(this.clock - Math.max(0, sim.clock), 0);
    this.absorb(sim);
    this.usBall = false;
    if (r.kind === 'goal') {
      this.goal(0, r.scorer!, r.assist ?? null, 'field');
      this.usBall = false;
    } else if (r.kind === 'corner') return this.ourCorner();
    else if (r.kind === 'stroke') return this.ourStroke();
    else if (r.why === 'intercepted' || r.why === 'tackled' || r.why === 'loose') this.oppStart = LENGTH - r.x;
    else this.oppStart = 15;
    this.next();
  }
  private oppStart = 45;

  private absorb(sim: LiveSim): void {
    const st = sim.stats;
    this.stats[0].shots += st.shots;
    this.stats[0].onTarget += st.onTarget;
    this.stats[0].entries += st.entries;
    for (const a of sim.actors) {
      if (a.side === 0) this.credit(a.p.id, 0.02);
    }
  }

  /** The view calls this as cards happen so the scoreboard is right at once; the bot calls it afterwards. */
  card(side: Side, id: number, card: Card, clock = this.clock): void {
    const p = this.player(side, id);
    // During one of our attacks the live clock runs ahead of ours, which only moves when the attack ends.
    const at = this.elapsed + Math.max(0, this.clock - Math.max(0, clock));
    this.cards.push({ side, id, name: p.short, card, min: clamp(Math.ceil(at / 60), 1, 60) });
    const len = card === 'green' ? 120 : card === 'yellow' ? 300 : 1e9;
    if (this.off.some((o) => o.id === id)) return;
    this.off.push({ side, id, until: at + len });
    this.credit(id, card === 'green' ? -0.3 : card === 'yellow' ? -0.8 : -2);
  }

  private pickDefence(): CornerDefence {
    return this.rng.pick(['rush', 'box', 'posts', 'wide'] as const);
  }
  private ourCorner(): void {
    this.stats[0].corners++;
    const us = this.m.us;
    this.phase = {
      kind: 'corner',
      setup: {
        injector: this.special(0, us.injector, (p) => p.pas), trapper: this.special(0, us.trapper, (p) => p.stk),
        flicker: this.special(0, us.flicker, (p) => p.sho), keeper: this.m.them.players[0]!, defence: this.pickDefence(),
        level: this.m.level, seed: this.rng.int(1, 2 ** 31), bonus: us.cornerBonus,
      },
    };
  }
  private strokeSetup(): ShotSetup {
    return {
      shooter: this.special(0, this.m.us.strokeTaker, (p) => p.sho), keeper: this.m.them.players[0]!, level: this.m.level,
      seed: this.rng.int(1, 2 ** 31), limit: 5, flight: 0.44, blockers: [], maxZ: 3.3, wobble: 0.85, kind: 'stroke',
    };
  }
  private ourStroke(): void {
    this.phase = { kind: 'stroke', setup: this.strokeSetup() };
  }

  cornerDone(scored: boolean, shotTaken: boolean): void {
    const p = this.phase;
    if (p.kind !== 'corner') return;
    if (shotTaken) this.stats[0].shots++;
    if (scored) {
      this.stats[0].onTarget++;
      this.stats[0].cornerGoals++;
      this.goal(0, p.setup.flicker.id, null, 'corner');
      this.credit(p.setup.injector.id, 0.25);
      this.credit(p.setup.trapper.id, 0.25);
    }
    // The clock ran out before the corner? It still had to be completed, and now the quarter ends.
    this.spend(Math.min(this.clock, 25), 0);
    this.oppStart = 14;
    this.usBall = false;
    this.next();
  }
  strokeDone(scored: boolean): void {
    const p = this.phase;
    if (p.kind !== 'stroke') return;
    this.stats[0].shots++;
    if (scored) {
      this.stats[0].onTarget++;
      this.goal(0, p.setup.shooter.id, null, 'stroke');
    }
    this.oppStart = 14;
    this.usBall = false;
    this.next();
  }

  private goal(side: Side, id: number, assist: number | null, type: GoalRecord['type']): void {
    this.score[side]++;
    const p = this.player(side, id);
    this.goals.push({ side, id, name: p.short, assist, min: this.minute, type });
    this.credit(id, type === 'field' ? 1.1 : 0.8);
    if (assist !== null) this.credit(assist, 0.6);
    if (side === 0) {
      this.oppStart = 45.7;
    } else {
      this.nextX = 45.7;
      this.nextRestart = 'centre';
      this.caption = 'Centre pass';
      this.credit(this.m.us.players[0]!.id, -0.25);
    }
  }

  // ---- their attack ---------------------------------------------------------------------------

  private startOpp(): void {
    const { rng } = this;
    const us = strengthOf(this.m.us, this.onPitch(0));
    const them = strengthOf(this.m.them, this.onPitch(1));
    const edge = them.att * 0.5 + them.mid * 0.5 - (us.def * 0.55 + us.mid * 0.45);
    const stance = this.m.us.stance;
    const short = this.short(0) - this.short(1);
    const start = this.oppStart;
    // Danger rises with their quality, a turnover close to our goal, and playing a player short.
    let danger = 0.52 + edge * 0.0085 + short * 0.09 + (start - 45) * 0.0032;
    danger *= tuningFor(this.m.level).oppAttack;
    // Every way of attacking more leaves something open at the other end.
    const { tempo, formation } = this.m.us;
    danger *= stance === 'drop' ? 0.97 : stance === 'press' ? 1.24 : 1;
    danger *= tempo === 'direct' ? 1.14 : tempo === 'patient' ? 0.88 : 1;
    danger *= 1 + (4 - (FORMATIONS[formation]?.df ?? 4)) * 0.17;
    if (!this.m.home) danger *= 1.04;
    danger = clamp(danger, 0.08, 0.78);

    const mates = this.onPitch(1).filter((p) => p.pos !== 'GK');
    const a = rng.weighted(mates, (p) => (p.pos === 'DF' ? 1 : 2) * p.ovr);
    const b = rng.weighted(mates.filter((p) => p !== a), (p) => (p.pos === 'FW' ? 3 : 1.4) * p.ovr * (p.star ? 1.6 : 1));
    const ours = this.onPitch(0);
    const outfield = ours.filter((p) => p.pos !== 'GK');
    const d = rng.weighted(outfield, (p) => (p.pos === 'DF' ? 3 : 1) * p.tac);
    const names = { a: a.short, b: b.short, d: d.short, k: ours[0]!.short, t: this.m.them.name, c: '' };
    const lines: OppLine[] = [];
    let y = rng.range(10, 45);
    const at = (x: number): { x: number; y: number } => {
      y = clamp(y + rng.range(-14, 14), 4, 51);
      return { x, y };
    };
    let time = rng.range(75, 130) * (this.m.them.tempo === 'patient' ? 1.2 : this.m.them.tempo === 'direct' ? 0.85 : 1);
    const isDanger = rng.chance(danger);
    const fromX = LENGTH - start;
    lines.push({ text: this.voice.say('build', names), ...at(fromX), tone: 'plain' });

    if (rng.chance(0.05)) {
      const cardUs = rng.chance(0.5);
      const type: Card = rng.chance(0.75) ? 'green' : 'yellow';
      names.c = type;
      const who = cardUs ? d : a;
      lines.push({ text: this.voice.say(cardUs ? 'card' : 'oppCard', names), ...at(fromX * 0.8), tone: cardUs ? 'bad' : 'good' });
      this.card(cardUs ? 0 : 1, who.id, type);
    }

    this.oppNext = null;
    if (!isDanger) {
      const r = rng.next();
      const high = stance === 'press' ? 0.4 : stance === 'drop' ? 0.03 : 0.24;
      const deep = stance === 'press' ? 0.18 : stance === 'drop' ? 0.78 : 0.34;
      if (r < high) {
        lines.push({ text: this.voice.say('lostHigh', names), ...at(rng.range(54, 66)), tone: 'good' });
        this.setUs(rng.range(52, 64), 'open', 'Won it high');
        time *= 0.7;
      } else if (r < 1 - deep) {
        lines.push({ text: this.voice.say('lostMid', names), ...at(rng.range(30, 50)), tone: 'good' });
        this.setUs(rng.range(32, 48), 'open', 'Turnover');
      } else {
        if (rng.chance(0.6)) lines.push({ text: this.voice.say('enter', names), ...at(18), tone: 'danger' });
        lines.push({ text: this.voice.say('lostDeep', names), ...at(12), tone: 'good' });
        this.setUs(rng.range(14, 26), 'open', 'Ball won deep');
        time *= 1.15;
      }
      this.credit(d.id, 0.12);
    } else {
      this.stats[1].entries++;
      lines.push({ text: this.voice.say('enter', names), ...at(rng.range(12, 20)), tone: 'danger' });
      time *= 1.1;
      const r = rng.next();
      const kind = r < 0.24 ? 'corner' : r < 0.265 ? 'stroke' : r < 0.56 ? 'tackle' : 'shot';
      if (kind === 'corner') lines.push({ text: this.voice.say('corner', names), ...at(9), tone: 'bad' });
      if (kind === 'stroke') lines.push({ text: this.voice.say('stroke', { ...names, a: b.short }), ...at(6.4), tone: 'bad' });
      const fl = this.special(1, this.m.them.flicker, (p) => p.sho);
      const st = this.special(1, this.m.them.strokeTaker, (p) => p.sho);
      this.oppNext = { kind, shooter: kind === 'corner' ? fl : kind === 'stroke' ? st : b, from: kind === 'corner' ? 'corner' : kind === 'stroke' ? 'stroke' : 'open' };
      this.duelDefender = d;
    }
    // A chance still needs time on the clock. If the hooter goes first, it is over.
    const before = this.clock;
    this.spend(time, 1);
    if (before <= time * 0.6 && this.oppNext && this.oppNext.kind !== 'corner' && this.oppNext.kind !== 'stroke') {
      this.oppNext = null;
      lines.push({ text: 'The hooter goes before they can shoot.', ...at(16), tone: 'good' });
    }
    this.phase = { kind: 'opp', lines };
  }
  private duelDefender: MatchPlayer | null = null;

  private setUs(x: number, restart: LiveOptions['restart'], caption: string): void {
    this.usBall = true;
    this.nextX = x;
    this.nextRestart = restart;
    this.caption = caption;
  }

  /** The commentary has been read. Either hand over a duel, settle it by numbers, or give us the ball. */
  oppDone(): void {
    const n = this.oppNext;
    if (!n) return this.next();
    this.oppNext = null;
    const play = this.momentsLeft > 0 && this.rng.chance(this.m.moments === 'many' ? 0.95 : this.m.moments === 'few' ? 0.5 : 0.72);
    const keeper = this.m.us.players[0]!;
    if (n.kind === 'tackle') {
      if (play) {
        this.momentsLeft--;
        this.phase = { kind: 'tackle', setup: { attacker: n.shooter, defender: this.duelDefender!, level: this.m.level, seed: this.rng.int(1, 2 ** 31) } };
        this.pendingShooter = n.shooter;
        return;
      }
      const p = 0.5 + (this.duelDefender!.tac - n.shooter.stk) * 0.006;
      if (this.rng.chance(p)) {
        this.say('lostDeep', n.shooter, 'good', 12);
        this.setUs(this.rng.range(14, 24), 'open', 'Ball won deep');
        return;
      }
      n.kind = 'shot';
    }
    this.shooting(n.shooter, n.from, play || n.kind === 'stroke', keeper);
  }
  private pendingShooter: MatchPlayer | null = null;

  /** Adds one more line of commentary as its own short phase. */
  private say(key: 'lostDeep' | 'goal' | 'saved' | 'missed' | 'cornerGoal' | 'cornerOut', a: MatchPlayer, tone: OppLine['tone'], x: number): void {
    const ours = this.onPitch(0);
    const names = { a: a.short, b: a.short, d: (this.duelDefender ?? ours[1]!).short, k: ours[0]!.short, t: this.m.them.name };
    this.phase = { kind: 'opp', lines: [{ text: this.voice.say(key, names), x, y: 27, tone }] };
  }

  private shooting(shooter: MatchPlayer, from: After, play: boolean, keeper: MatchPlayer): void {
    this.stats[1].shots++;
    if (from === 'corner') this.stats[1].corners++;
    // Many corners never become a shot on target.
    if (from === 'corner' && this.rng.chance(0.34)) {
      this.say('cornerOut', shooter, 'good', 10);
      this.setUs(this.rng.range(14, 22), 'open', 'Corner cleared');
      return;
    }
    if (play) {
      this.momentsLeft--;
      this.pendingShooter = shooter;
      this.phase = { kind: 'save', setup: { shooter, keeper, level: this.m.level, seed: this.rng.int(1, 2 ** 31), kind: from } };
      return;
    }
    const p = clamp((from === 'corner' ? 0.44 : 0.36) + (shooter.sho - keeper.gk) * 0.006, 0.12, 0.7) * lerp(0.85, 1.1, this.m.level);
    if (this.rng.chance(p)) {
      this.stats[1].onTarget++;
      this.goal(1, shooter.id, null, from === 'corner' ? 'corner' : 'field');
      if (from === 'corner') this.stats[1].cornerGoals++;
      this.usBall = true;
      this.say(from === 'corner' ? 'cornerGoal' : 'goal', shooter, 'bad', 0);
    } else {
      const saved = this.rng.chance(0.65);
      if (saved) {
        this.stats[1].onTarget++;
        this.saves++;
        this.credit(keeper.id, 0.3);
      }
      this.say(saved ? 'saved' : 'missed', shooter, 'good', 5);
      this.setUs(this.rng.range(14, 24), 'open', saved ? 'Saved' : '15 metre hit');
    }
  }

  tackleDone(o: TackleOutcome): void {
    const p = this.phase;
    if (p.kind !== 'tackle') return;
    const { defender } = p.setup;
    const shooter = this.pendingShooter!;
    if (o === 'won') {
      this.tacklesWon++;
      this.credit(defender.id, 0.5);
      // Their players are upfield, so a clean tackle starts a counter.
      this.setUs(this.rng.range(36, 48), 'open', 'Counter attack');
      return this.next();
    }
    if (o === 'held') {
      this.credit(defender.id, 0.15);
      this.setUs(this.rng.range(14, 24), 'open', 'Held up and won');
      return this.next();
    }
    if (o === 'foul') {
      if (this.rng.chance(0.22)) this.card(0, defender.id, 'green');
      const fl = this.special(1, this.m.them.flicker, (q) => q.sho);
      return this.shooting(fl, 'corner', this.momentsLeft > 0, this.m.us.players[0]!);
    }
    this.credit(defender.id, -0.15);
    this.shooting(shooter, 'open', this.momentsLeft > 0, this.m.us.players[0]!);
  }

  saveDone(o: 'saved' | 'parried' | 'goal' | 'wide'): void {
    const p = this.phase;
    if (p.kind !== 'save') return;
    const { shooter, keeper, kind } = p.setup;
    if (kind === 'shootout') {
      this.so!.them.push(o === 'goal');
      if (o === 'saved' || o === 'parried') this.credit(keeper.id, 0.4);
      this.phase = { kind: 'shootout', us: this.so!.us, them: this.so!.them, live: null };
      return;
    }
    if (o !== 'wide') this.stats[1].onTarget++;
    if (o === 'goal') {
      this.goal(1, shooter.id, null, kind === 'corner' ? 'corner' : kind === 'stroke' ? 'stroke' : 'field');
      if (kind === 'corner') this.stats[1].cornerGoals++;
      this.usBall = true;
      return this.next();
    }
    if (o !== 'wide') {
      this.saves++;
      this.credit(keeper.id, 0.6);
    }
    if (o === 'parried' && this.rng.chance(0.25)) {
      // A loose rebound gives them one more go, settled by numbers.
      return this.shooting(shooter, 'open', false, keeper);
    }
    this.setUs(this.rng.range(o === 'saved' ? 18 : 12, 26), 'open', o === 'wide' ? '15 metre hit' : 'Saved');
    this.next();
  }

  // ---- shootout -------------------------------------------------------------------------------

  /** Null while undecided. */
  shootoutWinner(): Side | null {
    if (!this.so) return null;
    const u = this.so.us.filter(Boolean).length;
    const t = this.so.them.filter(Boolean).length;
    const nu = this.so.us.length;
    const nt = this.so.them.length;
    if (nu <= 5 && nt <= 5) {
      if (u > t + (5 - nt)) return 0;
      if (t > u + (5 - nu)) return 1;
      if (nu < 5 || nt < 5) return null;
    }
    if (nu === nt && u !== t) return u > t ? 0 : 1;
    return null;
  }
  shooter(side: Side, i: number): MatchPlayer {
    const list = this.sheet(side).players.filter((p) => p.pos !== 'GK' && !this.off.some((o) => o.id === p.id && o.until > 1e8));
    const s = (p: MatchPlayer): number => p.sho + p.stk + (p.traits.includes('ice') ? 25 : 0);
    list.sort((a, b) => s(b) - s(a));
    return list[i % list.length]!;
  }
  private nextShootout(): void {
    const so = this.so!;
    if (this.shootoutWinner() !== null) {
      this.phase = { kind: 'end' };
      return;
    }
    if (so.us.length <= so.them.length) {
      this.phase = {
        kind: 'shootout', us: so.us, them: so.them,
        live: {
          attack: this.m.us, defence: this.m.them, startX: LENGTH - 22.9, restart: 'open', level: this.m.level,
          seed: this.rng.int(1, 2 ** 31), clock: 8, clockRate: 1, shootout: { shooter: this.shooter(0, so.us.length) },
        },
      };
    } else {
      this.phase = {
        kind: 'save',
        setup: {
          shooter: this.shooter(1, so.them.length), keeper: this.m.us.players[0]!, level: this.m.level,
          seed: this.rng.int(1, 2 ** 31), kind: 'shootout',
        },
      };
    }
  }
  /** A foul by the goalkeeper gives a stroke; the caller plays it and reports the final outcome here. */
  shootoutDone(scored: boolean): void {
    this.so!.us.push(scored);
    this.phase = { kind: 'shootout', us: this.so!.us, them: this.so!.them, live: null };
  }
  shootoutStroke(): ShotSetup {
    return this.strokeSetup();
  }

  // ---- result ---------------------------------------------------------------------------------

  result(simulated = false): MatchResult {
    const [us, them] = this.score;
    const so = this.so ? { us: this.so.us.filter(Boolean).length, them: this.so.them.filter(Boolean).length } : null;
    const won = us > them || (so ? so.us > so.them : false);
    const lost = us < them || (so ? so.us < so.them : false);
    const total = Math.max(1, this.held[0]! + this.held[1]!);
    this.stats[0].possession = Math.round((this.held[0]! / total) * 100);
    this.stats[1].possession = 100 - this.stats[0].possession;
    const squad = [...this.m.us.players, ...this.m.us.bench];
    const played = squad.filter((p) => (this.mins.get(p.id) ?? 0) > 0.5);
    const ratings = played.map((p) => {
      const base = 6 + (won ? 0.5 : lost ? -0.4 : 0) + (p.pos === 'GK' || p.pos === 'DF' ? (2 - them) * 0.15 : 0);
      return { id: p.id, rating: Math.round(clamp(base + (this.points.get(p.id) ?? 0) + this.rng.normal(0, 0.25), 3, 10) * 10) / 10 };
    });
    const injured = played
      .filter((p) => this.rng.chance((0.006 + (1 - p.energy) * 0.018) * (p.traits.includes('glass') ? 2.4 : 1)))
      .slice(0, 2)
      .map((p) => p.id);
    return {
      us, them, shootout: so, goals: this.goals, cards: this.cards, stats: this.stats, ratings,
      minutes: played.map((p) => ({ id: p.id, min: Math.round(this.mins.get(p.id) ?? 0), energy: p.energy })),
      injured, saves: this.saves, tacklesWon: this.tacklesWon,
      star: ratings.length ? ratings.reduce((a, b) => (b.rating > a.rating ? b : a)).id : squad[0]!.id, simulated,
    };
  }

  /** Settles the whole match by numbers. Used when the player chooses to skip it. */
  simulate(): MatchResult {
    const us = strengthOf(this.m.us);
    const them = strengthOf(this.m.them);
    const h = this.m.home ? 0.18 : -0.09;
    const gu = Math.min(9, this.rng.poisson(expectedGoals(us, them, h)));
    const gt = Math.min(9, this.rng.poisson(expectedGoals(them, us, -h)));
    const add = (side: Side, n: number): void => {
      for (let i = 0; i < n; i++) {
        const s = this.sheet(side);
        const g = pickScorer(s.players, s.flicker, this.rng);
        this.score[side]++;
        this.goals.push({ side, id: g.id, name: this.player(side, g.id).short, assist: g.assist, min: this.rng.int(1, 60), type: g.type });
        this.credit(g.id, 0.9);
        if (g.assist !== null) this.credit(g.assist, 0.5);
        if (g.type === 'corner') this.stats[side].cornerGoals++;
      }
    };
    add(0, gu);
    add(1, gt);
    this.goals.sort((a, b) => a.min - b.min);
    for (const side of [0, 1] as Side[]) {
      const n = side === 0 ? gu : gt;
      const st = this.stats[side];
      st.shots = n * 2 + this.rng.int(2, 6);
      st.onTarget = n + this.rng.int(0, 3);
      st.corners = st.cornerGoals + this.rng.int(1, 5);
      st.entries = st.shots + this.rng.int(3, 9);
    }
    for (let q = 1; q <= 4; q++) {
      this.quarter = q;
      this.clock = QUARTER;
      this.spend(QUARTER * clamp(0.5 + (us.mid - them.mid) * 0.006, 0.3, 0.7), 0);
      this.spend(this.clock, 1);
      if (q < 4) this.endQuarter();
    }
    if (this.m.knockout && gu === gt) {
      this.so = { us: [], them: [] };
      while (this.shootoutWinner() === null) {
        if (this.so.us.length <= this.so.them.length) this.so.us.push(this.rng.chance(0.55 + (us.att - them.gk) * 0.004));
        else this.so.them.push(this.rng.chance(0.55 + (them.att - us.gk) * 0.004));
      }
    }
    this.phase = { kind: 'end' };
    return this.result(true);
  }
}
