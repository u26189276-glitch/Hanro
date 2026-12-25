import { audio } from '../../audio/audio';
import { clamp, lerp } from '../../core/math';
import type { OppLine } from '../../match/director';
import {
  CORNER_DEFENCES, CornerDuel, ROUTINES, SaveDuel, ShotDuel, TackleDuel, type CornerSetup, type Routine, type SaveSetup, type ShotSetup, type TackleSetup,
} from '../../match/duels';
import { CY, GOAL_H, GOAL_HALF, LENGTH } from '../../match/pitch';
import type { MatchPlayer } from '../../match/types';
import type { GoalFrame } from '../../render/goalScene';
import { P } from '../../render/palette';
import { sheetKey, type DrawActor, type PitchFrame } from '../../render/pitchScene';
import type { AnimName } from '../../render/sprites';
import { button, h } from '../dom';
import type { Handler } from '../input';
import { Ambient } from './ambient';
import { AnimBook } from './anim';
import type { Ctx, Mode } from './ctx';

const blank = (camX: number, camY: number): PitchFrame => ({
  actors: [], ball: { x: 0, y: 0, z: 0 }, focus: -1, aim: null, warn: null, ring: null, arrow: null, camX, camY, slow: 0,
});
const ambientFor = (c: Ctx): Ambient => new Ambient(c.dir.onPitch(0), c.dir.onPitch(1), c.dir.m.us.formation, c.dir.m.them.formation);

// ---- their attack, as commentary --------------------------------------------------------------

export class OppMode implements Mode {
  finished = false;
  private amb: Ambient;
  private book = new AnimBook();
  private i = -1;
  private wait = 0.15;
  private time = 0;

  constructor(private c: Ctx, private lines: OppLine[], startX: number) {
    this.amb = ambientFor(c);
    this.amb.place(startX, lines[0]?.y ?? CY);
    c.stage.show('pitch');
    c.hud.camera('pitch');
    c.stage.pitch.snapCamera();
    c.stage.pitch.clearBits();
    c.hud.clearFeed();
    c.hud.hideBanner();
    c.hud.showLift(false);
  }
  handler: Handler = {
    down: () => (this.wait = Math.min(this.wait, 0.05)),
    key: (a, d) => {
      if (d && (a === 'aim' || a === 'right')) this.wait = Math.min(this.wait, 0.05);
    },
  };

  update(dt: number): void {
    this.time += dt;
    this.wait -= dt;
    if (this.wait <= 0) {
      this.i++;
      const l = this.lines[this.i];
      if (!l) {
        this.finished = true;
        return;
      }
      this.c.hud.say(l.text, l.tone);
      const ours = l.tone === 'good';
      this.amb.playTo(ours ? 0 : 1, l.x, l.y);
      if (l.tone === 'plain') audio.strike('slap', 0.35);
      else if (l.tone === 'danger') {
        audio.strike('hit', 0.6);
        audio.swell(0.35, 0.8);
      } else if (l.tone === 'good') audio.tackle();
      else if (l.x === 0) audio.goal(false);
      else audio.whistle('double');
      this.wait = l.tone === 'bad' ? 1.5 : 1.05 + l.text.length * 0.007;
    }
    this.amb.step(dt * 1.15, this.time);
    const f = blank(this.amb.ball.x - 6, this.amb.ball.y);
    f.actors = this.amb.draw(this.book, dt);
    f.ball = this.amb.ball;
    this.c.stage.pitch.draw(f, dt);
    this.c.hud.update(this.c.dir, this.c.dir.clock);
  }
}

// ---- tackle -----------------------------------------------------------------------------------

export class TackleMode implements Mode {
  finished = false;
  readonly duel: TackleDuel;
  private amb: Ambient;
  private book = new AnimBook();
  private time = 0;
  private after = 0;
  private att = { x: 42, y: CY };
  private def = { x: 24, y: CY };
  private seen = -1;
  private from: { x: number; y: number } | null = null;

