import { audio } from '../../audio/audio';
import { Director, type MatchResult, type MatchSetup } from '../../match/director';
import { LENGTH } from '../../match/pitch';
import type { MatchPlayer, Side, Stance, Tempo } from '../../match/types';
import type { Person } from '../../render/goalScene';
import type { Venue } from '../../render/ground';
import { lookFrom } from '../../render/looks';
import type { Stage } from '../../render/stage';
import { badge, type Badge } from '../badge';
import { button, h } from '../dom';
import type { Input } from '../input';
import { settings, saveSettings } from '../settings';
import { settingsPanel } from '../settingsPanel';
import type { Ctx, Mode } from './ctx';
import { DriveMode } from './drive';
import { Hud } from './hud';
import { awayKit, keeperKit } from './kits';
import { CornerMode, OppMode, SaveMode, StrokeMode, TackleMode } from './setpieces';
import { TIPS } from './tips';

export interface MatchLook {
  venue: Venue;
  badges: [Badge, Badge];
}

/** Runs one match on screen from first whistle to last, and resolves with the result. */
export class MatchController {
  readonly dir: Director;
  readonly hud: Hud;
  mode: Mode | null = null;
  private paused = false;
  private frozen = 0;
  private raf = 0;
  private last = 0;
  private resolve!: (r: MatchResult | null) => void;
  private ctx: Ctx;
  private kits: [Person['kit'], Person['kit'], Person['kit'], Person['kit']];
  private busy = false;
  private closePause: (() => void) | null = null;
  private lastBallX = 45.7;

  constructor(private host: HTMLElement, private stage: Stage, private input: Input, setup: MatchSetup, private look: MatchLook) {
    this.dir = new Director(setup);
    const home = setup.home ? setup.us.kit : setup.them.kit;
    const away = awayKit(home, setup.home ? setup.them.kit : setup.us.kit);
    const us = setup.home ? home : away;
    const them = setup.home ? away : home;
    const gkUs = keeperKit(us, them);
    const gkThem = keeperKit(us, them, gkUs.shirt);
    this.kits = [us, them, gkUs, gkThem];
    this.hud = new Hud(setup.us, setup.them, badge(look.badges[0], 1), badge(look.badges[1], 1), () => this.pause(), () => this.lift());
    this.ctx = {
      stage, hud: this.hud, input, dir: this.dir, lesson: { step: 0, done: !setup.tutorial },
      colours: [[us.shirt, us.trim], [them.shirt, them.trim]],
      freeze: (s) => {
        if (!settings.reducedMotion) this.frozen = Math.max(this.frozen, s);
      },
      person: (p, side) => ({ kit: this.kits[p.pos === 'GK' ? side + 2 : side]!, look: lookFrom(p.look) }),
      tip: (id) => this.tip(id),
    };
  }

