import { clamp, dist, lerp, segDist, angleDiff } from '../core/math';
import { Rng } from '../core/rng';
import { CY, GOAL_H, GOAL_HALF, LENGTH, LINE_23, WIDTH, goalCounts, goalDist, inCircle } from './pitch';
import { ballAt, crossing, GRAVITY, FRICTION, makeStroke, type Stroke } from './stroke';
import { norm, tuningFor, type Tuning } from './tuning';
import { FORMATIONS, type Aim, type MatchPlayer, type Pos, type Side, type StrokeType, type TeamSheet } from './types';

export type ActState =
  | 'run' | 'windup' | 'lunge' | 'stun' | 'strike' | 'dodge' | 'back' | 'dive' | 'trap' | 'cheer' | 'slump';

export interface Actor {
  key: number;
  side: Side;
  p: MatchPlayer;
  role: Pos;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  /** Which way the sprite looks: 1 is towards the attacked goal. */
  face: 1 | -1;
  state: ActState;
  /** Seconds left in the state. */
  t: number;
  /** Slot in the formation: -1 to 1 along the pitch and 0 to 1 across it. */
  slotX: number;
  slotY: number;
  think: number;
  cool: number;
  /** Sent off or sat down with a card. */
  gone?: boolean;
  mark: number;
  /** Direction of the current lunge or dive. */
  dx: number;
  dy: number;
  urgent: boolean;
}

export type LiveEvent =
  | { t: 'start'; kind: RestartKind }
  | { t: 'strike'; by: number; type: StrokeType; shot: boolean; power: number }
  | { t: 'trap'; by: number; clean: boolean }
  | { t: 'windup' | 'lunge' | 'beaten'; by: number }
  | { t: 'dodge'; by: number; dir: MoveDir }
  | { t: 'tackle'; by: number; on: number }
  | { t: 'ride'; by: number; on: number }
  | { t: 'foul'; by: number; on: number; inCircle: boolean; stroke: boolean }
  | { t: 'card'; by: number; card: Card }
  | { t: 'intercept' | 'block'; by: number }
  | { t: 'foot'; by: number }
  | { t: 'save'; by: number; held: boolean }
  | { t: 'woodwork' }
  | { t: 'out'; how: 'wide' | 'side' | 'over' }
  | { t: 'long' }
  | { t: 'nogoal' }
  | { t: 'goal'; by: number; assist: number | null; type: StrokeType }
  | { t: 'hooter' };

export type Card = 'green' | 'yellow' | 'red';
export type RestartKind = 'centre' | 'open' | 'self-pass' | 'long';
export type MoveDir = 'up' | 'down' | 'sprint' | 'back';

export interface LiveResult {
  kind: 'goal' | 'lost' | 'corner' | 'stroke' | 'time' | 'timeout';
  /** Where the ball was, from the attackers' point of view. */
  x: number;
  scorer?: number;
  assist?: number | null;
  strokeType?: StrokeType;
  why: 'goal' | 'tackled' | 'intercepted' | 'blocked' | 'saved' | 'wide' | 'side' | 'nogoal' | 'foul' | 'foot' | 'hooter' | 'loose' | 'slow';
}

export interface LiveStats {
  passes: number;
  completed: number;
  shots: number;
  onTarget: number;
  entries: number;
  dodges: number;
}

export interface LiveOptions {
  attack: TeamSheet;
  defence: TeamSheet;
  startX: number;
  startY?: number;
  restart: RestartKind;
  level: number;
  seed: number;
  /** Match clock left in this quarter, in match seconds. */
  clock: number;
  /** Match seconds per second of play. */
  clockRate: number;
  defStance?: 'press' | 'hold' | 'drop';
  /** One attacker against the goalkeeper, with an 8 second limit. */
  shootout?: { shooter: MatchPlayer };
  /** Fewer, slower defenders for the lesson in the first match. */
  tutorial?: boolean;
}

interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Actor key of the player who has it, or -1. */
  owner: number;
  spin: number;
}

interface Flight {
  stroke: Stroke;
  by: number;
  /** Actor key of the intended receiver. */
  to: number;
  meetX: number;
  meetY: number;
  age: number;
  /** Defenders who have already had their one chance to cut this ball out. */
  tried: Set<number>;
  fromX: number;
  fromY: number;
}

export interface Preview {
  type: StrokeType;
  shot: boolean;
  points: { x: number; y: number; z: number }[];
  /** Half-width of the likely error, in radians. */
  spread: number;
  receiver: number | null;
  meet: { x: number; y: number } | null;
  /** 0 is safe, 1 is almost certain to be cut out. */
  risk: number;
  goal: { y: number; z: number; in: boolean } | null;
}

const TRAP_REACH = 1.15;

