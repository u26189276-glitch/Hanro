import { audio } from '../../audio/audio';
import { clamp, lerp } from '../../core/math';
import { LiveSim, type LiveEvent, type LiveOptions, type MoveDir } from '../../match/live';
import { CY, LENGTH, inCircle, goalDist } from '../../match/pitch';
import type { Aim, StrokeType } from '../../match/types';
import { SX, SY } from '../../render/ground';
import type { DrawActor, PitchFrame } from '../../render/pitchScene';
import type { AnimName } from '../../render/sprites';
import type { Handler, PointerInfo } from '../input';
import { settings } from '../settings';
import { AnimBook, animFor, drawActor } from './anim';
import type { Ctx, Mode } from './ctx';
import { Lesson } from './lesson';

export const STROKE_NAMES: Record<StrokeType, string> = {
  push: 'PUSH', slap: 'SLAP', hit: 'HIT', aerial: 'AERIAL', reverse: 'REVERSE', flick: 'FLICK', deflect: 'TIP',
};
const DEAD = 9;
const FULL = 66;
const SWIPE_MS = 210;

interface Snap {
  actors: DrawActor[];
  ball: { x: number; y: number; z: number };
}

const WHY: Record<string, [string, string]> = {
  tackled: ['TACKLED', 'Swipe as the ! appears'], intercepted: ['CUT OUT', 'Crosses on the line mean danger'], blocked: ['BLOCKED', ''],
  saved: ['SAVED', ''], wide: ['WIDE', '15 metre hit'], side: ['OUT', 'Over the sideline'], nogoal: ['NO GOAL', 'Struck outside the circle'],
  loose: ['LOST IT', 'Loose ball'], hooter: ['HOOTER', ''], slow: ['TOO SLOW', 'Obstruction'], foul: ['', ''], foot: ['', ''],
};

/** One of our attacks, played live. */
export class DriveMode implements Mode {
  readonly sim: LiveSim;
  finished = false;
  private book = new AnimBook();
  private strokes = new Map<number, AnimName>();
  private press: { x: number; y: number; at: number } | null = null;
  private point = { x: 0, y: 0 };
  private keyAim: Aim | null = null;
  private keyAimAt = 0;
  private lift = false;
  private focus = 1;
  private focusOwner = -1;
  private after = 0;
  private tape: Snap[] = [];
  private tapeT = 0;
  private replay: { i: number } | null = null;
  private slow = 0;
  private lookX = 8;
  private time = 0;
  private lesson: Lesson | null;
  private warned = false;

  constructor(private c: Ctx, readonly opt: LiveOptions, private caption: string) {
    this.sim = new LiveSim(opt);
    this.lesson = opt.tutorial || (c.dir.m.tutorial && !c.lesson.done && !opt.shootout) ? new Lesson(c, this.sim) : null;
    c.stage.show('pitch');
    c.hud.camera('pitch');
    c.stage.pitch.snapCamera();
    c.stage.pitch.clearBits();
    c.hud.clearFeed();
    c.hud.showLift(true);
    c.hud.liftOn(false);
    if (opt.shootout) c.hud.banner('8 SECONDS', 'plain', opt.shootout.shooter.name, 1100);
    else if (!this.lesson) c.hud.banner(caption.toUpperCase(), 'plain', '', 900);
  }

  // ---- input ----------------------------------------------------------------------------------

  get handler(): Handler {
    return {
      down: (p) => {
        if (this.replay) return this.endReplay();
        if (this.sim.phase === 'over') {
          this.after = Math.min(this.after, 0.15);
          return;
        }
        this.press = { x: p.x, y: p.y, at: performance.now() };
        this.point = { x: p.x, y: p.y };
      },
      move: (p, on) => {
        if (on) this.point = { x: p.x, y: p.y };
      },
      up: (p) => this.release(p),
      cancel: () => {
        this.press = null;
        this.keyAim = null;
      },
      alt: () => this.toggleLift(),
      key: (a, down) => this.key(a, down),
    };
  }
  toggleLift(): void {
    this.lift = !this.lift;
    this.c.hud.liftOn(this.lift);
    audio.ui('move');
  }

  private dragAim(): { aim: Aim; len: number } {
    const p = this.press!;
    const s = settings.aimStyle === 'pull' ? -1 : 1;
    const dx = (this.point.x - p.x) * s;
    const dy = (this.point.y - p.y) * s;
    const len = Math.hypot(dx, dy);
    return { aim: { angle: Math.atan2(dy / SY, dx / SX), power: clamp((len - DEAD) / FULL, 0.02, 1), lift: this.lift }, len };
  }