  constructor(private c: Ctx, private s: TackleSetup) {
    this.duel = new TackleDuel(s);
    this.amb = ambientFor(c);
    this.amb.place(44, CY);
    c.stage.show('pitch');
    c.hud.camera('pitch');
    c.stage.pitch.snapCamera();
    c.hud.clearFeed();
    c.hud.showLift(false);
    c.hud.banner('MAKE THE TACKLE', 'plain', `${s.defender.short} v ${s.attacker.short}`, 1000);
  }
  handler: Handler = {
    down: (p) => {
      this.from = p;
      if (this.after) this.after = Math.min(this.after, 0.1);
    },
    move: (p, on) => {
      if (on && this.from && Math.abs(p.y - this.from.y) > 14) {
        this.commit(p.y < this.from.y ? -1 : 1);
        this.from = null;
      }
    },
    up: () => (this.from = null),
    key: (a, d) => {
      if (d && a === 'up') this.commit(-1);
      if (d && a === 'down') this.commit(1);
    },
  };
  private commit(dir: -1 | 1): void {
    if (this.duel.done || this.duel.time < 0.35) return;
    this.duel.commit(dir);
    this.settle();
  }

  private settle(): void {
    const { hud, stage } = this.c;
    const o = this.duel.outcome!;
    const early = this.duel.time < this.duel.realMove.at;
    this.after = 1.15;
    if (o === 'won') {
      audio.tackle();
      this.c.freeze(0.09);
      stage.pitch.kick(4);
      stage.pitch.spray(this.def.x + 1, this.def.y, 1, 0, 18);
      stage.pitch.cheer(0.8);
      audio.swell(0.6, 1);
      hud.banner('WON IT!', 'good', 'Counter attack', 1200);
    } else if (o === 'held') hud.banner('HELD UP', 'good', 'They run out of room', 1200);
    else if (o === 'foul') {
      audio.whistle('double');
      hud.banner('TOO LATE', 'bad', 'Foul in the circle', 1200);
    } else {
      audio.dodge();
      hud.banner('BEATEN', 'bad', early ? 'That was the dummy' : this.duel.chosen ? 'Wrong way' : 'Too slow', 1200);
    }
  }

  update(dt: number): void {
    this.time += dt;
    const d = this.duel;
    if (!d.done) {
      d.step(dt);
      if (d.done) this.settle();
    } else {
      this.after -= dt;
      if (this.after <= 0) this.finished = true;
    }
    const m = d.current();
    const k = m ? d.moves.indexOf(m) : -1;
    if (k >= 0 && k !== this.seen) {
      this.seen = k;
      if (m!.real) audio.warn();
      else audio.dodge();
    }
    const real = d.realMove;
    const pre = clamp(d.time / real.at, 0, 1);
    let ay = CY + Math.sin(this.time * 3) * 0.3;
    let ax = lerp(42, this.def.x + 4.2, pre ** 0.8);
    if (m && !m.real) ay += m.dir * Math.sin(clamp((d.time - m.at) / 0.3, 0, 1) * Math.PI) * 1.5;
    if (d.time >= real.at) {
      const t = (d.done ? 1.15 - this.after : 0) + (d.time - real.at);
      const gone = d.outcome === 'beaten' || (!d.done && t > 0);
      ay = CY + real.dir * Math.min(3.6, t * 7.5);
      ax = this.def.x + 4.2 - (gone || d.outcome === 'foul' ? t * 8 : Math.min(2.4, t * 5));
    }
    this.att = { x: ax, y: ay };
    if (d.done && d.chosen) this.def.y = lerp(this.def.y, CY + d.chosen * 2.6, 1 - Math.exp(-dt * 14));
    const won = d.outcome === 'won' || d.outcome === 'held';

    this.amb.ball = { x: this.att.x, y: this.att.y, z: 0 };
    this.amb.holder = null;
    this.amb.step(dt, this.time);
    const f = blank(this.def.x + 6, CY);
    // The two duellists replace their stand-ins in the crowd of players.
    f.actors = this.amb.draw(this.book, dt).filter((a) => {
      const id = Number(a.sheet.split('_')[1]);
      return !(a.side === 1 && id === this.s.attacker.id) && !(a.side === 0 && id === this.s.defender.id);
    }).filter((a) => Math.hypot(a.x - this.def.x, (a.y - CY) * 0.8) > 6);
    const attAnim: AnimName = won ? 'stun' : m ? 'dodge' : 'dribble';
    const defAnim: AnimName = !d.done ? 'windup' : d.outcome === 'won' ? 'lunge' : d.outcome === 'held' ? 'trap' : 'stun';
    const mk = (p: MatchPlayer, side: 0 | 1, x: number, y: number, face: 1 | -1, anim: AnimName, key: number): DrawActor => ({
      key, sheet: sheetKey(p.id, side), x, y, face, anim, time: this.book.play(key, anim, dt), side, star: p.star,
    });
    f.actors.push(mk(this.s.attacker, 1, this.att.x, this.att.y, -1, attAnim, 1), mk(this.s.defender, 0, this.def.x, this.def.y, 1, defAnim, 2));
    f.focus = 2;
    f.ball = won ? { x: this.def.x + 1.2, y: this.def.y + 0.4, z: 0 } : { x: this.att.x - 0.8, y: this.att.y + 0.4, z: 0 };
    if (!d.done && m) f.arrow = { x: this.att.x, y: this.att.y, dir: m.dir, real: m.real };
    this.c.stage.pitch.draw(f, dt);
    this.c.hud.prompt(d.done ? null : this.c.input.device === 'keys' ? 'Wait for the solid arrow, then press that way' : 'Wait for the solid arrow, then swipe that way');
  }
  exit(): void {
    this.c.hud.prompt(null);
  }
}

