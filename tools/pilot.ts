import { Bot } from '../src/match/bot';
import type { LiveSim, MoveDir } from '../src/match/live';
import type { Aim } from '../src/match/types';
import { CORNER_DEFENCES, ROUTINES, type Routine } from '../src/match/duels';
import { GOAL_HALF } from '../src/match/pitch';
import { SX, SY } from '../src/render/ground';

/**
 * Plays a match in the browser through the real controls: it sends pointer or key events and clicks
 * buttons, and never calls the simulation itself. Loaded by tools/play.mjs from the dev server.
 */
type Any = any; // The pilot looks at private state on purpose.

export interface PilotLog { modes: Record<string, number>; outcomes: string[]; frames: number; slow: number; seconds: number }

export function pilot(app: Any, o: { skill?: number; keys?: boolean; touch?: boolean; want?: 'win' | 'draw' } = {}): PilotLog {
  const skill = o.skill ?? 0.6;
  const log: PilotLog = { modes: {}, outcomes: [], frames: 0, slow: 0, seconds: 0 };
  const bot = new Bot(skill, 77);
  let mode: Any = null;
  let started = 0;
  let last = performance.now();
  let gesture: { t: number; steps: { at: number; go: () => void }[] } | null = null;
  let acted = '';
  const wait = (steps: [number, () => void][]): void => {
    gesture = { t: performance.now(), steps: steps.map(([at, go]) => ({ at, go })) };
  };
  const unit = (): number => app.stage.view.u;
  let pressed = 0;
  const fire = (type: string, x: number, y: number): void => {
    if (type !== 'pointermove') pressed = type === 'pointerdown' ? 1 : 0;
    const el = document.querySelector('.touch');
    el?.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: o.touch ? 'touch' : 'mouse', clientX: x * unit(), clientY: y * unit(), button: type === 'pointermove' ? -1 : 0, buttons: pressed }));
  };
  const key = (code: string, down: boolean): void => void document.body.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true, cancelable: true }));
  const drag = (dx: number, dy: number, hold: number): void => {
    const x = app.stage.view.w / 2;
    const y = app.stage.view.h / 2;
    wait([[0, () => fire('pointerdown', x, y)], [30, () => fire('pointermove', x + dx * 0.5, y + dy * 0.5)], [hold * 0.6, () => fire('pointermove', x + dx, y + dy)], [hold, () => fire('pointerup', x + dx, y + dy)]]);
  };
  const press = (code: string, ms = 60): void => wait([[0, () => key(code, true)], [ms, () => key(code, false)]]);
  const move = (d: MoveDir): void => {
    if (o.keys) press({ up: 'ArrowUp', down: 'ArrowDown', back: 'ArrowLeft', sprint: 'ArrowRight' }[d]);
    else drag({ up: 0, down: 0, back: -30, sprint: 30 }[d], { up: -30, down: 30, back: 0, sprint: 0 }[d], 80);
  };
  const strike = (a: Aim): void => {
    if (o.keys) {
      // Hold the aim key, turn and set the power, then let go.
      wait([[0, () => key('Space', true)], ...(a.lift ? [[20, () => key('ShiftLeft', true)], [40, () => key('ShiftLeft', false)]] as [number, () => void][] : []),
        [200, () => { mode.keyAim && ((mode.keyAim.angle = a.angle), (mode.keyAim.power = a.power)); }], [420, () => key('Space', false)]]);
      return;
    }
    if (a.lift) (document.querySelector('.liftbtn') as HTMLElement | null)?.click();
    const len = 9 + a.power * 66;
    const x = Math.cos(a.angle) * SX;
    const y = Math.sin(a.angle) * SY;
    const k = -len / Math.hypot(x, y);
    drag(x * k, y * k, 340);
  };
  const tap = (): void => (o.keys ? press('Space', 50) : drag(0, 0, 50));

  const drive = (dt: number): void => {
    const sim: LiveSim = mode.sim;
    const hands = Object.create(sim, {
      strike: { value: (a: Aim) => (strike(a), true) }, move: { value: move }, tap: { value: tap },
    }) as LiveSim;
    if (sim.phase === 'over') return;
    const l = mode.lesson;
    if (l?.active) {
      // A free hit during the lesson waits for the player, like any other.
      if (!l.waiting) return sim.phase === 'ready' ? move('sprint') : undefined;
      if (l.step === 0) return move('sprint');
      if (l.step === 2) return move(sim.focusActor().y > 27 ? 'up' : 'down');
      const f = sim.focusActor();
      const list = sim.actors.filter((a) => a.side === 0 && a !== f && a.role !== 'GK').map((a) => {
        const d = Math.hypot(a.x - f.x, a.y - f.y);
        return { angle: Math.atan2(a.y - f.y, a.x - f.x), power: Math.min(0.9, 0.2 + d / 34), lift: false };
      }).map((aim) => ({ aim, pv: sim.preview(sim.assist(aim, 0.85)) })).filter((v) => v.pv.receiver !== null).sort((a, b) => a.pv.risk - b.pv.risk);
      if (l.step === 1 && list[0]) return strike(list[0].aim);
      if (l.step === 3) return strike({ angle: Math.atan2(27.5 + GOAL_HALF * 0.7 - f.y, 91.4 - f.x), power: 0.75, lift: false });
      return;
    }
    bot.update(hands, dt);
  };

  const goalXY = (cam: string, y: number, z: number): [number, number] => {
    const p = app.stage.goal.toScreen(cam, y, z);
    return [p.x, p.y];
  };
  const shot = (d: Any): void => {
    if (d.done || d.time < 0.3) return;
    const side = (d.s.shooter.id % 2 ? 1 : -1) * (d.time < 0.7 && d.s.limit > 1.6 ? -1 : 1);
    const z = d.s.maxZ < 1 ? 0.3 : 1.7;
    const y = side * GOAL_HALF * 0.78;
    const ready = d.time > Math.min(1, d.s.limit * 0.5) && (d.ring() < 0.35 || d.time > d.s.limit - 0.25);
    if (o.keys) {
      key(y > d.aimY ? 'ArrowRight' : 'ArrowLeft', Math.abs(y - d.aimY) > 0.2);
      key(y > d.aimY ? 'ArrowLeft' : 'ArrowRight', false);
      if (ready) press('Space');
      return;
    }
    const [x, py] = goalXY('shoot', y, z);
    if (o.touch) {
      if (!ready) return;
      const c = goalXY('shoot', d.aimY, d.aimZ);
      drag(x - c[0], py - c[1], 200);
      return;
    }
    fire('pointermove', x, py);
    if (ready) wait([[0, () => fire('pointerdown', x, py)], [60, () => fire('pointerup', x, py)]]);
  };

  const buttons = (): boolean => {
    const b = document.querySelector<HTMLElement>('.overlay-host .btn.main');
    if (!b) return false;
    if (document.querySelector('.corner-pick')) {
      const def = mode?.s?.defence;
      const want = ROUTINES[CORNER_DEFENCES[def as keyof typeof CORNER_DEFENCES].weak as Routine].name;
      ([...document.querySelectorAll<HTMLElement>('.routine')].find((x) => x.querySelector('b')?.textContent === want) ?? b).click();
    } else b.click();
    return true;
  };

  const loop = (): void => {
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;
    const m = app.match;
    if (!m) {
      if (log.frames) return;
      requestAnimationFrame(loop);
      return;
    }
    started ||= now;
    log.frames++;
    log.seconds = (now - started) / 1000;
    if (dt > 0.034) log.slow++;
    requestAnimationFrame(loop);
    if (gesture) {
      while (gesture && gesture.steps[0] && now - gesture.t >= gesture.steps[0].at) gesture.steps.shift()!.go();
      if (!gesture?.steps.length) gesture = null;
      return;
    }
    if (m.mode !== mode) {
      mode = m.mode;
      acted = '';
      if (mode) {
        const n = mode.constructor.name;
        log.modes[n] = (log.modes[n] ?? 0) + 1;
      }
    }
    if (document.querySelector('.overlay-host .btn.main')) {
      if (acted !== 'panel') {
        acted = 'panel';
        setTimeout(() => {
          buttons();
          acted = '';
        }, 900);
      }
      return;
    }
    if (!mode) return;
    if (mode.sim) return drive(dt);
    const d = mode.duel;
    if (!d) return;
    if (mode.duel.commit) {
      const c = d.current();
      if (c?.real && !d.done && d.time > c.at + 0.16) o.keys ? press(c.dir < 0 ? 'ArrowUp' : 'ArrowDown') : drag(0, c.dir * 30, 80);
    } else if (d.steer) {
      if (!d.done && d.time > d.strikeAt + 0.28) {
        const k = d.marker();
        if (o.keys) {
          key('ArrowRight', k.y - d.want.y > 0.15);
          key('ArrowLeft', k.y - d.want.y < -0.15);
          key('ArrowUp', k.z - d.want.z > 0.15);
          key('ArrowDown', k.z - d.want.z < -0.15);
        } else {
          const [x, y] = goalXY('save', k.y, k.z);
          fire(o.touch ? 'pointerdown' : 'pointermove', x, y);
          if (o.touch) fire('pointerup', x, y);
        }
      }
    } else if (d.stage) {
      if (d.stage === 'shot') shot(d.shot);
      else if (d.stage === 'inject' && d.inject.time > 0.4 && Math.abs(d.inject.pos() - 0.5) < 0.06) tap();
      else if (d.stage === 'trap' && Math.abs(d.trap.time - d.trap.length) < 0.05) tap();
      else if (d.stage === 'tip' && d.tip && Math.abs(d.tip.time - d.tip.length) < 0.05) tap();
    } else shot(d);
  };
  requestAnimationFrame(loop);
  return log;
}