  private release(p: PointerInfo): void {
    const press = this.press;
    if (!press) return;
    this.point = { x: p.x, y: p.y };
    const ms = performance.now() - press.at;
    const dx = p.x - press.x;
    const dy = p.y - press.y;
    const far = Math.hypot(dx, dy);
    if (ms < SWIPE_MS) {
      this.press = null;
      if (far > 13) {
        const dir: MoveDir = Math.abs(dy) > Math.abs(dx) * 0.9 ? (dy < 0 ? 'up' : 'down') : dx > 0 ? 'sprint' : 'back';
        this.doMove(dir);
      } else if (far < DEAD) this.doTap();
      return;
    }
    const { aim, len } = this.dragAim();
    this.press = null;
    if (len > DEAD + 2) this.strike(aim);
  }

  private doMove(dir: MoveDir): void {
    if (this.lesson && !this.lesson.allowMove(dir)) return;
    this.sim.move(dir);
  }
  /** The lesson lends a hand whatever the setting. */
  private get assistLevel(): number {
    return this.lesson?.active ? Math.max(0.85, settings.aimAssist) : settings.aimAssist;
  }
  private doTap(): void {
    if (this.sim.tapWindow()) this.sim.tap();
  }
  private strike(aim: Aim): void {
    const used = this.sim.assist(aim, this.assistLevel);
    if (this.lesson?.active) {
      const pv = this.sim.preview(used);
      if (!this.lesson.allowStrike(pv.receiver, pv.risk)) return;
    }
    if (this.sim.strike(used)) {
      this.lift = false;
      this.c.hud.liftOn(false);
    }
  }

  private key(a: string, down: boolean): void {
    if (this.replay) {
      if (down && (a === 'aim' || a === 'right')) this.endReplay();
      return;
    }
    if (this.sim.phase === 'over') {
      if (down && a === 'aim') this.after = Math.min(this.after, 0.15);
      return;
    }
    if (a === 'lift' && down) return this.toggleLift();
    if (a === 'aim') {
      if (down) {
        const f = this.sim.focusActor();
        const shot = inCircle(f.x, f.y);
        const k = this.sim.keeper();
        const y = shot ? CY + (k.y > CY ? -1.6 : 1.6) : f.y;
        this.keyAim = { angle: shot ? Math.atan2(y - f.y, LENGTH - f.x) : 0, power: shot ? 0.75 : 0.5, lift: this.lift };
        this.keyAimAt = performance.now();
      } else if (this.keyAim) {
        const quick = performance.now() - this.keyAimAt < 140;
        const aim = { ...this.keyAim, lift: this.lift };
        this.keyAim = null;
        if (quick) this.doTap();
        else this.strike(aim);
      }
      return;
    }
    if (!down || this.keyAim) return;
    const dir: Record<string, MoveDir> = { up: 'up', down: 'down', left: 'back', right: 'sprint' };
    if (dir[a]) this.doMove(dir[a]!);
  }

  private steer(dt: number): void {
    const held = this.c.input.held;
    const y = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
    const x = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
    if (this.keyAim) {
      // Turn in screen terms, so the line on screen moves evenly.
      this.keyAim.angle += y * dt * 1.7;
      this.keyAim.power = clamp(this.keyAim.power + x * dt * 0.8, 0.05, 1);
      this.sim.steerX = this.sim.steerY = 0;
      return;
    }
    this.sim.steerY = y;
    this.sim.steerX = x > 0 ? 0.6 : 0;
  }

  // ---- frame ----------------------------------------------------------------------------------

  private aiming(): Aim | null {
    if (this.keyAim && performance.now() - this.keyAimAt > 110) return { ...this.keyAim, lift: this.lift };
    if (this.press && performance.now() - this.press.at > 130) {
      const { aim, len } = this.dragAim();
      if (len > DEAD) return aim;
    }
    return null;
  }