// ---- shared goal view -------------------------------------------------------------------------

function goalFrame(c: Ctx, keeper: MatchPlayer, side: 0 | 1, mode: 'shoot' | 'save'): GoalFrame {
  return {
    mode, keeper: c.person(keeper, side), keeperY: 0, gloves: { y: 0, z: 1 }, diving: 0, shooter: null, swing: 0,
    ball: { y: 0, z: 0, depth: 0 }, from: 0, reticle: null, marker: null, want: null, reach: 0, blockers: [], far: null, ripple: null,
  };
}

/** Aims and takes a shot from the spot or the top of the circle. */
export class ShotView {
  done = false;
  /** Seconds since the shot was struck, or -1. */
  private t = -1;
  private pressAt: { x: number; y: number; ay: number; az: number } | null = null;
  private frame: GoalFrame;
  private flightT: number;
  private shown = false;

  constructor(private c: Ctx, readonly duel: ShotDuel, private fire: () => void) {
    const s = duel.s;
    this.frame = goalFrame(c, s.keeper, 1, 'shoot');
    this.frame.shooter = c.person(s.shooter, 0);
    this.frame.from = s.kind === 'slip' ? -1.2 : 0;
    const them = c.dir.onPitch(1).filter((p) => p.pos === 'DF');
    this.frame.blockers = s.blockers.map((b, i) => ({ ...b, person: c.person(them[i % them.length] ?? s.keeper, 1) }));
    this.flightT = Math.max(0.3, s.flight * 0.85);
    c.stage.show('goal');
    c.hud.camera('shoot');
    c.hud.showLift(false);
  }
  handler: Handler = {
    down: (p) => {
      if (this.t >= 0) return;
      if (p.touch) this.pressAt = { x: p.x, y: p.y, ay: this.duel.aimY, az: this.duel.aimZ };
      else this.shoot();
    },
    move: (p, on) => {
      if (this.t >= 0) return;
      const goal = this.c.stage.goal;
      if (p.touch) {
        if (!on || !this.pressAt) return;
        const k = goal.layout('shoot').k / 1.25;
        this.duel.aim(this.pressAt.ay + (p.x - this.pressAt.x) / k, this.pressAt.az - (p.y - this.pressAt.y) / k);
      } else {
        const g = goal.fromScreen('shoot', p.x, p.y);
        this.duel.aim(g.y, g.z);
      }
    },
    up: (p) => {
      if (p.touch && this.pressAt) this.shoot();
      this.pressAt = null;
    },
    key: (a, d) => {
      if (d && a === 'aim') this.shoot();
    },
  };
  private shoot(): void {
    if (this.t >= 0 || this.duel.done || this.duel.time < 0.25) return;
    this.fire();
    this.t = 0;
  }