export class LiveSim {
  readonly rng: Rng;
  readonly tune: Tuning;
  readonly actors: Actor[] = [];
  readonly ball: Ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, spin: 0 };
  phase: 'ready' | 'live' | 'over' = 'ready';
  time = 0;
  /** Seconds since the start with the ball in play, so waiting before a restart costs nothing. */
  private liveTime = 0;
  clock: number;
  result: LiveResult | null = null;
  events: LiveEvent[] = [];
  stats: LiveStats = { passes: 0, completed: 0, shots: 0, onTarget: 0, entries: 0, dodges: 0 };
  flight: Flight | null = null;
  queued: Aim | null = null;
  steerX = 0;
  steerY = 0;
  /** When true defenders never lunge. The lesson uses it to show one thing at a time. */
  truce = false;

  private pending: { stroke: Stroke; t: number } | null = null;
  private lastDodge: { dir: MoveDir; at: number } = { dir: 'sprint', at: -9 };
  private evade = 0;
  private dodgeCool = 0;
  private sprint = 0;
  private slow = 0;
  private lastAttackerTouch: { x: number; y: number; key: number } | null = null;
  private lastTouchSide: Side = 0;
  private assistFrom: number | null = null;
  private wasInCircle = false;
  private looseFor = 0;
  private tapAt = -9;
  private planAge = 9;

  constructor(readonly opt: LiveOptions) {
    this.rng = new Rng(opt.seed);
    this.tune = tuningFor(opt.level);
    this.clock = opt.clock;
    this.setup();
  }

  // ---- set-up ---------------------------------------------------------------------------------

  private setup(): void {
    const { attack, defence, shootout } = this.opt;
    const bx = clamp(this.opt.startX, 8, LENGTH - 16);
    const by = clamp(this.opt.startY ?? CY + this.rng.range(-14, 14), 6, WIDTH - 6);
    if (shootout) {
      this.addActor(0, shootout.shooter, 'FW', 1, 0.5);
      this.addActor(1, defence.players[0]!, 'GK', 0, 0.5);
      const s = this.actors[0]!;
      s.x = LENGTH - LINE_23;
      s.y = CY;
      this.placeKeeper();
      this.give(s, true);
      return;
    }
    this.buildSide(0, attack);
    this.buildSide(1, defence);
    const shape = this.actors.filter((a) => a.side === 0 && a.role !== 'GK');
    const want: Pos = this.opt.restart === 'centre' ? 'FW' : bx < 32 ? 'DF' : bx < 62 ? 'MF' : 'FW';
    const pool = shape.filter((a) => a.role === want);
    const list = pool.length ? pool : shape;
    // The best passer or dribbler tends to be the one on the ball.
    const starter = this.rng.weighted(list, (a) => 1 + norm(a.p.ovr) * 4 + (a.p.star ? 3 : 0));
    this.ball.x = bx;
    this.ball.y = by;
    for (const a of this.actors) {
      this.setTargetFromSlot(a);
      a.x = a.tx;
      a.y = a.ty;
    }
    starter.x = bx;
    starter.y = by;
    this.placeKeeper();
    this.assignMarks();
    for (const a of this.actors) {
      if (a.side !== 1 || a.role === 'GK' || a.gone) continue;
      a.x = lerp(a.x, a.tx, 0.8);
      a.y = lerp(a.y, a.ty, 0.8);
    }
    this.give(starter, true);
    this.clearSpace(starter, this.opt.tutorial ? 11 : 6.5);
  }

  private addActor(side: Side, p: MatchPlayer, role: Pos, slotX: number, slotY: number): void {
    this.actors.push({
      key: this.actors.length, side, p, role, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, face: side === 0 ? 1 : -1,
      state: 'run', t: 0, slotX, slotY, think: this.rng.range(0, 0.5), cool: this.rng.range(0, 0.4), mark: -1,
      dx: 0, dy: 0, urgent: false,
    });
  }

  private buildSide(side: Side, sheet: TeamSheet): void {
    const f = FORMATIONS[sheet.formation] ?? FORMATIONS['4-3-3']!;
    this.addActor(side, sheet.players[0]!, 'GK', 0, 0.5);
    const lines: [Pos, number, number][] = [['DF', f.df, -1], ['MF', f.mf, 0], ['FW', f.fw, 1]];
    let i = 1;
    for (const [role, n, sx] of lines) {
      const have = Math.min(n, sheet.players.length - i);
      for (let k = 0; k < have; k++) {
        const across = have === 1 ? 0.5 : lerp(0.12, 0.88, k / (have - 1));
        const mid = 1 - Math.abs(across - 0.5) * 2;
        this.addActor(side, sheet.players[i++]!, role, sx + (role === 'MF' ? mid * 0.15 : -mid * 0.12), across);
      }
    }
  }

  private setTargetFromSlot(a: Actor): void {
    const b = this.ball;
    if (a.role === 'GK') {
      a.tx = a.side === 0 ? 4 : LENGTH - 2;
      a.ty = CY;
      return;
    }
    if (a.side === 0) {
      const tempo = this.opt.attack.tempo;
      const stretch = tempo === 'direct' ? 19 : tempo === 'patient' ? 12 : 15;
      a.tx = clamp(b.x + 3 + a.slotX * stretch, 5, LENGTH - (a.role === 'FW' ? 5 : a.role === 'MF' ? 13 : 24));
      a.ty = clamp(a.slotY * WIDTH, 3, WIDTH - 3);
    } else {
      const st = this.opt.defStance ?? 'hold';
      const line = st === 'press' ? 9 : st === 'drop' ? 17 : 13;
      a.tx = clamp(b.x + line - a.slotX * 12, 12, LENGTH - 4);
      a.ty = clamp(lerp(CY, (1 - a.slotY) * WIDTH, 0.85), 3, WIDTH - 3);
    }
  }

  private placeKeeper(): void {
    const k = this.keeper();
    const g = this.keeperSpot();
    k.x = g.x;
    k.y = g.y;
  }

  /** Move opponents at least `r` metres from the ball, as the rules ask at a restart. */
  private clearSpace(c: Actor, r: number): void {
    for (const a of this.actors) {
      if (a.side !== 1 || a.role === 'GK' || a.gone) continue;
      const d = dist(a.x, a.y, c.x, c.y);
      if (d < r) {
        const ang = d < 0.1 ? 0 : Math.atan2(a.y - c.y, a.x - c.x);
        // Retreat goal-side, never behind the ball.
        const g = Math.abs(ang) > 1.9 ? ang * 0.4 : ang;
        a.x = clamp(c.x + Math.cos(g) * r, 2, LENGTH - 1);
        a.y = clamp(c.y + Math.sin(g) * r, 1, WIDTH - 1);
      }
    }
  }

  // ---- lookups --------------------------------------------------------------------------------

  keeper(): Actor {
    return this.actors.find((a) => a.side === 1 && a.role === 'GK')!;
  }
  carrier(): Actor | null {
    return this.ball.owner >= 0 ? this.actors[this.ball.owner]! : null;
  }
  get evading(): boolean {
    return this.evade > 0;
  }
  get canDodge(): boolean {
    return this.dodgeCool <= 0;
  }
  get sprinting(): boolean {
    return this.sprint > 0;
  }
  /** The attacker the player is thinking about: the carrier, or whoever the ball is going to. */
  focusActor(): Actor {
    const c = this.carrier();
    if (c) return c;
    if (this.flight) return this.actors[this.flight.to] ?? this.actors[this.flight.by]!;
    return this.nearest(0, this.ball.x, this.ball.y)!;
  }
  nearest(side: Side, x: number, y: number, skip = -1): Actor | null {
    let best: Actor | null = null;
    let bd = 1e9;
    for (const a of this.actors) {
      if (a.side !== side || a.role === 'GK' || a.key === skip || a.state === 'stun') continue;
      const d = dist(a.x, a.y, x, y);
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    return best;
  }
  threat(): Actor | null {
    return this.actors.find((a) => a.side === 1 && (a.state === 'windup' || a.state === 'lunge')) ?? null;
  }
  private pressureOn(a: Actor): boolean {
    return this.actors.some((d) => d.side === 1 && d.role !== 'GK' && d.state !== 'stun' && dist(d.x, d.y, a.x, a.y) < 2.1);
  }
  runSpeed(a: Actor): number {
    const base = 5.5 + norm(a.p.pac) * 2.5;
    return base * (0.82 + 0.18 * a.p.energy) * (a.side === 1 ? this.tune.defSpeed * (this.opt.tutorial ? 0.75 : 1) : 1);
  }

  // ---- commands -------------------------------------------------------------------------------

  /** Aim is accepted while someone has the ball, or while it is on its way to a team-mate. */
  canAim(): boolean {
    if (this.phase === 'over' || this.pending) return false;
    return this.ball.owner >= 0 || (!!this.flight && this.flight.to >= 0 && !this.flight.stroke.shot);
  }

  strike(aim: Aim): boolean {
    if (!this.canAim()) return false;
    this.go();
    const c = this.carrier();
    if (!c) {
      this.queued = { ...aim };
      return true;
    }
    this.beginStrike(c, aim, false);
    return true;
  }

  move(dir: MoveDir): boolean {
    const c = this.carrier();
    if (this.phase === 'over' || !c || this.pending) return false;
    this.go();
    if (this.dodgeCool > 0 && dir !== 'sprint') return false;
    if (dir === 'sprint') {
      if (this.sprint > 0 || c.p.energy < 0.12) return false;
      this.sprint = 1.0 + norm(c.p.sta) * 0.4;
      this.slow = 0;
      c.p.energy = Math.max(0, c.p.energy - 0.03);
      this.dodgeCool = Math.max(this.dodgeCool, 0.12);
    } else {
      const silk = c.p.traits.includes('silk') ? 1.3 : 1;
      this.evade = lerp(0.3, 0.46, norm(c.p.stk)) * silk;
      this.dodgeCool = lerp(0.95, 0.6, norm(c.p.stk));
      this.sprint = 0;
      this.slow = dir === 'back' ? 1.5 : 0;
      c.state = dir === 'back' ? 'back' : 'dodge';
      c.t = dir === 'back' ? 0.42 : 0.34;
      c.dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
      c.p.energy = Math.max(0, c.p.energy - 0.012);
    }
    this.lastDodge = { dir, at: this.time };
    this.stats.dodges++;
    this.events.push({ t: 'dodge', by: c.key, dir });
    return true;
  }

  /** A well-timed tap turns a pass into a deflection on goal. */
  tap(): boolean {
    if (this.phase !== 'live' || !this.flight || this.flight.to < 0) return false;
    this.tapAt = this.time;
    return true;
  }

  /** True while a tap would help, so the view can show the prompt. */
  tapWindow(): Actor | null {
    const f = this.flight;
    if (!f || f.to < 0 || f.stroke.shot || this.phase !== 'live') return null;
    const r = this.actors[f.to]!;
    if (!inCircle(r.x, r.y) || this.ball.z > 1.4) return null;
    const v = Math.hypot(this.ball.vx, this.ball.vy);
    return dist(r.x, r.y, this.ball.x, this.ball.y) < Math.max(3.2, v * 0.24) ? r : null;
  }

  private go(): void {
    if (this.phase === 'ready') {
      this.phase = 'live';
      this.events.push({ t: 'start', kind: this.opt.restart });
    }
  }

  private context(c: Actor, firstTime: boolean): { reverseSide: boolean; pressured: boolean; firstTime: boolean } {
    const recentUp = this.lastDodge.dir === 'up' && this.time - this.lastDodge.at < 0.9;
    return { reverseSide: recentUp || this.steerY < -0.5, pressured: this.pressureOn(c), firstTime };
  }

  private beginStrike(c: Actor, aim: Aim, firstTime: boolean): void {
    const stroke = makeStroke(c.p, c.x, c.y, aim, this.context(c, firstTime));
    c.state = 'strike';
    c.t = Math.max(0.2, stroke.windup + 0.14);
    c.face = Math.cos(aim.angle) >= 0 ? 1 : -1;
    this.pending = { stroke, t: stroke.windup };
    this.sprint = 0;
  }

  private release(c: Actor, s: Stroke): void {
    const angle = s.angle + this.rng.normal(0, s.error);
    const stroke = { ...s, angle };
    const b = this.ball;
    b.owner = -1;
    b.x = c.x + Math.cos(angle) * 0.7;
    b.y = c.y + Math.sin(angle) * 0.7;
    b.vx = Math.cos(angle) * s.speed;
    b.vy = Math.sin(angle) * s.speed;
    b.vz = s.vz * (1 + this.rng.normal(0, s.error * 0.9));
    b.z = 0;
    this.touch(c);
    let to = -1;
    let meet = { x: b.x, y: b.y };
    if (!s.shot) {
      const r = this.bestReceiver(c, stroke, b.x, b.y);
      if (r) {
        to = r.actor.key;
        meet = r;
      }
      this.stats.passes++;
    } else {
      this.stats.shots++;
      const cr = crossing(b.x, b.y, stroke);
      if (cr?.in) this.stats.onTarget++;
    }
    this.flight = { stroke, by: c.key, to, meetX: meet.x, meetY: meet.y, age: 0, tried: new Set(), fromX: b.x, fromY: b.y };
    this.looseFor = 0;
    this.planAge = 0;
    this.keeperPlan = null;
    this.events.push({ t: 'strike', by: c.key, type: s.type, shot: s.shot, power: clamp(s.speed / 29, 0, 1) });
  }

  private touch(a: Actor): void {
    if (a.side === 0) {
      if (this.lastAttackerTouch && this.lastAttackerTouch.key !== a.key) this.assistFrom = this.lastAttackerTouch.key;
      this.lastAttackerTouch = { x: a.x, y: a.y, key: a.key };
    }
    this.lastTouchSide = a.side;
  }

  private give(a: Actor, quiet = false): void {
    const b = this.ball;
    b.owner = a.key;
    b.z = 0;
    b.vx = b.vy = b.vz = 0;
    this.flight = null;
    this.looseFor = 0;
    this.sprint = 0;
    this.slow = 0;
    this.touch(a);
    if (!quiet) {
      a.state = 'trap';
      a.t = 0.16;
      this.dodgeCool = Math.min(this.dodgeCool, 0.1);
    }
    this.carryBall(a);
  }

  private carryBall(a: Actor): void {
    const b = this.ball;
    const back = a.state === 'back' ? -0.5 : 0.75;
    b.x = a.x + a.face * back;
    b.y = a.y + (a.state === 'dodge' ? a.dy * 0.5 : 0.35);
    b.z = 0;
  }

  // ---- preview and assist ---------------------------------------------------------------------

  /** Earliest point on the ball's path that this player can reach, or null. */
  private meetTime(a: Actor, s: Stroke, x: number, y: number, lag: number, reach: number): { t: number; x: number; y: number } | null {
    const v = this.runSpeed(a) * 1.06;
    const flying = s.vz > 0 ? (2 * s.vz) / GRAVITY : 0;
    const from = Math.max(0.06, flying * 0.92);
    for (let t = from; t < 3.2; t += 0.06) {
      const p = ballAt(x, y, s, t);
      if (p.x < 0 || p.x > LENGTH || p.y < 0 || p.y > WIDTH) return null;
      if (p.z > 1.5) continue;
      if (dist(a.x, a.y, p.x, p.y) <= v * Math.max(0, t - lag) + reach) return { t, x: p.x, y: p.y };
    }
    return null;
  }

  private bestReceiver(from: Actor, s: Stroke, x: number, y: number): { actor: Actor; t: number; x: number; y: number } | null {
    let best: { actor: Actor; t: number; x: number; y: number } | null = null;
    for (const a of this.actors) {
      if (a.side !== 0 || a.key === from.key || a.role === 'GK') continue;
      const m = this.meetTime(a, s, x, y, 0.1, TRAP_REACH);
      if (m && (!best || m.t < best.t)) best = { actor: a, ...m };
    }
    return best;
  }

  /** Chance per defender of cutting out a ground ball that comes within reach. */
  private cutChance(d: Actor, speed: number): number {
    const reader = d.p.traits.includes('reader') ? 0.12 : 0;
    return clamp(1.02 - speed / 36 + (norm(d.p.tac) - 0.5) * 0.35 + reader, 0.16, 0.95);
  }
  private cutReach(d: Actor): number {
    return (0.72 + norm(d.p.tac) * 0.3) * this.tune.interceptReach;
  }

  preview(aim: Aim, from?: Actor): Preview {
    const c = from ?? this.focusActor();
    const carried = this.ball.owner === c.key;
    const ox = carried ? c.x : (this.flight?.meetX ?? c.x);
    const oy = carried ? c.y : (this.flight?.meetY ?? c.y);
    const s = makeStroke(c.p, ox, oy, aim, this.context(c, !carried));
    const sx = ox + Math.cos(s.angle) * 0.7;
    const sy = oy + Math.sin(s.angle) * 0.7;
    const points: { x: number; y: number; z: number }[] = [];
    const cr = s.shot ? crossing(sx, sy, s) : null;
    const rec = s.shot ? null : this.bestReceiver(c, s, sx, sy);
    const end = cr ? cr.t : rec ? rec.t : 2.4;
    for (let t = 0; t <= end + 0.02; t += 0.05) {
      const p = ballAt(sx, sy, s, t);
      if (p.x < 0 || p.x > LENGTH + 0.5 || p.y < 0 || p.y > WIDTH) break;
      points.push(p);
    }
    let safe = 1;
    if (!s.shot) {
      for (const d of this.actors) {
        if (d.side !== 1 || d.role === 'GK' || d.state === 'stun') continue;
        const m = this.meetTime(d, s, sx, sy, this.tune.lag * 0.7, this.cutReach(d));
        if (m && m.t < end) safe *= 1 - this.cutChance(d, s.speed) * (s.type === 'aerial' ? 0.6 : 1);
      }
      if (!rec) safe *= 0.35;
    }
    return {
      type: s.type, shot: s.shot, points, spread: s.error * 1.4,
      receiver: rec ? rec.actor.key : null, meet: rec ? { x: rec.x, y: rec.y } : null,
      risk: 1 - safe, goal: cr ? { y: cr.y, z: cr.z, in: cr.in } : null,
    };
  }

  /** Bends an aim towards the nearest sensible pass. Strength 0 leaves it alone. */
  assist(aim: Aim, strength: number): Aim {
    if (strength <= 0) return aim;
    const c = this.focusActor();
    const carried = this.ball.owner === c.key;
    const ox = carried ? c.x : (this.flight?.meetX ?? c.x);
    const oy = carried ? c.y : (this.flight?.meetY ?? c.y);
    const s = makeStroke(c.p, ox, oy, aim, this.context(c, !carried));
    if (s.shot) return aim;
    const tol = lerp(0, 0.3, strength);
    let bestA = 0;
    let bestScore = tol;
    for (const m of this.actors) {
      if (m.side !== 0 || m.key === c.key || m.role === 'GK') continue;
      const d = dist(ox, oy, m.x, m.y);
      if (d < 3) continue;
      const t = d / Math.max(8, s.speed);
      const lx = m.x + m.vx * t * 0.9;
      const ly = m.y + m.vy * t * 0.9;
      const da = angleDiff(Math.atan2(ly - oy, lx - ox), aim.angle);
      if (Math.abs(da) < bestScore) {
        bestScore = Math.abs(da);
        bestA = da;
      }
    }
    return { ...aim, angle: aim.angle + bestA * lerp(0.4, 1, strength) };
  }

  // ---- stepping -------------------------------------------------------------------------------

  step(dt: number): void {
    if (this.phase === 'over') return;
    this.time += dt;
    if (this.phase === 'ready') {
      for (const a of this.actors) {
        a.vx *= 0.8;
        a.vy *= 0.8;
      }
      return;
    }
    this.liveTime += dt;
    this.clock -= dt * this.opt.clockRate;
    this.evade = Math.max(0, this.evade - dt);
    this.dodgeCool = Math.max(0, this.dodgeCool - dt);
    this.sprint = Math.max(0, this.sprint - dt);
    this.slow = Math.max(0, this.slow - dt);
    this.planAge += dt;

    for (const a of this.actors) {
      a.cool = Math.max(0, a.cool - dt);
      a.think -= dt;
      if (a.t > 0) {
        a.t -= dt;
        if (a.t <= 0) this.stateEnds(a);
      }
    }
    if (this.pending) {
      this.pending.t -= dt;
      const c = this.carrier();
      if (!c) this.pending = null;
      else if (this.pending.t <= 0) {
        const s = this.pending.stroke;
        this.pending = null;
        this.release(c, s);
      }
    }

    this.driveCarrier();
    this.planAttack();
    this.planDefence();
    this.planKeeper(dt);
    for (const a of this.actors) this.moveActor(a, dt);
    this.separate();
    this.moveBall(dt);
    if (this.phase === 'live') this.duels();
    if (this.phase === 'live') this.checkClock();
  }

  private stateEnds(a: Actor): void {
    if (a.state === 'windup') {
      const c = this.carrier();
      if (!c) {
        a.state = 'run';
        a.cool = 0.5;
        return;
      }
      const lead = 0.16;
      const px = c.x + c.vx * lead;
      const py = c.y + c.vy * lead;
      const d = Math.max(0.1, dist(a.x, a.y, px, py));
      a.dx = (px - a.x) / d;
      a.dy = (py - a.y) / d;
      a.state = 'lunge';
      a.t = 0.26;
      this.events.push({ t: 'lunge', by: a.key });
      return;
    }
    if (a.state === 'lunge') {
      a.state = 'stun';
      a.t = lerp(1.25, 0.75, this.opt.level);
      a.cool = 1.6;
      this.events.push({ t: 'beaten', by: a.key });
      return;
    }
    a.state = 'run';
  }

  private driveCarrier(): void {
    const c = this.carrier();
    if (!c) return;
    let sp = this.runSpeed(c) * lerp(0.84, 0.96, norm(c.p.stk));
    // Head for goal, turning in as the goal line gets close.
    const gy = clamp(c.y, CY - 4, CY + 4);
    const pull = clamp((c.x - 58) / 24, 0, 1);
    let ang = Math.atan2((gy - c.y) * pull, Math.max(5, LENGTH - 5 - c.x));
    if (this.steerX || this.steerY) ang = Math.atan2(this.steerY, this.steerX < 0 ? -0.5 : 0.55 + Math.max(0, this.steerX));
    if (this.sprint > 0) sp *= 1.42;
    if (this.slow > 0 && c.state !== 'back') sp *= 0.25;
    if (this.pending) sp *= 0.55;
    if (c.x > LENGTH - 3.2) {
      sp *= 0.3;
      ang = c.y < CY ? Math.PI / 2 : -Math.PI / 2;
    }
    if (c.state === 'dodge') {
      c.vx = sp * 0.62;
      c.vy = c.dy * lerp(6.6, 8.6, norm(c.p.stk));
    } else if (c.state === 'back') {
      c.vx = -4.6;
      c.vy *= 0.8;
    } else {
      c.vx = lerp(c.vx, Math.cos(ang) * sp, 0.25);
      c.vy = lerp(c.vy, Math.sin(ang) * sp, 0.25);
    }
    if (c.state !== 'strike') c.face = c.vx < -1.5 && c.state !== 'back' ? -1 : 1;
    const inside = inCircle(c.x, c.y);
    if (inside && !this.wasInCircle) this.stats.entries++;
    this.wasInCircle = inside;
  }

  private planAttack(): void {
    const b = this.ball;
    const c = this.carrier();
    for (const a of this.actors) {
      if (a.side !== 0 || a.role === 'GK' || a === c) continue;
      if (this.flight && this.flight.to === a.key) {
        a.tx = this.flight.meetX;
        a.ty = this.flight.meetY;
        a.urgent = true;
        a.think = 0.1;
        continue;
      }
      if (b.owner < 0 && (!this.flight || this.flight.to < 0)) {
        if (this.nearest(0, b.x, b.y)?.key === a.key || dist(a.x, a.y, b.x, b.y) < 5) {
          a.tx = b.x + b.vx * 0.25;
          a.ty = b.y + b.vy * 0.25;
          a.urgent = true;
          continue;
        }
      }
      if (a.think > 0) continue;
      a.think = this.rng.range(0.45, 0.85);
      this.pickRun(a);
    }
  }

  /** Try a few nearby spots and run to the most useful one. Better players see more options. */
  private pickRun(a: Actor): void {
    this.setTargetFromSlot(a);
    const bx = this.ball.x;
    const by = this.ball.y;
    const sx = a.tx;
    const sy = a.ty;
    const tries = 4 + Math.round(norm(a.p.ovr) * 7);
    const wide = 7;
    let best = -1e9;
    for (let i = 0; i < tries; i++) {
      const x = clamp(sx + this.rng.range(-wide * 0.7, wide), 3, LENGTH - 2.5);
      const y = clamp(sy + this.rng.range(-wide, wide), 2.5, WIDTH - 2.5);
      let open = 9;
      let lane = 3;
      for (const d of this.actors) {
        if (d.side !== 1 || d.role === 'GK' || d.gone) continue;
        open = Math.min(open, dist(d.x + d.vx * 0.4, d.y + d.vy * 0.4, x, y));
        lane = Math.min(lane, segDist(d.x, d.y, bx, by, x, y).d);
      }
      let crowd = 0;
      for (const m of this.actors) {
        if (m.side === 0 && m !== a && m.role !== 'GK') crowd += Math.max(0, 7 - dist(m.tx, m.ty, x, y));
      }
      let score = open * 1.0 + lane * 2.2 - crowd * 0.8 - dist(x, y, a.x, a.y) * 0.12 + (x - bx) * 0.09;
      if (a.role === 'FW' && bx > 52 && inCircle(x, y)) score += 3.5 - goalDist(x, y) * 0.12;
      if (score > best) {
        best = score;
        a.tx = x;
        a.ty = y;
      }
    }
    a.urgent = a.role === 'FW' ? this.rng.chance(0.75) : this.rng.chance(0.3);
  }

  private assignMarks(): void {
    const c = this.carrier();
    const focus = c ?? { x: this.ball.x, y: this.ball.y, vx: 0, vy: 0 };
    const defs = this.actors.filter((a) => a.side === 1 && a.role !== 'GK' && a.state !== 'stun');
    const free = new Set(defs);
    for (const d of defs) d.mark = -1;
    const st = this.opt.defStance ?? 'hold';
    const pressers = st === 'press' ? 2 : 1;
    const byDist = [...defs].sort(
      (p, q) => dist(p.x, p.y, focus.x + 2.5, focus.y) - dist(q.x, q.y, focus.x + 2.5, focus.y),
    );
    for (const d of byDist.slice(0, pressers)) {
      d.mark = -2;
      free.delete(d);
    }
    const threats = this.actors
      .filter((a) => a.side === 0 && a.role !== 'GK' && a !== c)
      .sort((p, q) => goalDist(p.x, p.y) - goalDist(q.x, q.y));
    for (const t of threats) {
      let best: Actor | null = null;
      let bd = 26;
      for (const d of free) {
        const dd = dist(d.x, d.y, t.x + 2, t.y);
        if (dd < bd) {
          bd = dd;
          best = d;
        }
      }
      if (best) {
        best.mark = t.key;
        free.delete(best);
      }
    }
  }

  private planDefence(): void {
    const b = this.ball;
    const c = this.carrier();
    const f = this.flight;
    if (this.planAge > Math.max(0.25, this.tune.lag)) {
      this.planAge = this.rng.range(0, 0.08);
      this.assignMarks();
    }
    const st = this.opt.defStance ?? 'hold';
    const gap = this.tune.markGap * (st === 'press' ? 0.8 : st === 'drop' ? 1.2 : 1);
    for (const a of this.actors) {
      if (a.side !== 1 || a.role === 'GK' || a.state !== 'run') continue;
      a.urgent = false;
      if (f && !f.stroke.shot && f.age > this.tune.lag * 0.7) {
        const m = this.meetTime(a, f.stroke, f.fromX, f.fromY, f.age, this.cutReach(a));
        if (m && dist(a.x, a.y, m.x, m.y) < 9) {
          a.tx = m.x;
          a.ty = m.y;
          a.urgent = true;
          continue;
        }
      }
      if (b.owner < 0 && !f) {
        if (dist(a.x, a.y, b.x, b.y) < 9) {
          a.tx = b.x + b.vx * 0.25;
          a.ty = b.y + b.vy * 0.25;
          a.urgent = true;
          continue;
        }
      }
      if (a.think > 0) continue;
      a.think = this.tune.lag * this.rng.range(0.35, 0.7);
      if (a.mark === -2 && (c || f)) {
        const px = c ? c.x + c.vx * 0.45 : f!.meetX;
        const py = c ? c.y + c.vy * 0.45 : f!.meetY;
        const g = Math.atan2(CY - py, LENGTH - px);
        a.tx = px + Math.cos(g) * 0.7;
        a.ty = py + Math.sin(g) * 0.7;
        a.urgent = true;
        // The fresher legs stay; defenders behind the ball recover at full speed.
      } else if (a.mark >= 0) {
        const m = this.actors[a.mark]!;
        const px = m.x + m.vx * 0.3;
        const py = m.y + m.vy * 0.3;
        const g = Math.atan2(CY - py, LENGTH - px);
        const close = px > LENGTH - 20 ? 0.45 : px > LENGTH - 34 ? 0.72 : 1;
        a.tx = lerp(px + Math.cos(g) * gap * close, b.x, 0.07);
        a.ty = lerp(py + Math.sin(g) * gap * close, b.y, 0.13);
        a.urgent = px > LENGTH - 26;
      } else {
        const g = Math.atan2(CY - b.y, LENGTH - b.x);
        const back = clamp(goalDist(b.x, b.y) * 0.5, 5, 13);
        a.tx = clamp(b.x + Math.cos(g) * back, 4, LENGTH - 5);
        a.ty = b.y + Math.sin(g) * back + (a.slotY - 0.5) * 8;
      }
      a.tx = clamp(a.tx, 2, LENGTH - 1.5);
      a.ty = clamp(a.ty, 1.5, WIDTH - 1.5);
    }
  }

  // ---- goalkeeper -----------------------------------------------------------------------------

  private keeperPlan: { y: number; z: number; t: number } | null = null;

  private keeperSpot(): { x: number; y: number } {
    const b = this.ball;
    const k = this.keeper();
    const skill = norm(k.p.gk);
    const gx = LENGTH;
    const d = Math.max(0.1, dist(b.x, b.y, gx, CY));
    let out = lerp(1.2, 2.6, skill);
    if (d > 24) out += 1.2;
    out = Math.min(out, d * 0.45);
    return { x: gx - ((gx - b.x) / d) * out, y: CY + ((b.y - CY) / d) * out * 1.25 };
  }

  private planKeeper(dt: number): void {
    const k = this.keeper();
    const own = this.actors.find((a) => a.side === 0 && a.role === 'GK');
    if (own) {
      own.tx = 5;
      own.ty = CY;
    }
    if (k.state === 'dive' || k.state === 'stun') return;
    const c = this.carrier();
    const f = this.flight;
    if (f && this.ball.vx > 6 && (f.stroke.shot || f.stroke.type === 'deflect')) {
      const react = this.tune.keeperReact * lerp(1.25, 0.8, norm(k.p.gk));
      if (f.age > react && !this.keeperPlan) {
        const t = (k.x - this.ball.x) / this.ball.vx;
        if (t > 0) this.keeperPlan = { y: this.ball.y + this.ball.vy * t, z: 0, t };
      }
      if (this.keeperPlan) {
        const dy = this.keeperPlan.y - k.y;
        const v = lerp(5, 8.4, norm(k.p.gk)) * this.tune.keeperReach;
        k.vx = 0;
        k.vy = clamp(dy / Math.max(dt, 0.05), -v, v);
        k.tx = k.x;
        k.ty = this.keeperPlan.y;
        k.dy = Math.sign(dy);
      } else {
        k.vx = k.vy = 0;
        k.tx = k.x;
        k.ty = k.y;
      }
      return;
    }
    const g = this.keeperSpot();
    // Rush a lone attacker who is close and central.
    const rushAt = this.opt.shootout ? 16 : 8.5;
    if (c && goalDist(c.x, c.y) < rushAt) {
      const guarded = this.actors.some((d) => d.side === 1 && d.role !== 'GK' && d.x > c.x && dist(d.x, d.y, c.x, c.y) < 4);
      if (!guarded) {
        const toward = this.opt.shootout ? clamp((this.liveTime - 0.7) * 0.42, 0, 0.6) : 0.4;
        g.x = lerp(g.x, c.x, toward);
        g.y = lerp(g.y, c.y, toward);
      }
    }
    k.tx = g.x;
    k.ty = g.y;
    k.urgent = true;
  }

  // ---- movement -------------------------------------------------------------------------------

  private moveActor(a: Actor, dt: number): void {
    if (a.gone) return;
    const isCarrier = this.ball.owner === a.key;
    if (a.role === 'GK' && a.side === 1 && this.flight && (this.flight.stroke.shot || this.flight.stroke.type === 'deflect')) {
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      return;
    }
    if (a.state === 'stun' || a.state === 'cheer' || a.state === 'slump') {
      a.vx *= 0.86;
      a.vy *= 0.86;
    } else if (a.state === 'lunge') {
      const v = 8.2;
      a.vx = a.dx * v;
      a.vy = a.dy * v;
    } else if (!isCarrier) {
      const dx = a.tx - a.x;
      const dy = a.ty - a.y;
      const d = Math.hypot(dx, dy);
      const full = this.runSpeed(a);
      let v = a.urgent ? full : full * 0.72;
      if (a.state === 'windup') v = full * 0.8;
      v = Math.min(v, d * 3.2);
      const want = d > 0.15 ? v / d : 0;
      const k = 1 - Math.exp(-dt * (a.side === 0 ? 8 : lerp(4.5, 8, this.opt.level)));
      a.vx = lerp(a.vx, dx * want, k);
      a.vy = lerp(a.vy, dy * want, k);
      if (Math.abs(a.vx) > 0.8) a.face = a.vx > 0 ? 1 : -1;
      else a.face = this.ball.x >= a.x ? 1 : -1;
    }
    a.x = clamp(a.x + a.vx * dt, 0.5, LENGTH - 0.4);
    a.y = clamp(a.y + a.vy * dt, isCarrier ? -1 : 0.5, isCarrier ? WIDTH + 1 : WIDTH - 0.5);
    const load = Math.hypot(a.vx, a.vy) / 8;
    const engine = a.p.traits.includes('engine') ? 0.6 : 1;
    a.p.energy = clamp(a.p.energy - dt * load * lerp(0.0036, 0.0017, norm(a.p.sta)) * engine, 0.05, 1);
  }

  private separate(): void {
    for (let i = 0; i < this.actors.length; i++) {
      for (let j = i + 1; j < this.actors.length; j++) {
        const a = this.actors[i]!;
        const b = this.actors[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d < 0.95 && d > 0.001) {
          const push = ((0.95 - d) / d) * 0.25;
          const ca = this.ball.owner === a.key ? 0.2 : 1;
          const cb = this.ball.owner === b.key ? 0.2 : 1;
          a.x -= dx * push * ca;
          a.y -= dy * push * ca;
          b.x += dx * push * cb;
          b.y += dy * push * cb;
        }
      }
    }
  }

  // ---- ball -----------------------------------------------------------------------------------

  private moveBall(dt: number): void {
    const b = this.ball;
    const c = this.carrier();
    if (c) {
      this.carryBall(c);
      if (c.y < 0 || c.y > WIDTH) this.out('side');
      return;
    }
    const f = this.flight;
    if (f) f.age += dt;
    else this.looseFor += dt;
    const px = b.x;
    const py = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const v = Math.hypot(b.vx, b.vy);
    b.spin += v * dt;
    if (b.z > 0 || b.vz > 0) {
      b.vz -= GRAVITY * dt;
      b.z += b.vz * dt;
      if (b.z <= 0) {
        b.z = 0;
        const hard = b.vz < -3.5;
        b.vz = hard ? -b.vz * 0.18 : 0;
        b.vx *= 0.42;
        b.vy *= 0.42;
      }
    } else if (v > 0) {
      const nv = Math.max(0, v - FRICTION * dt);
      b.vx *= nv / v;
      b.vy *= nv / v;
    }
    if (this.keeperMeets(px, py)) return;
    if (b.x >= LENGTH) {
      this.crossLine(px, py);
      return;
    }
    if (b.y < 0 || b.y > WIDTH) {
      this.out('side');
      return;
    }
    if (b.x < 0.5) {
      b.x = 0.5;
      b.vx = 0;
    }
    this.contacts(px, py, v);
  }

  private keeperMeets(px: number, py: number): boolean {
    const b = this.ball;
    const k = this.keeper();
    if (k.state === 'stun') return false;
    const skill = norm(k.p.gk) * (k.p.traits.includes('wall') ? 1.12 : 1);
    const v = Math.hypot(b.vx, b.vy);
    // Slow or loose balls near the goalkeeper are simply cleared.
    if (v < 9 && b.z < 1.6 && dist(b.x, b.y, k.x, k.y) < 1.25 && this.lastTouchSide === 0) {
      this.events.push({ t: 'save', by: k.key, held: true });
      this.finish({ kind: 'lost', x: LENGTH - 4, why: 'saved' });
      return true;
    }
    if (px < k.x && b.x >= k.x && !this.keeperTried) {
      this.keeperTried = true;
      const t = (k.x - px) / Math.max(1e-6, b.x - px);
      const y = lerp(py, b.y, t);
      const dy = Math.abs(y - k.y);
      const reach = lerp(0.95, 1.5, skill) * this.tune.keeperReach;
      const high = b.z > 1.75 ? lerp(0.45, 0.8, skill) : 1;
      if (dy < reach * high && b.z < 2.45) {
        const p = clamp(1.2 - (v - 12) * 0.016 - (dy / reach) * 0.28 + (skill - 0.5) * 0.3, 0.25, 0.97);
        if (this.rng.chance(p)) {
          k.state = 'dive';
          k.t = 0.7;
          k.dy = Math.sign(y - k.y) || 1;
          const held = this.rng.chance(clamp(0.12 + skill * 0.3 - (v - 14) * 0.015, 0.08, 0.5));
          this.events.push({ t: 'save', by: k.key, held });
          this.lastTouchSide = 1;
          if (held) this.finish({ kind: 'lost', x: LENGTH - 5, why: 'saved' });
          else if (!this.opt.shootout && !this.opt.tutorial && this.rng.chance(0.5)) {
            // The pads send it onto a scrambling defender's foot.
            this.events.push({ t: 'foot', by: k.key });
            this.finish({ kind: 'corner', x: LENGTH - 8, why: 'foot' });
          } else {
            // Pads send it back into the circle, usually to one side.
            const side = this.rng.chance(0.5) ? 1 : -1;
            const a = Math.PI + side * this.rng.range(0.35, 1.2);
            const s = this.rng.range(5, 10);
            b.x = k.x - 0.4;
            b.vx = Math.cos(a) * s;
            b.vy = Math.sin(a) * s;
            b.vz = 0;
            b.z = 0;
            this.flight = null;
            this.looseFor = 0;
          }
          return true;
        }
      }
      if (dy < 2.4) {
        k.state = 'dive';
        k.t = 0.8;
        k.dy = Math.sign(y - k.y) || 1;
      }
    }
    if (b.x < k.x - 2) this.keeperTried = false;
    return false;
  }
  private keeperTried = false;

  private crossLine(px: number, py: number): void {
    const b = this.ball;
    const t = (LENGTH - px) / Math.max(1e-6, b.x - px);
    const y = lerp(py, b.y, t);
    const wide = Math.abs(y - CY);
    const post = Math.abs(wide - GOAL_HALF) < 0.09 && b.z < GOAL_H;
    const bar = Math.abs(b.z - GOAL_H) < 0.08 && wide < GOAL_HALF;
    if (post || bar) {
      this.events.push({ t: 'woodwork' });
      b.x = LENGTH - 0.3;
      b.vx = -Math.abs(b.vx) * this.rng.range(0.3, 0.55);
      b.vy = this.rng.range(-4, 4);
      b.vz = 0;
      this.flight = null;
      return;
    }
    if (wide < GOAL_HALF && b.z < GOAL_H) {
      if (this.lastTouchSide === 1 && !goalCounts(this.lastAttackerTouch)) return this.out('wide');
      if (!goalCounts(this.lastAttackerTouch)) {
        this.events.push({ t: 'nogoal' });
        this.finish({ kind: 'lost', x: LENGTH - 15, why: 'nogoal' });
        return;
      }
      const by = this.lastAttackerTouch!.key;
      const type = this.flight?.stroke.type ?? 'push';
      const assist = this.assistFrom !== null && this.assistFrom !== by ? this.assistFrom : null;
      this.events.push({ t: 'goal', by, assist, type });
      this.finish({
        kind: 'goal', x: LENGTH, why: 'goal', scorer: this.actors[by]!.p.id,
        assist: assist === null ? null : this.actors[assist]!.p.id, strokeType: type,
      });
      return;
    }
    this.out(b.z >= GOAL_H && wide < GOAL_HALF ? 'over' : 'wide');
  }

  private out(how: 'wide' | 'side' | 'over'): void {
    const b = this.ball;
    if (this.lastTouchSide === 1 && !this.opt.shootout) {
      // Off a defender: the attack keeps it. Behind the goal line it restarts on the 23 metre line.
      if (how === 'side') this.restart(clamp(b.x, 8, LENGTH - 16), b.y < CY ? 2.5 : WIDTH - 2.5, 'self-pass');
      else {
        this.events.push({ t: 'long' });
        this.restart(LENGTH - LINE_23, b.y < CY ? CY - 9 : CY + 9, 'long');
      }
      return;
    }
    this.events.push({ t: 'out', how });
    this.finish({ kind: 'lost', x: how === 'side' ? b.x : LENGTH - 15, why: how === 'side' ? 'side' : 'wide' });
  }

  /** Free hit or long corner: opponents retreat, the clock waits, and the taker may play it to themselves. */
  private restart(x: number, y: number, kind: RestartKind): void {
    const taker = this.nearest(0, x, y) ?? this.actors.find((a) => a.side === 0 && a.role !== 'GK')!;
    // Free hits this close must be taken outside the circle, or they are too easy to blast in.
    if (goalDist(x, y) < 17.5) x = LENGTH - 17.5 - Math.max(0, 1);
    taker.x = x;
    taker.y = clamp(y, 2, WIDTH - 2);
    taker.vx = taker.vy = 0;
    for (const a of this.actors) {
      if (a.gone) continue;
      if (a.state !== 'run') {
        a.state = 'run';
        a.t = 0;
      }
      a.cool = Math.max(a.cool, 0.5);
    }
    this.pending = null;
    this.queued = null;
    this.keeperTried = false;
    this.evade = 0;
    this.dodgeCool = 0;
    this.assistFrom = null;
    this.give(taker, true);
    for (const a of this.actors) if (a.side === 0 && a !== taker && a.role !== 'GK') this.pickRun(a);
    this.clearSpace(taker, 6);
    this.placeKeeper();
    this.phase = 'ready';
    (this.opt as { restart: RestartKind }).restart = kind;
  }

  private contacts(px: number, py: number, v: number): void {
    const b = this.ball;
    const f = this.flight;
    if (b.z > 1.5) return;

    // Attackers first: a pass that reaches its target is trapped, struck first time, or deflected.
    let first: Actor | null = null;
    let fd = 9;
    for (const a of this.actors) {
      if (a.side !== 0 || a.role === 'GK' || a.state === 'stun') continue;
      if (f && f.by === a.key && f.age < 0.35) continue;
      if (f && f.stroke.shot) continue;
      const d = segDist(a.x, a.y, px, py, b.x, b.y).d;
      const reach = f && f.to === a.key ? TRAP_REACH : 0.85;
      if (d < reach && d < fd) {
        first = a;
        fd = d;
      }
    }
    // Defenders contest anything near them. A target already on the ball shields it from a late challenge.
    for (const d of this.actors) {
      if (d.side !== 1 || d.role === 'GK' || d.state === 'stun') continue;
      const s = segDist(d.x, d.y, px, py, b.x, b.y);
      if (f) {
        if (f.age < 0.05 || f.tried.has(d.key)) continue;
        const reach = f.stroke.shot ? 0.85 : this.cutReach(d);
        if (s.d >= reach) continue;
        f.tried.add(d.key);
        const lazy = f.age < this.tune.lag * 0.6 ? 0.55 : 1;
        const p = this.cutChance(d, v) * lazy * (first ? 0.35 : 1) * (f.stroke.shot ? 0.8 : 1);
        if (!this.rng.chance(p)) continue;
        if (f.stroke.shot) {
          this.lastTouchSide = 1;
          if (inCircle(d.x, d.y) && this.rng.chance(0.85)) {
            this.events.push({ t: 'foot', by: d.key });
            this.finish({ kind: 'corner', x: LENGTH - 10, why: 'foot' });
            return;
          }
          this.events.push({ t: 'block', by: d.key });
          const a = this.rng.range(1.7, 4.6);
          const sp = v * this.rng.range(0.2, 0.42);
          b.vx = Math.cos(a) * sp;
          b.vy = Math.sin(a) * sp;
          b.vz = 0;
          this.flight = null;
          return;
        }
        this.lastTouchSide = 1;
        if (inCircle(d.x, d.y) && this.rng.chance(0.48 + v * 0.008)) {
          // A hard ball into a crowded circle often finds a foot. That is a corner.
          this.events.push({ t: 'foot', by: d.key });
          this.finish({ kind: 'corner', x: d.x, why: 'foot' });
          return;
        }
        this.events.push({ t: 'intercept', by: d.key });
        b.x = d.x;
        b.y = d.y;
        this.finish({ kind: 'lost', x: d.x, why: 'intercepted' });
        return;
      }
      if (s.d < 0.85 && this.looseFor > 0.12) {
        const rival = first && fd < s.d;
        if (rival) continue;
        this.events.push({ t: 'intercept', by: d.key });
        this.finish({ kind: 'lost', x: d.x, why: 'loose' });
        return;
      }
    }
    if (!first) {
      if (f && v < 0.6) this.flight = null;
      if (!f && this.looseFor > 5) this.finish({ kind: 'lost', x: b.x, why: 'loose' });
      return;
    }

    const heat = f ? f.stroke.heat * clamp(v / f.stroke.speed, 0.4, 1) : 0.1;
    if (f && this.time - this.tapAt < 0.32 && inCircle(first.x, first.y)) {
      this.deflect(first, v);
      return;
    }
    if (this.queued && f) {
      const q = this.queued;
      this.queued = null;
      this.give(first);
      this.stats.completed++;
      this.beginStrike(first, q, true);
      return;
    }
    this.queued = null;
    const touch = norm(first.p.stk) + (first.p.traits.includes('magnet') ? 0.25 : 0);
    const fumble = f ? clamp(heat * 0.36 * (1.15 - touch), 0, 0.4) * (this.opt.tutorial ? 0 : 1) : 0;
    if (f) this.stats.completed++;
    if (this.rng.chance(fumble)) {
      this.events.push({ t: 'trap', by: first.key, clean: false });
      this.touch(first);
      const a = Math.atan2(b.vy, b.vx) + this.rng.range(-0.8, 0.8);
      const s = Math.min(4.5, v * 0.25);
      b.vx = Math.cos(a) * s;
      b.vy = Math.sin(a) * s;
      b.vz = 0;
      b.z = 0;
      this.flight = null;
      this.looseFor = 0;
      first.state = 'stun';
      first.t = 0.12;
      return;
    }
    this.events.push({ t: 'trap', by: first.key, clean: true });
    this.give(first);
  }

  private deflect(a: Actor, v: number): void {
    const early = this.time - this.tapAt;
    // Perfect is a tap about a tenth of a second before the ball arrives.
    const timing = 1 - clamp(Math.abs(early - 0.09) / 0.22, 0, 1);
    const skill = norm(a.p.sho) + (a.p.traits.includes('poacher') ? 0.2 : 0);
    const k = this.keeper();
    const corner = k.y > CY ? CY - GOAL_HALF * 0.62 : CY + GOAL_HALF * 0.62;
    const ang = Math.atan2(corner - a.y, LENGTH - a.x);
    const err = lerp(0.3, 0.05, timing) * lerp(1.3, 0.7, skill);
    this.stats.completed++;
    this.stats.shots++;
    this.tapAt = -9;
    this.queued = null;
    const s: Stroke = {
      type: 'deflect', shot: true, angle: ang, speed: clamp(v * 0.9, 13, 25), vz: this.rng.range(0, 2.4),
      windup: 0, error: err, heat: 0.5,
    };
    const b = this.ball;
    b.x = a.x;
    b.y = a.y;
    a.state = 'strike';
    a.t = 0.3;
    // Count it once: release() adds a shot as well.
    this.stats.shots--;
    this.release(a, s);
  }

  // ---- tackles --------------------------------------------------------------------------------

  private duels(): void {
    const c = this.carrier();
    if (!c) return;
    const k = this.keeper();
    if (dist(k.x, k.y, c.x, c.y) < 1.35 && k.state !== 'stun' && k.state !== 'dive') {
      // The goalkeeper is a tackler too, once an attacker comes too close.
      if (this.evade > 0) {
        k.state = 'stun';
        k.t = 1.1;
        this.events.push({ t: 'beaten', by: k.key });
      } else {
        const p = clamp(0.62 + (norm(k.p.gk) - norm(c.p.stk)) * 0.4, 0.3, 0.9);
        if (this.rng.chance(p)) {
          this.events.push({ t: 'save', by: k.key, held: true });
          this.finish({ kind: 'lost', x: LENGTH - 5, why: 'saved' });
          return;
        }
        if (this.rng.chance(0.4)) {
          this.foul(k, c, true);
          return;
        }
        k.state = 'stun';
        k.t = 0.9;
      }
    }
    if (this.truce) return;
    let busy = this.actors.filter((a) => a.side === 1 && (a.state === 'windup' || a.state === 'lunge')).length;
    for (const d of this.actors) {
      if (d.side !== 1 || d.role === 'GK' || d.gone) continue;
      const gap = dist(d.x, d.y, c.x, c.y);
      if (d.state === 'run' && d.cool <= 0 && gap < 2.9 && busy < this.tune.lungers) {
        d.state = 'windup';
        d.t = this.tune.windup * (this.opt.tutorial ? 1.5 : 1);
        busy++;
        this.events.push({ t: 'windup', by: d.key });
      } else if (d.state === 'windup' && gap > 4.6) {
        d.state = 'run';
        d.t = 0;
        d.cool = 0.4;
      } else if (d.state === 'lunge' && gap < 1.2) {
        this.resolveLunge(d, c);
        if (this.phase !== 'live' || !this.carrier()) return;
      }
    }
  }

  private resolveLunge(d: Actor, c: Actor): void {
    const edge = norm(d.p.tac) - norm(c.p.stk);
    const dive = d.p.traits.includes('hothead') ? 1.5 : 1;
    if (this.evade > 0) {
      d.state = 'stun';
      d.t = lerp(1.3, 0.8, this.opt.level);
      d.cool = 1.6;
      if (this.rng.chance((inCircle(c.x, c.y) ? 0.5 : 0.2) * dive)) {
        this.foul(d, c, false);
        return;
      }
      this.events.push({ t: 'beaten', by: d.key });
      return;
    }
    const sprint = this.sprint > 0 ? 0.06 : 0;
    const win = clamp(0.74 + edge * 0.35 + sprint - (inCircle(c.x, c.y) ? 0.14 : 0), 0.42, 0.93);
    const r = this.rng.next();
    if (r < win) {
      if (inCircle(c.x, c.y) && !this.opt.shootout && this.rng.chance(0.4)) {
        // Desperate defending in the circle: the ball comes off a foot.
        this.events.push({ t: 'foot', by: d.key });
        this.finish({ kind: 'corner', x: c.x, why: 'foot' });
        return;
      }
      this.events.push({ t: 'tackle', by: d.key, on: c.key });
      this.finish({ kind: 'lost', x: c.x, why: 'tackled' });
    } else if (r < win + (1 - win) * 0.6 * dive) {
      this.foul(d, c, false);
    } else {
      d.state = 'stun';
      d.t = 0.8;
      d.cool = 1.4;
      this.events.push({ t: 'ride', by: d.key, on: c.key });
    }
  }

  private foul(d: Actor, c: Actor, byKeeper: boolean): void {
    const circle = inCircle(c.x, c.y);
    const covered = this.actors.some(
      (o) => o !== d && !o.gone && o.side === 1 && o.role !== 'GK' && o.x > c.x - 0.5 && Math.abs(o.y - lerp(c.y, CY, 0.4)) < 4.5,
    );
    const stroke = circle && (byKeeper || (!covered && goalDist(c.x, c.y) < 10));
    this.events.push({ t: 'foul', by: d.key, on: c.key, inCircle: circle, stroke });
    if (!byKeeper && !this.opt.tutorial) {
      const heat = d.p.traits.includes('hothead') ? 1.8 : 1;
      const r = this.rng.next() / heat;
      const card: Card | null = r < 0.006 ? 'red' : r < 0.05 ? 'yellow' : r < 0.17 ? 'green' : null;
      if (card) {
        this.events.push({ t: 'card', by: d.key, card });
        d.mark = -1;
        if (!stroke && !circle) this.removeActor(d);
      }
    }
    if (this.opt.shootout) {
      this.finish({ kind: 'stroke', x: c.x, why: 'foul' });
      return;
    }
    if (stroke) this.finish({ kind: 'stroke', x: c.x, why: 'foul' });
    else if (circle) this.finish({ kind: 'corner', x: c.x, why: 'foul' });
    else this.restart(c.x, c.y, 'self-pass');
  }

  /** A carded defender walks off at once. The actor stays in the list so that keys keep their meaning. */
  private removeActor(d: Actor): void {
    d.gone = true;
    d.state = 'stun';
    d.t = 1e9;
    d.x = d.tx = 45;
    d.y = d.ty = -6;
  }

  // ---- ending ---------------------------------------------------------------------------------

  private checkClock(): void {
    if (this.clock > 0) {
      const lost = this.liveTime > 45 && !this.opt.shootout;
      if (lost) this.finish({ kind: 'timeout', x: this.ball.x, why: 'slow' });
      return;
    }
    // A shot already struck when the hooter sounds is allowed to finish.
    if (this.flight?.stroke.shot && Math.hypot(this.ball.vx, this.ball.vy) > 4) return;
    if (this.pending?.stroke.shot) return;
    this.clock = 0;
    this.events.push({ t: 'hooter' });
    this.finish({ kind: 'time', x: this.ball.x, why: 'hooter' });
  }

  private finish(r: LiveResult): void {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.result = r;
  }

  takeEvents(): LiveEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }
}