  update(dt: number): void {
    this.time += dt;
    const { sim } = this;
    if (this.replay) return this.stepReplay(dt);
    this.steer(dt);

    const aim = sim.phase !== 'over' && sim.canAim() ? this.aiming() : null;
    const f = sim.focusActor();
    if (f.key !== this.focusOwner) {
      this.focusOwner = f.key;
      this.focus = 1;
    }
    const budget = sim.tune.focus * lerp(0.85, 1.2, clamp((f.p.ovr - 30) / 60, 0, 1));
    let scale = 1;
    if (aim && sim.phase === 'live') {
      this.focus = Math.max(0, this.focus - dt / budget);
      scale = this.focus > 0 ? 0.1 : 0.6;
    } else if (this.press || this.keyAim) scale = 0.35;
    else if (sim.threat()?.state === 'windup') scale = lerp(0.5, 0.92, this.opt.level);
    else if (sim.tapWindow()) scale = 0.45;
    if (this.lesson) scale *= this.lesson.update(dt, !!aim);
    if (sim.phase !== 'over') {
      const total = Math.min(dt, 0.05) * scale;
      const n = Math.max(1, Math.ceil(total * 60));
      for (let i = 0; i < n; i++) {
        sim.step(total / n);
        this.record(total / n);
        this.events();
        if ((sim as LiveSim).phase === 'over') break;
      }
    } else this.aftermath(dt);
    this.slow = lerp(this.slow, scale < 0.3 && sim.phase === 'live' ? 1 : 0, 1 - Math.exp(-dt * 14));
    this.present(dt, aim, sim.phase === 'over' ? 1 : scale);
  }

  private snap(dt: number): DrawActor[] {
    return this.sim.actors.map((a) => {
      const name = animFor(a, this.sim, this.strokes.get(a.key) ?? 'hit');
      const rate = name === 'run' || name === 'dribble' || name === 'gkRun' ? clamp(Math.hypot(a.vx, a.vy) / 7, 0.5, 1.4) : 1;
      return drawActor(a, name, this.book.play(a.key, name, dt, rate));
    });
  }
  private record(dt: number): void {
    this.tapeT += dt;
    if (this.tapeT < 1 / 40) return;
    this.tapeT = 0;
    const b = this.sim.ball;
    this.tape.push({ actors: this.snap(1 / 40), ball: { x: b.x, y: b.y, z: b.z } });
    if (this.tape.length > 150) this.tape.shift();
  }

  private present(dt: number, rawAim: Aim | null, scale: number): void {
    const { sim } = this;
    const { hud, stage } = this.c;
    const b = sim.ball;
    const focus = sim.focusActor();
    let draw: PitchFrame['aim'] = null;
    let ahead = 9;
    if (rawAim) {
      const aim = sim.assist(rawAim, this.assistLevel);
      const pv = sim.preview(aim);
      const end = pv.points[pv.points.length - 1];
      draw = {
        points: pv.points, risk: pv.risk, spread: pv.spread, shot: pv.shot, aerial: pv.type === 'aerial',
        receiver: pv.receiver !== null ? { x: sim.actors[pv.receiver]!.x, y: sim.actors[pv.receiver]!.y } : null,
        goal: pv.goal, keeperY: sim.keeper().y,
      };
      hud.strokeName(STROKE_NAMES[pv.type]);
      if (end) ahead = clamp((end.x - b.x) * 0.55, -6, 20);
    } else hud.strokeName('');
    this.lookX = lerp(this.lookX, ahead, 1 - Math.exp(-dt * 5));
    const threat = sim.threat();
    const tap = sim.tapWindow();
    const actors = sim.phase === 'over' ? this.snap(dt * scale) : (this.tape[this.tape.length - 1]?.actors ?? this.snap(0));
    // Between recorded frames, positions still move every frame.
    if (sim.phase !== 'over') {
      for (const [i, a] of sim.actors.entries()) {
        const d = actors[i]!;
        d.x = a.x;
        d.y = a.y;
        d.face = a.face;
      }
    }
    stage.pitch.draw({
      actors, ball: { x: b.x, y: b.y, z: b.z }, focus: sim.phase === 'over' ? -1 : focus.key, aim: draw,
      warn: threat?.state === 'windup' ? { key: threat.key, t: 1 - clamp(threat.t / sim.tune.windup, 0, 1) } : null,
      ring: tap ? { x: tap.x, y: tap.y, size: clamp(Math.hypot(b.x - tap.x, b.y - tap.y) / 5, 0, 1), good: Math.hypot(b.x - tap.x, b.y - tap.y) < 2.6 } : null,
      arrow: null, camX: b.x + this.lookX, camY: b.y, slow: this.slow,
    }, dt);
    hud.player(sim.phase === 'over' ? null : focus.p);
    hud.focus(this.focus, !!rawAim && sim.phase === 'live');
    if (this.opt.shootout) hud.setClock(`${Math.max(0, sim.clock).toFixed(1)}`, 'SO');
    else hud.update(this.c.dir, sim.clock);
    this.prompts(!!rawAim, !!tap);
  }