  /** `result` is what to celebrate; the caller decides what the outcome means. */
  update(dt: number, stepDuel: boolean): void {
    const d = this.duel;
    const f = this.frame;
    const { stage, input, hud } = this.c;
    if (this.t < 0) {
      const held = input.held;
      const vy = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
      const vz = (held.has('up') ? 1 : 0) - (held.has('down') ? 1 : 0);
      if (vy || vz) d.aim(d.aimY + vy * dt * 3.4, d.aimZ + vz * dt * 2.6);
      if (stepDuel) d.step(dt);
      if (d.done) this.t = 0;
      f.reticle = { y: d.aimY, z: d.aimZ, ring: d.ring(), low: d.s.maxZ < 1 };
      f.keeperY = d.lean;
      f.gloves = { y: d.lean, z: 1 };
      hud.prompt(input.device === 'touch' ? 'Drag to aim, let go when the ring is tight' : input.device === 'mouse' ? 'Aim, click when the ring is tight' : 'Arrows aim, Space when the ring is tight');
      hud.focus(1 - d.time / d.s.limit, true);
    } else {
      this.t += dt;
      hud.prompt(null);
      hud.focus(1, false);
      f.reticle = null;
      const slow = d.outcome === 'slow';
      const strike = 0.2;
      f.swing = slow ? 0 : clamp(this.t / (strike * 2), 0.01, 1);
      const p = slow ? 0 : clamp((this.t - strike) / this.flightT, 0, 1);
      if (this.t - dt < strike && this.t >= strike && !slow) {
        audio.strike(d.s.kind === 'hit' ? 'hit' : 'flick', 0.95);
        stage.goal.kick(2);
      }
      const lunge = clamp((p - 0.25) / 0.6, 0, 1);
      f.diving = lunge;
      const ease = 1 - (1 - lunge) ** 2;
      f.keeperY = lerp(d.lean, d.lean + (d.gloves.y - d.lean) * 0.55, ease);
      f.gloves = { y: lerp(d.lean, d.gloves.y, ease), z: lerp(1, d.gloves.z, ease) };
      f.ball = { y: d.hit.y, z: d.hit.z, depth: p };
      const landed = this.t - strike - this.flightT;
      if ((p >= 1 || slow) && !this.shown) {
        this.shown = true;
        this.land();
      }
      if (landed > 0 && !slow) this.bounce(landed);
      if (f.ripple) f.ripple.t = Math.max(0, f.ripple.t - dt * 1.3);
      if (landed > 1.35 || (slow && this.t > 1.1)) this.done = true;
    }
    stage.goal.draw(f, dt);
  }

  private bounce(t: number): void {
    const f = this.frame;
    const d = this.duel;
    const o = d.outcome!;
    const side = Math.sign(d.hit.y - f.keeperY) || 1;
    if (o === 'goal') f.ball = { y: d.hit.y, z: Math.max(0.08, d.hit.z - t * t * 5), depth: 1.02 };
    else if (o === 'wide') f.ball = { y: d.hit.y * (1 + t * 0.4), z: d.hit.z + t, depth: 1 + t * 0.1, hidden: t > 0.5 };
    else if (o === 'saved') f.ball = { y: f.gloves.y, z: f.gloves.z, depth: 0.98 };
    else f.ball = { y: d.hit.y + side * t * 5, z: Math.max(0.05, d.hit.z + t * 3 - t * t * 9), depth: Math.max(0.3, 1 - t * 0.8) };
  }

  private land(): void {
    const { hud, stage } = this.c;
    const d = this.duel;
    const p = stage.goal.toScreen('shoot', d.hit.y, d.hit.z);
    switch (d.outcome) {
      case 'goal':
        audio.goal(true);
        this.c.freeze(0.12);
        this.frame.ripple = { y: d.hit.y, z: d.hit.z, t: 1 };
        stage.goal.kick(6);
        stage.goal.burst(p, 50, [P.ball, P.white, ...this.c.colours[0]]);
        hud.banner('GOAL!', 'good', d.s.shooter.short, 1500);
        break;
      case 'saved':
      case 'parried':
        audio.save();
        this.c.freeze(0.07);
        stage.goal.kick(3);
        stage.goal.burst(p, 10, [P.water, P.white]);
        hud.banner('SAVED', 'bad', d.outcome === 'parried' ? 'Pushed away' : '', 1300);
        break;
      case 'post':
        audio.post();
        this.c.freeze(0.09);
        stage.goal.kick(5);
        hud.banner('OFF THE FRAME!', 'bad', '', 1300);
        break;
      case 'blocked':
        audio.tackle();
        stage.goal.kick(3);
        hud.banner('CHARGED DOWN', 'bad', 'A defender got there', 1300);
        break;
      case 'slow':
        audio.whistle('short');
        hud.banner('TOO SLOW', 'bad', d.s.kind === 'stroke' ? 'The whistle has gone' : 'The runner closed you down', 1100);
        break;
      default:
        hud.banner(d.hit.z > GOAL_H ? 'OVER THE BAR' : 'WIDE', 'bad', '', 1300);
        audio.swell(0.3, 0.6);
    }
  }
}