  async run(): Promise<MatchResult | null> {
    const { stage } = this;
    await stage.ready;
    const m = this.dir.m;
    stage.pitch.setVenue(this.look.venue);
    stage.goal.setVenue(this.look.venue);
    const team = (s: Side): { players: MatchPlayer[]; kit: Person['kit']; keeperKit: Person['kit']; side: Side } => {
      const t = s === 0 ? m.us : m.them;
      return { players: [...t.players, ...t.bench], kit: this.kits[s]!, keeperKit: this.kits[s + 2]!, side: s };
    };
    stage.pitch.setTeams([team(0), team(1)]);
    this.host.append(this.hud.root);
    this.hud.update(this.dir, this.dir.clock);
    this.hud.showLift(false);
    audio.play('match');
    audio.crowdLevel(true, this.look.venue.crowd);
    const done = new Promise<MatchResult | null>((r) => (this.resolve = r));
    this.last = performance.now();
    const loop = (t: number): void => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (t - this.last) / 1000);
      this.last = t;
      this.tick(dt);
    };
    this.advance();
    this.raf = requestAnimationFrame(loop);
    document.addEventListener('visibilitychange', this.onHide);
    return done;
  }
  private onHide = (): void => {
    if (document.hidden) this.pause();
  };

  private tick(dt: number): void {
    this.stage.pitch.reducedMotion = this.stage.goal.reducedMotion = settings.reducedMotion;
    this.stage.pitch.markers = settings.markers;
    if (this.paused || this.busy || !this.mode) return;
    if (this.frozen > 0) {
      this.frozen -= dt;
      return;
    }
    this.mode.update(dt);
    if (this.mode.finished) this.report();
  }

  // ---- phases ---------------------------------------------------------------------------------

  private setMode(m: Mode | null): void {
    this.mode?.exit?.();
    this.mode = m;
    this.input.handler = m && {
      down: (p) => !this.paused && m.handler.down?.(p),
      move: (p, on) => !this.paused && m.handler.move?.(p, on),
      up: (p) => !this.paused && m.handler.up?.(p),
      cancel: () => m.handler.cancel?.(),
      alt: () => !this.paused && m.handler.alt?.(),
      key: (a, d) => {
        if (a === 'pause') {
          if (d) this.paused ? this.unpause() : this.pause();
          return;
        }
        if (!this.paused) m.handler.key?.(a, d);
      },
    };
  }

  private advance(): void {
    const { dir, ctx } = this;
    const p = dir.phase;
    switch (p.kind) {
      case 'intro':
        dir.proceed();
        return this.advance();
      case 'drive':
        audio.play('match');
        this.setMode(new DriveMode(ctx, p.live, p.caption));
        if (dir.drives >= 3 && ctx.lesson.done) void ctx.tip('lift');
        return;
      case 'opp':
        this.setMode(new OppMode(ctx, p.lines, this.lastBallX));
        return;
      case 'tackle':
        return this.withTip('tackle', () => new TackleMode(ctx, p.setup));
      case 'save':
        return this.withTip('save', () => new SaveMode(ctx, p.setup));
      case 'corner':
        this.setMode(new CornerMode(ctx, p.setup));
        return;
      case 'stroke':
        return this.withTip('stroke', () => new StrokeMode(ctx, p.setup));
      case 'break':
        return this.quarterBreak(p.quarter);
      case 'shootout':
        return this.shootout();
      case 'end':
        return this.fullTime();
    }
  }
  private withTip(id: string, make: () => Mode): void {
    this.setMode(null);
    void this.ctx.tip(id).then(() => this.setMode(make()));
  }

  /** The phase on screen has ended: tell the director, then show whatever comes next. */
  private report(): void {
    const { dir, mode } = this;
    const p = dir.phase;
    if (mode instanceof DriveMode) {
      this.lastBallX = mode.sim.result!.x;
      if (p.kind === 'shootout') {
        const r = mode.sim.result!;
        if (r.kind === 'stroke') {
          const s = new StrokeMode(this.ctx, dir.shootoutStroke());
          this.setMode(s);
          return;
        }
        dir.shootoutDone(r.kind === 'goal');
      } else dir.driveDone(mode.sim);
    } else if (mode instanceof OppMode) dir.oppDone();
    else if (mode instanceof TackleMode) dir.tackleDone(mode.duel.outcome!);
    else if (mode instanceof SaveMode) dir.saveDone(mode.duel.outcome!);
    else if (mode instanceof CornerMode) dir.cornerDone(mode.duel.outcome === 'goal', mode.duel.outcome !== 'fumble');
    else if (mode instanceof StrokeMode) {
      if (p.kind === 'shootout') dir.shootoutDone(mode.duel.outcome === 'goal');
      else dir.strokeDone(mode.duel.outcome === 'goal');
    }
    if (dir.phase.kind !== 'drive') this.lastBallX = Math.min(this.lastBallX, LENGTH - 10);
    this.hud.update(dir, dir.clock);
    this.advance();
  }

  // ---- panels ---------------------------------------------------------------------------------

  private quarterBreak(q: number): void {
    this.setMode(null);
    audio.hooter();
    this.stage.show('pitch');
    this.hud.clearFeed();
    this.hud.hideBanner();
    const { dir } = this;
    const s = dir.stats;
    const names = ['', 'First break', 'Half time', 'Last break'];
    const tired = (): HTMLElement => {
      const list = dir.m.us.players.map((p, i) => ({ p, i })).filter((x) => x.p.pos !== 'GK' && !dir.off.some((o) => o.id === x.p.id))
        .sort((a, b) => a.p.energy - b.p.energy).slice(0, 3);
      return h('div', { class: 'tired' }, list.map(({ p, i }) => {
        const j = dir.m.us.bench.map((b, k) => ({ b, k })).filter((x) => x.b.pos === p.pos && !dir.off.some((o) => o.id === x.b.id)).sort((a, b) => b.b.ovr * b.b.energy - a.b.ovr * a.b.energy)[0];
        return h('div', { class: 'row' }, h('span', { class: 'nm' }, `${p.short} ${p.ovr}`), h('span', { class: `bar ${p.energy < 0.5 ? 'low' : ''}` }, h('i', { style: { width: `${p.energy * 100}%` } })),
          j ? button(`${j.b.short} ${j.b.ovr}`, { onclick: () => {
            dir.swap(0, i, j.k);
            swapBox.replaceChildren(tired());
          }, label: `Bring on ${j.b.name} for ${p.name}`, class: 'small' }) : h('span', { class: 'dim' }, 'no cover'));
      }));
    };
    const swapBox: HTMLElement = h('div', {}, tired());
    const pick = <T extends string>(label: string, now: T, opts: [T, string, string][], set: (v: T) => void): HTMLElement => {
      const note = h('small', {}, opts.find((o) => o[0] === now)![2]);
      const row = h('div', { class: 'seg', role: 'group', 'aria-label': label });
      opts.forEach(([v, name, why]) => row.append(button(name, { pressed: v === now, class: 'small', onclick: () => {
        set(v);
        note.textContent = why;
        [...row.children].forEach((c, k) => c.setAttribute('aria-pressed', String(opts[k]![0] === v)));
      } })));
      return h('div', { class: 'choice' }, h('label', {}, label), row, note);
    };
    const stat = (n: string, a: number, b: number): HTMLElement => h('tr', {}, h('td', {}, String(a)), h('th', { scope: 'row' }, n), h('td', {}, String(b)));
    const close = this.hud.open(h('div', { class: 'panel break', role: 'dialog', 'aria-label': names[q]! },
      h('h2', {}, `${names[q]}  ${dir.score[0]}–${dir.score[1]}`),
      h('div', { class: 'cols' },
        h('div', {}, h('table', { class: 'stats' }, h('tbody', {}, stat('Shots', s[0].shots, s[1].shots), stat('Circle entries', s[0].entries, s[1].entries), stat('Corners', s[0].corners, s[1].corners))),
          h('h3', {}, dir.autoSubs ? 'Subs are rolling' : 'Tired legs'), swapBox),
        h('div', {},
          pick<Stance>('Without the ball', dir.m.us.stance, [['press', 'Press', 'Win it higher, tire faster, leave gaps.'], ['hold', 'Hold', 'Steady shape.'], ['drop', 'Drop', 'Harder to break down, but you start deep.']], (v) => dir.setTactics({ stance: v })),
          pick<Tempo>('With the ball', dir.m.us.tempo, [['patient', 'Patient', 'Attacks use more clock. Good for a lead.'], ['balanced', 'Even', 'No bias.'], ['direct', 'Direct', 'Attacks use less clock. Good for a chase.']], (v) => dir.setTactics({ tempo: v })))),
      h('div', { class: 'actions' }, button('Play on', { kind: 'main', onclick: () => {
        close();
        audio.whistle('short');
        dir.proceed();
        this.lastBallX = 45.7;
        this.advance();
      } }))));
  }

  private shootout(): void {
    const { dir } = this;
    const p = dir.phase;
    if (p.kind !== 'shootout') return this.advance();
    if (p.live) {
      this.setMode(new DriveMode(this.ctx, p.live, 'Shootout'));
      return;
    }
    this.setMode(null);
    audio.play('tense');
    const win = dir.shootoutWinner();
    const dots = (l: boolean[]): HTMLElement => h('span', { class: 'dots', 'aria-label': `${l.filter(Boolean).length} scored of ${l.length}` },
      Array.from({ length: Math.max(5, l.length) }, (_, i) => h('i', { class: i >= l.length ? '' : l[i] ? 'yes' : 'no' }, i >= l.length ? '·' : l[i] ? '●' : '✗')));
    const go = (): void => {
      close();
      dir.proceed();
      this.advance();
    };
    const usTurn = p.us.length <= p.them.length;
    void this.ctx.tip('shootout');
    const close = this.hud.open(h('div', { class: 'panel shoot', role: 'dialog', 'aria-label': 'Shootout' },
      h('h2', {}, win === null ? 'Shootout' : win === 0 ? 'You win the shootout' : 'Beaten in the shootout'),
      h('div', { class: 'so-row' }, h('b', {}, dir.m.us.short), dots(p.us)),
      h('div', { class: 'so-row' }, h('b', {}, dir.m.them.short), dots(p.them)),
      h('p', {}, win !== null ? '' : usTurn ? `Next: ${dir.shooter(0, p.us.length).name} for you` : `Next: ${dir.shooter(1, p.them.length).name}. You are in goal`),
      h('div', { class: 'actions' }, button(win === null ? 'Ready' : 'Continue', { kind: 'main', onclick: go }))));
  }

  private fullTime(): void {
    this.setMode(null);
    audio.hooter();
    const r = this.dir.result();
    const won = r.us > r.them || (r.shootout && r.shootout.us > r.shootout.them);
    const lost = r.us < r.them || (r.shootout && r.shootout.us < r.shootout.them);
    setTimeout(() => audio.jingle(won ? 'win' : lost ? 'lose' : 'draw'), 500);
    this.hud.banner('FULL TIME', won ? 'good' : lost ? 'bad' : 'plain', `${r.us}–${r.them}`, 0);
    const end = (): void => {
      clearTimeout(t);
      this.finish(r);
    };
    const t = setTimeout(end, 2300);
    this.input.handler = { down: end, key: (a, d) => d && a === 'aim' && end() };
  }

  private finish(r: MatchResult | null): void {
    cancelAnimationFrame(this.raf);
    document.removeEventListener('visibilitychange', this.onHide);
    this.setMode(null);
    this.input.handler = null;
    this.hud.root.remove();
    this.stage.show('none');
    audio.crowdLevel(false);
    this.resolve(r);
  }

  private async tip(id: string): Promise<void> {
    const t = TIPS[id];
    if (!t || settings.tips.includes(id)) return;
    saveSettings({ tips: [...settings.tips, id] });
    this.busy = true;
    await new Promise<void>((ok) => {
      const close = this.hud.open(h('div', { class: 'panel tip', role: 'dialog', 'aria-label': t.title }, h('h2', {}, t.title), t.body(this.input.device).map((l) => h('p', {}, l)),
        h('div', { class: 'actions' }, button('Got it', { kind: 'main', onclick: () => {
          close();
          ok();
        } }))));
    });
    this.busy = false;
  }

  private lift(): void {
    if (!this.paused && this.mode instanceof DriveMode) this.mode.toggleLift();
  }

  // ---- pause ----------------------------------------------------------------------------------

  private pause(): void {
    if (this.paused || !this.mode) return;
    this.paused = true;
    this.mode.handler.cancel?.();
    const body = h('div', { class: 'panel pause', role: 'dialog', 'aria-label': 'Paused' });
    const menu = (): void => {
      body.replaceChildren(h('h2', {}, 'Paused'), h('div', { class: 'stack' },
        button('Resume', { kind: 'main', onclick: () => this.unpause() }),
        button('Settings', { onclick: () => body.replaceChildren(settingsPanel(menu, true)) }),
        button('Forfeit match', { kind: 'warn', onclick: () => {
          body.replaceChildren(h('h2', {}, 'Forfeit?'), h('p', {}, 'It goes down as a 5–0 defeat.'), h('div', { class: 'actions' },
            button('Keep playing', { kind: 'main', onclick: menu }), button('Forfeit', { kind: 'warn', onclick: () => this.forfeit() })));
        } })));
      (body.querySelector('.btn.main') as HTMLElement).focus();
    };
    this.closePause = this.hud.open(body);
    menu();
  }
  private unpause(): void {
    this.closePause?.();
    this.closePause = null;
    this.paused = false;
    this.last = performance.now();
  }
  private forfeit(): void {
    this.unpause();
    const r = this.dir.result();
    r.us = 0;
    r.them = 5;
    r.shootout = null;
    r.goals = r.goals.filter((g) => g.side === 1).slice(0, 5);
    this.finish(r);
  }
}