  private prompts(aiming: boolean, tap: boolean): void {
    const { hud, input } = this.c;
    const { sim } = this;
    if (this.lesson?.active) return hud.prompt(this.lesson.prompt());
    if (sim.phase === 'over') return hud.prompt(null);
    if (tap) return hud.prompt(input.device === 'keys' ? 'Tap the aim key to deflect' : 'TAP to deflect');
    if (sim.phase === 'ready' && !aiming) {
      const kind = this.opt.restart;
      const text = input.device === 'keys' ? 'Arrows to go, hold Space to aim' : 'Swipe to run, pull back to pass';
      const long = kind === 'self-pass' ? 'Free hit. Play it to yourself or pass' : kind === 'long' ? 'Long corner. Restart from the 23' : text;
      return hud.prompt(sim.time > 1.2 || kind !== 'open' ? long : null);
    }
    hud.prompt(null);
  }

  // ---- events ---------------------------------------------------------------------------------

  private events(): void {
    const { stage, hud, dir } = this.c;
    const pitch = stage.pitch;
    const { sim } = this;
    for (const e of sim.takeEvents() as LiveEvent[]) {
      const a = 'by' in e ? sim.actors[e.by]! : null;
      switch (e.t) {
        case 'strike': {
          audio.strike(e.type, e.power);
          this.strokes.set(e.by, e.type === 'push' || e.type === 'deflect' ? 'push' : e.type === 'flick' || e.type === 'aerial' ? 'flick' : 'hit');
          const d = Math.hypot(sim.ball.vx, sim.ball.vy) || 1;
          pitch.spray(a!.x + 0.6, a!.y, sim.ball.vx / d, sim.ball.vy / d, Math.round(4 + e.power * 16));
          if (e.type === 'hit' || e.type === 'reverse') {
            this.c.freeze(0.05);
            pitch.kick(2.2);
          }
          if (e.shot) audio.swell(0.45, 0.7);
          break;
        }
        case 'trap':
          audio.trap();
          pitch.spray(a!.x + 0.6, a!.y, 0.3, 0, e.clean ? 3 : 8);
          if (!e.clean) hud.banner('HEAVY TOUCH', 'bad', 'Hard balls are harder to trap', 900);
          break;
        case 'windup':
          audio.warn();
          break;
        case 'lunge':
          audio.dodge();
          break;
        case 'dodge':
          audio.dodge();
          pitch.spray(a!.x, a!.y, e.dir === 'back' ? 1 : -0.5, 0, 7);
          break;
        case 'beaten':
          pitch.spray(a!.x, a!.y, -1, 0, 6);
          if (sim.carrier()) audio.swell(0.3, 0.6);
          break;
        case 'ride':
          audio.tackle();
          pitch.kick(1.5);
          break;
        case 'tackle':
          audio.tackle();
          this.c.freeze(0.07);
          pitch.kick(3);
          pitch.spray(sim.ball.x, sim.ball.y, -1, 0, 14);
          break;
        case 'foul':
          audio.whistle(e.inCircle ? 'double' : 'short');
          audio.tackle();
          pitch.kick(2);
          if (!e.inCircle) hud.banner('FREE HIT', 'good', '', 900);
          break;
        case 'card':
          dir.card(1, a!.p.id, e.card, sim.clock);
          hud.banner(`${e.card.toUpperCase()} CARD`, 'good', `${a!.p.short} is off`, 1500);
          break;
        case 'intercept':
          audio.trap();
          break;
        case 'block':
          audio.tackle();
          pitch.kick(2);
          pitch.spray(sim.ball.x, sim.ball.y, -1, 0, 10);
          break;
        case 'foot':
          audio.whistle('double');
          pitch.kick(2);
          break;
        case 'save':
          audio.save();
          this.c.freeze(0.06);
          pitch.kick(2.5);
          pitch.cheer(0.5);
          pitch.spray(sim.ball.x, sim.ball.y, -1, 0, 12);
          if (!e.held) hud.banner('REBOUND!', 'plain', '', 700);
          break;
        case 'woodwork':
          audio.post();
          this.c.freeze(0.09);
          pitch.kick(4);
          hud.banner('OFF THE POST!', 'plain', '', 900);
          break;
        case 'nogoal':
          audio.whistle('short');
          break;
        case 'hooter':
          audio.hooter();
          break;
        case 'long':
          audio.whistle('short');
          break;
        case 'start':
          if (e.kind === 'centre') audio.whistle('short');
          break;
        case 'goal':
        case 'out':
          break;
      }
    }
    if (sim.phase === 'over' && !this.warned) {
      this.warned = true;
      this.press = null;
      this.keyAim = null;
      this.finale();
    }
  }