export class StrokeMode implements Mode {
  finished = false;
  private view: ShotView;
  readonly duel: ShotDuel;
  constructor(c: Ctx, s: ShotSetup) {
    this.duel = new ShotDuel(s);
    this.view = new ShotView(c, this.duel, () => this.duel.release());
    c.hud.clearFeed();
    c.hud.banner('PENALTY STROKE', 'plain', `${s.shooter.short} v ${s.keeper.short}`, 1100);
    audio.whistle('short');
  }
  get handler(): Handler {
    return this.view.handler;
  }
  update(dt: number): void {
    this.view.update(dt, true);
    this.finished = this.view.done;
  }
}

// ---- save -------------------------------------------------------------------------------------

export class SaveMode implements Mode {
  finished = false;
  readonly duel: SaveDuel;
  private f: GoalFrame;
  private after = 0;
  private struck = false;
  private farT = 0;
  constructor(private c: Ctx, private s: SaveSetup) {
    this.duel = new SaveDuel(s);
    this.f = goalFrame(c, s.keeper, 0, 'save');
    c.stage.show('goal');
    c.hud.camera('save');
    c.hud.clearFeed();
    c.hud.showLift(false);
    const title = s.kind === 'stroke' ? 'THEIR STROKE' : s.kind === 'corner' ? 'THEIR CORNER' : s.kind === 'shootout' ? 'THEIR ATTEMPT' : 'MAKE THE SAVE';
    c.hud.banner(title, 'plain', `${s.shooter.short} shoots`, 900);
  }
  private steer(p: { x: number; y: number }): void {
    const g = this.c.stage.goal.fromScreen('save', p.x, p.y);
    this.duel.steer(g.y, g.z);
  }
  handler: Handler = {
    down: (p) => {
      this.steer(p);
      if (this.duel.done) this.after = Math.min(this.after, 0.1);
    },
    move: (p) => this.steer(p),
  };

  update(dt: number): void {
    const d = this.duel;
    const { hud, stage, input } = this.c;
    const held = input.held;
    const vy = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
    const vz = (held.has('up') ? 1 : 0) - (held.has('down') ? 1 : 0);
    if (vy || vz) d.steer(d.want.y + vy * dt * 8, d.want.z + vz * dt * 6);
    const was = d.done;
    d.step(dt);
    const p = d.progress();
    if (p > 0 && !this.struck) {
      this.struck = true;
      this.farT = 0;
      audio.strike(this.s.kind === 'corner' ? 'flick' : 'hit', 0.9);
    }
    this.farT += dt;
    const f = this.f;
    f.gloves = { ...d.gloves };
    f.diving = clamp(Math.abs(d.gloves.y) / 1.2 + Math.abs(d.gloves.z - 1) * 0.5, 0, 1) * (this.struck ? 1 : 0.35);
    f.keeperY = d.gloves.y * 0.6;
    f.reach = d.reach;
    f.want = d.done ? null : { ...d.want };
    f.marker = this.struck && !d.done ? d.marker() : null;
    f.ball = { y: d.target.y, z: d.target.z, depth: p };
    f.far = { sheet: sheetKey(this.s.shooter.id, 1), anim: this.struck ? 'hit' : 'dribble', time: this.farT };
    if (d.done && !was) this.land();
    if (d.done) {
      this.after -= dt;
      const t = 1.2 - this.after;
      if (d.outcome === 'saved') f.ball = { y: d.gloves.y, z: d.gloves.z, depth: 1 };
      if (d.outcome === 'parried') f.ball = { y: d.target.y * (1 + t * 1.5), z: Math.max(0.1, d.target.z + t * 2 - t * t * 6), depth: 1 - t * 0.4, hidden: t > 0.7 };
      if (d.outcome === 'goal') f.ball = { y: d.target.y, z: Math.max(0.1, d.target.z - t * t * 5), depth: 1.1 };
      if (d.outcome === 'wide') f.ball.hidden = t > 0.2;
      if (f.ripple) f.ripple.t = Math.max(0, f.ripple.t - dt * 1.3);
      if (this.after <= 0) this.finished = true;
    }
    hud.prompt(d.done ? null : input.device === 'touch' ? 'Tap where the ball is going' : input.device === 'mouse' ? 'Move the gloves to the ball' : 'Arrows move the gloves');
    hud.player(this.s.keeper);
    stage.goal.draw(f, dt);
  }
  private land(): void {
    const d = this.duel;
    const { hud, stage } = this.c;
    this.after = 1.2;
    const at = stage.goal.toScreen('save', d.target.y, d.target.z);
    if (d.outcome === 'saved' || d.outcome === 'parried') {
      audio.save();
      audio.swell(0.8, 1.2);
      this.c.freeze(0.09);
      stage.goal.kick(4);
      stage.goal.burst(at, 18, [P.water, P.white, P.ball]);
      hud.banner(d.outcome === 'saved' ? 'SAVED!' : 'PUSHED AWAY!', 'good', this.s.keeper.short, 1300);
    } else if (d.outcome === 'wide') hud.banner('WIDE!', 'good', 'Never going in', 1200);
    else {
      audio.goal(false);
      this.f.ripple = { y: d.target.y, z: d.target.z, t: 1 };
      stage.goal.kick(4);
      hud.banner('GOAL AGAINST', 'bad', this.s.shooter.short, 1400);
    }
  }
  exit(): void {
    this.c.hud.prompt(null);
    this.c.hud.player(null);
  }
}

// ---- our penalty corner -----------------------------------------------------------------------

export class CornerMode implements Mode {
  finished = false;
  readonly duel: CornerDuel;
  private view: ShotView | null = null;
  private close: (() => void) | null = null;
  private book = new AnimBook();
  private time = 0;
  private stageT = 0;
  private last = 'choose';
  private after = 0;
  private bar: { el: HTMLElement; mark: HTMLElement } | null = null;
  private spots: { x: number; y: number }[];
  private cast: { p: MatchPlayer; side: 0 | 1; x: number; y: number; tx: number; ty: number; face: 1 | -1 }[] = [];

  constructor(private c: Ctx, private s: CornerSetup) {
    this.duel = new CornerDuel(s);
    c.stage.show('pitch');
    c.hud.camera('pitch');
    c.stage.pitch.snapCamera();
    c.stage.pitch.clearBits();
    c.hud.clearFeed();
    c.hud.showLift(false);
    // Injector, trapper, shooter, slip receiver, near-post tipper.
    this.spots = [
      { x: LENGTH - 0.6, y: CY - GOAL_HALF - 9 }, { x: LENGTH - 15.4, y: CY - 1 }, { x: LENGTH - 17.4, y: CY + 1.6 },
      { x: LENGTH - 14.4, y: CY - 7 }, { x: LENGTH - 12, y: CY - 10.5 },
    ];
    const ours = c.dir.onPitch(0).filter((p) => p.pos !== 'GK' && p !== s.injector && p !== s.trapper && p !== s.flicker);
    const put = (p: MatchPlayer | undefined, side: 0 | 1, x: number, y: number, face: 1 | -1): void => {
      if (p) this.cast.push({ p, side, x, y, tx: x, ty: y, face });
    };
    const sp = this.spots;
    put(s.injector, 0, sp[0]!.x, sp[0]!.y, -1);
    put(s.trapper, 0, sp[1]!.x, sp[1]!.y, 1);
    put(s.flicker, 0, sp[2]!.x, sp[2]!.y, 1);
    put(ours[0], 0, sp[3]!.x, sp[3]!.y, 1);
    put(ours[1], 0, sp[4]!.x, sp[4]!.y, 1);
    put(ours[2], 0, LENGTH - 13.5, CY + 10.5, 1);
    put(ours[3], 0, LENGTH - 27, CY, 1);
    put(s.keeper, 1, LENGTH - 1.2, CY, -1);
    const them = c.dir.onPitch(1).filter((p) => p.pos !== 'GK').sort((a, b) => (a.pos === 'DF' ? 0 : 1) - (b.pos === 'DF' ? 0 : 1));
    const d = s.defence;
    const ys = d === 'posts' ? [-2.6, 2.6, -4.2, 4.2] : d === 'box' ? [-1.8, 1.8, -3.4, 3.4] : d === 'wide' ? [-4.6, -3.4, -2.2, 2.6] : [-3.6, 2.4, 3.6, -2.4];
    ys.forEach((y, i) => put(them[i], 1, LENGTH - 0.5, CY + y, -1));
    void this.choose();
  }