  private finale(): void {
    const { hud, stage, dir } = this.c;
    const r = this.sim.result!;
    const b = this.sim.ball;
    this.lesson?.end(r.kind === 'goal');
    if (r.kind === 'goal') {
      const s = this.sim.actors.find((a) => a.p.id === r.scorer)!;
      audio.goal(true);
      this.c.freeze(0.16);
      stage.pitch.kick(6);
      stage.pitch.cheer(2.4);
      stage.pitch.ripple();
      stage.pitch.spray(LENGTH + 0.6, b.y, -0.6, 0, 26);
      stage.pitch.confetti(this.c.colours[0]);
      b.x = LENGTH + 0.9;
      b.vx = b.vy = 0;
      for (const a of this.sim.actors) {
        a.state = a.side === 0 ? 'cheer' : 'slump';
        a.t = 99;
      }
      const score = this.opt.shootout ? dir.score : ([dir.score[0] + 1, dir.score[1]] as [number, number]);
      hud.update(dir, this.sim.clock, score);
      const lines: Record<string, string> = { reverse: 'on the reverse', flick: 'flicked in', hit: 'smashed home', slap: 'slapped in', push: 'pushed in', deflect: 'tipped in', aerial: '' };
      hud.banner('GOAL!', 'good', `${s.p.short}, ${lines[r.strokeType ?? 'push']}`, 2000);
      this.after = 2.0;
      return;
    }
    if (r.kind === 'corner') hud.banner('SHORT CORNER', 'good', r.why === 'foot' ? 'Off a foot in the circle' : 'Fouled in the circle', 1400);
    else if (r.kind === 'stroke') hud.banner('PENALTY STROKE', 'good', 'Clear chance denied', 1500);
    else {
      const [t, sub] = WHY[r.why] ?? ['', ''];
      if (t) hud.banner(t, 'bad', sub, 1200);
      if (r.why === 'wide') audio.swell(0.3, 0.6);
    }
    this.after = r.kind === 'lost' ? 1.15 : 1.4;
  }

  private aftermath(dt: number): void {
    const { sim } = this;
    this.after -= dt;
    const won = sim.result!.kind === 'goal';
    const b = sim.ball;
    if (won) {
      // Team-mates run to the scorer.
      const s = sim.actors.find((a) => a.p.id === sim.result!.scorer)!;
      for (const a of sim.actors) {
        if (a.side !== 0 || a.role === 'GK') continue;
        if (a === s) {
          a.x -= dt * 2.4;
          a.y += dt * (a.y < CY ? -1.5 : 1.5);
          continue;
        }
        const d = Math.hypot(s.x - a.x, s.y - a.y);
        if (d > 2.4) {
          a.x += ((s.x - a.x) / d) * 6 * dt;
          a.y += ((s.y - a.y) / d) * 6 * dt;
        }
      }
    } else if (b.owner < 0) {
      b.x = clamp(b.x + b.vx * dt * 0.6, 0, LENGTH + 4);
      b.y += b.vy * dt * 0.6;
      b.vx *= 0.94;
      b.vy *= 0.94;
      b.z = Math.max(0, b.z + b.vz * dt);
      b.vz -= 9.8 * dt;
    }
    if (this.after > 0) return;
    if (won && settings.replays && !settings.reducedMotion && !this.opt.shootout && this.tape.length > 40 && !this.replayed) {
      this.replayed = true;
      this.replay = { i: Math.max(0, this.tape.length - 92) };
      this.c.stage.pitch.clearBits();
      this.c.stage.pitch.snapCamera();
      this.c.hud.banner('REPLAY', 'plain', this.c.input.device === 'keys' ? '' : 'Tap to skip', 0);
      return;
    }
    this.finished = true;
  }
  private replayed = false;

  private stepReplay(dt: number): void {
    const r = this.replay!;
    const near = this.tape.length - r.i < 26;
    r.i += dt * 40 * (near ? 0.42 : 0.85);
    const s = this.tape[Math.min(this.tape.length - 1, Math.floor(r.i))]!;
    this.c.stage.pitch.draw({
      actors: s.actors, ball: s.ball, focus: -1, aim: null, warn: null, ring: null, arrow: null, camX: s.ball.x + 5, camY: s.ball.y, slow: 1,
    }, dt);
    if (r.i >= this.tape.length + 10) this.endReplay();
  }
  private endReplay(): void {
    this.replay = null;
    this.c.hud.hideBanner();
    this.finished = true;
  }

  exit(): void {
    this.c.hud.prompt(null);
    this.c.hud.strokeName('');
    this.c.hud.player(null);
    this.c.hud.focus(1, false);
    this.c.hud.showLift(false);
  }
  /** Kept for debugging and tests in the browser. */
  describe(): string {
    return `${this.caption} ${goalDist(this.sim.ball.x, this.sim.ball.y).toFixed(1)}m`;
  }
}