  private async choose(): Promise<void> {
    await this.c.tip('corner');
    const s = this.s;
    const pick = (r: Routine): void => {
      this.close?.();
      this.close = null;
      this.duel.choose(r);
    };
    const strong = CORNER_DEFENCES[s.defence];
    const panel = h('div', { class: 'panel corner-pick', role: 'dialog', 'aria-label': 'Choose a corner routine' },
      h('h2', {}, 'Short corner'),
      h('p', { class: 'tell' }, strong.tell),
      h('div', { class: 'routines' }, (Object.keys(ROUTINES) as Routine[]).map((r, i) =>
        button([h('b', {}, ROUTINES[r].name), h('span', {}, ROUTINES[r].line)], { onclick: () => pick(r), kind: i === 0 ? 'main' : 'plain', class: 'routine', sound: 'ok' }))),
      h('p', { class: 'cast' }, `${s.injector.short} injects · ${s.trapper.short} traps · ${s.flicker.short} shoots`));
    this.close = this.c.hud.open(panel);
  }

  get handler(): Handler {
    if (this.view) return this.view.handler;
    return {
      down: () => this.tap(),
      key: (a, d) => {
        if (d && a === 'aim') this.tap();
      },
    };
  }
  private tap(): void {
    const d = this.duel;
    if (d.stage === 'done') {
      this.after = Math.min(this.after, 0.1);
      return;
    }
    if (d.stage !== 'inject' && d.stage !== 'trap' && d.stage !== 'tip') return;
    if (this.stageT < 0.18) return;
    const st = d.stage;
    d.tap();
    const q = st === 'inject' ? d.inject.quality : st === 'trap' ? d.trap.quality : d.tip!.quality;
    this.grade(q);
  }
  private grade(q: number): void {
    audio.tick(q >= 0.8);
    this.c.hud.banner(q >= 1 ? 'PERFECT' : q >= 0.8 ? 'GOOD' : q >= 0.4 ? 'SCRUFFY' : 'POOR', q >= 0.8 ? 'good' : 'bad', '', 600);
  }

  update(dt: number): void {
    const d = this.duel;
    this.time += dt;
    this.stageT += dt;
    if (d.stage !== this.last) this.enter(this.last, d.stage);
    if (this.view) {
      d.step(this.view && d.stage === 'shot' ? dt : 0);
      this.view.update(dt, false);
      if (this.view.done) this.finished = true;
      return;
    }
    const before = d.stage;
    d.step(dt);
    if (before !== d.stage && (before === 'inject' || before === 'trap') && this.stageT > 1.5) this.grade(0.1);
    this.drawPitch(dt);
    if (this.bar) this.bar.mark.style.left = `${(d.inject.pos() * 100).toFixed(1)}%`;
    if (d.stage === 'done') {
      this.after -= dt;
      if (this.after <= 0) this.finished = true;
    }
  }

  private enter(from: string, to: string): void {
    this.last = to;
    this.stageT = 0;
    const { hud, input } = this.c;
    const key = input.device === 'keys' ? 'Press Space' : 'Tap';
    if (from === 'inject') {
      this.bar?.el.remove();
      this.bar = null;
      audio.strike('slap', 0.6);
    }
    if (to === 'inject') {
      const mark = h('i', { class: 'mark' });
      const zone = this.duel.inject.zone * 100;
      const el = h('div', { class: 'timing' }, h('i', { class: 'zone', style: { left: `${50 - zone / 2}%`, width: `${zone}%` } }), mark);
      hud.root.append(el);
      this.bar = { el, mark };
      hud.prompt(`${key} in the middle to inject`);
    } else if (to === 'trap') hud.prompt(`${key} as the ring closes to trap`);
    else if (to === 'tip') hud.prompt(`${key} as the ring closes to tip it in`);
    else if (to === 'shot') {
      hud.prompt(null);
      audio.trap();
      this.view = new ShotView(this.c, this.duel.shot!, () => this.duel.release());
    } else if (to === 'done') {
      hud.prompt(null);
      this.after = 1.4;
      this.finaleOnPitch();
    }
  }

  private finaleOnPitch(): void {
    const { hud, stage } = this.c;
    const o = this.duel.outcome;
    if (o === 'goal') {
      audio.goal(true);
      this.c.freeze(0.12);
      stage.pitch.kick(6);
      stage.pitch.cheer(2);
      stage.pitch.ripple();
      stage.pitch.confetti(this.c.colours[0]);
      hud.banner('GOAL!', 'good', `Tipped in by ${this.s.flicker.short}`, 1700);
      this.after = 2;
    } else if (o === 'fumble') hud.banner('IT GOT AWAY', 'bad', 'The trap broke down', 1300);
    else if (o === 'wide') hud.banner('MISSED IT', 'bad', '', 1300);
    else {
      audio.save();
      hud.banner('SAVED', 'bad', '', 1300);
    }
  }

  private drawPitch(dt: number): void {
    const d = this.duel;
    const sp = this.spots;
    const f = blank(LENGTH - 11, CY - 2);
    const inj = sp[0]!;
    const trapAt = { x: sp[1]!.x + 0.8, y: sp[1]!.y + 0.3 };
    const tipAt = { x: LENGTH - 3.6, y: CY - 3.1 };
    let ball = { x: inj.x - 0.8, y: inj.y + 0.4, z: 0 };
    const run = d.stage === 'trap' || d.stage === 'tip' || d.stage === 'done';
    if (d.stage === 'trap') {
      const t = clamp(d.trap.time / d.trap.length, 0, 1.1);
      ball = { x: lerp(ball.x, trapAt.x, t), y: lerp(ball.y, trapAt.y, t), z: 0 };
      f.ring = { x: trapAt.x, y: trapAt.y, size: Math.max(0, d.trap.size()), good: Math.abs(d.trap.time - d.trap.length) < d.trap.window };
    } else if (d.stage === 'tip' && d.tip) {
      const t = clamp(d.tip.time / d.tip.length, 0, 1.05);
      ball = { x: lerp(trapAt.x, tipAt.x, t), y: lerp(trapAt.y, tipAt.y, t), z: 0 };
      f.ring = { x: tipAt.x, y: tipAt.y, size: Math.max(0, d.tip.size()), good: Math.abs(d.tip.time - d.tip.length) < d.tip.window };
    } else if (d.stage === 'done') {
      const t = clamp(this.stageT / 0.35, 0, 1);
      const o = d.outcome;
      if (o === 'fumble') ball = { x: trapAt.x - t * 5, y: trapAt.y + t * 3, z: 0 };
      else if (o === 'goal') ball = { x: lerp(tipAt.x, LENGTH + 0.9, t), y: lerp(tipAt.y, CY - 1.4, t), z: 0.4 };
      else if (o === 'wide') ball = { x: lerp(tipAt.x, LENGTH + 3, t), y: lerp(tipAt.y, CY - 6, t), z: 0 };
      else ball = { x: lerp(tipAt.x, LENGTH - 1.4, t), y: lerp(tipAt.y, CY - 1, t), z: 0 };
    }
    this.cast.forEach((a, i) => {
      if (run && a.side === 1 && a.p.pos !== 'GK' && (this.s.defence !== 'posts' || i > 9)) {
        a.tx = LENGTH - 11;
        a.ty = CY + (a.y - CY) * 0.8;
      }
      if (run && i === 4) {
        a.tx = tipAt.x - 0.6;
        a.ty = tipAt.y - 0.3;
      }
      if (d.stage === 'done' && d.outcome === 'goal') {
        a.tx = a.x;
        a.ty = a.y;
      }
      const dx = a.tx - a.x;
      const dy = a.ty - a.y;
      const dd = Math.hypot(dx, dy);
      const v = Math.min(8, dd * 5);
      if (dd > 0.05) {
        a.x += (dx / dd) * v * dt;
        a.y += (dy / dd) * v * dt;
      }
      let anim: AnimName = a.p.pos === 'GK' ? 'gkIdle' : v > 1 ? 'run' : 'idle';
      if (d.stage === 'done' && d.outcome === 'goal') anim = a.side === 0 ? 'cheer' : 'slump';
      else if (i === 0 && d.stage === 'trap') anim = 'push';
      else if (i === 1) anim = d.stage === 'tip' ? 'push' : 'trap';
      else if (i === 2) anim = 'windup';
      else if (i === 4 && d.stage === 'done') anim = 'push';
      f.actors.push({ key: i, sheet: sheetKey(a.p.id, a.side), x: a.x, y: a.y, face: a.face, anim, time: this.book.play(i, anim, dt), side: a.side, star: a.p.star });
    });
    f.focus = d.stage === 'tip' ? 4 : d.stage === 'trap' ? 1 : 0;
    f.ball = ball;
    this.c.stage.pitch.draw(f, dt);
  }

  exit(): void {
    this.close?.();
    this.bar?.el.remove();
    this.c.hud.prompt(null);
    this.c.hud.focus(1, false);
  }
}
