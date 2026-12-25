import { audio } from '../../audio/audio';
import { money } from '../../career/economy';
import { eventOf } from '../../career/events';
import { matchSetup, myFixture, opponentOf, position, slotName, venueFor, currentSlot } from '../../career/matchday';
import { DIV_NAMES } from '../../career/names';
import type { GameState } from '../../career/types';
import { advance, simulateMine, type FreeWeek, type WeekReport } from '../../career/week';
import type { MatchResult } from '../../match/director';
import { DIFFICULTIES } from '../../match/tuning';
import { exportText, Saves } from '../../save/save';
import type { Stage } from '../../render/stage';
import { button, h } from '../dom';
import type { Input } from '../input';
import { MatchController } from '../match/controller';
import { saveSettings, settings } from '../settings';
import { settingsPanel } from '../settingsPanel';
import { academyScreen } from './academy';
import { clubScreen } from './club';
import { eventDialog } from './event';
import { historyScreen } from './history';
import { homeScreen } from './home';
import { leagueScreen } from './league';
import { marketScreen } from './market';
import { reportScreen } from './report';
import { reviewScreen } from './review';
import { teamScreen } from './team';
import { Attract } from './attract';
import { titleScreen } from './title';
import { trainingScreen } from './training';
import { crest } from './widgets';

export type Route = 'home' | 'team' | 'training' | 'market' | 'academy' | 'club' | 'league' | 'history';
const TABS: { id: Route; name: string }[] = [
  { id: 'home', name: 'Home' }, { id: 'team', name: 'Team' }, { id: 'training', name: 'Training' }, { id: 'market', name: 'Transfers' },
  { id: 'academy', name: 'Academy' }, { id: 'club', name: 'Club' }, { id: 'league', name: 'League' }, { id: 'history', name: 'History' },
];
const SCREENS: Record<Route, (a: App) => HTMLElement> = {
  home: homeScreen, team: teamScreen, training: trainingScreen, market: marketScreen, academy: academyScreen, club: clubScreen, league: leagueScreen, history: historyScreen,
};

export interface DialogHandle { close: () => void; redraw: () => void }

/** Owns the current career and decides which screen is showing. Screens read the state and call back here to change it. */
export class App {
  s!: GameState;
  slot = 0;
  route: Route = 'home';
  readonly saves: Saves;
  /** Small choices each screen remembers, such as an open tab. */
  readonly view: Record<string, string> = {};
  private root = h('div', { class: 'app' });
  private report: WeekReport | null = null;
  private dialogs: { el: HTMLElement; back: Element | null; redraw: () => void; close: () => void; locked: boolean }[] = [];
  private toastBox = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
  /** True while the newest state of the career is not in storage. */
  private unsaved = false;
  private attract: Attract | null = null;
  /** The match on screen, if there is one. */
  match: MatchController | null = null;

  constructor(private host: HTMLElement, private stage: Stage, private input: Input) {
    let store: Storage | null = null;
    try {
      store = window.localStorage;
    } catch {
      // Some browsers refuse storage in private windows.
    }
    const mem = new Map<string, string>();
    this.saves = new Saves(store ?? { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) });
    host.append(this.root, this.toastBox);
    window.addEventListener('keydown', (e) => this.keys(e));
  }

  // ---- keyboard -------------------------------------------------------------------------------

  private keys(e: KeyboardEvent): void {
    if (this.input.handler || !this.root.isConnected) return;
    const top = this.dialogs[this.dialogs.length - 1];
    if (e.key === 'Escape' && top && !top.locked) {
      e.preventDefault();
      audio.ui('back');
      top.close();
      return;
    }
    if (e.key === 'Tab' && top) {
      // Keep the focus inside the dialog.
      const list = [...top.el.querySelectorAll<HTMLElement>('button:not(:disabled), input, select')].filter((x) => x.offsetParent);
      const i = list.indexOf(document.activeElement as HTMLElement);
      if (!list.length) return;
      if (i < 0 || (e.shiftKey ? i === 0 : i === list.length - 1)) {
        e.preventDefault();
        (e.shiftKey ? list[list.length - 1] : list[0])!.focus();
      }
      return;
    }
    if (/^Arrow/.test(e.key) && !(e.target as HTMLElement).matches('input, select')) {
      this.step(e, top?.el ?? this.root);
      return;
    }
    const n = Number(e.key);
    if (!top && n >= 1 && n <= TABS.length && this.root.querySelector('.rail') && !(e.target as HTMLElement).matches('input')) this.go(TABS[n - 1]!.id);
  }
  /** Arrow keys move to the nearest control in that direction. */
  private step(e: KeyboardEvent, scope: HTMLElement): void {
    const list = [...scope.querySelectorAll<HTMLElement>('button:not(:disabled), input, select')].filter((x) => x.offsetParent);
    const cur = document.activeElement as HTMLElement;
    if (!list.length) return;
    e.preventDefault();
    if (!list.includes(cur)) {
      (scope.querySelector<HTMLElement>('.btn.main') ?? list[0]!).focus();
      return;
    }
    const a = cur.getBoundingClientRect();
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0];
    let best: HTMLElement | null = null;
    let score = Infinity;
    for (const x of list) {
      if (x === cur) continue;
      const b = x.getBoundingClientRect();
      const gx = b.left + b.width / 2 - (a.left + a.width / 2);
      const gy = b.top + b.height / 2 - (a.top + a.height / 2);
      const along = gx * dx! + gy * dy!;
      if (along < 4) continue;
      const off = Math.abs(dx ? gy : Math.max(0, Math.abs(gx) - (a.width + b.width) / 2));
      const v = along + off * 3;
      if (v < score) {
        score = v;
        best = x;
      }
    }
    best?.focus();
    best?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // ---- screens --------------------------------------------------------------------------------

  private show(el: HTMLElement, cls = ''): void {
    this.closeAll();
    this.root.className = `app ${cls}`;
    this.root.replaceChildren(el);
    if (!this.root.isConnected) this.host.prepend(this.root);
  }
  title(): void {
    audio.play('title');
    this.attract ??= new Attract(this.stage);
    this.show(titleScreen(this), 'title');
  }

  open(slot: number, s: GameState): void {
    this.attract?.stop();
    this.attract = null;
    this.slot = slot;
    this.s = s;
    this.report = null;
    for (const k of Object.keys(this.view)) delete this.view[k];
    this.route = 'home';
    this.enter();
  }
  /** Draws whatever the career is waiting for. */
  enter(): void {
    audio.play('club');
    this.closeAll();
    this.draw();
    if (this.s.phase === 'week' && !this.report) this.askEvent();
  }
  go(r: Route): void {
    if (this.route !== r) audio.ui('move');
    this.route = r;
    this.draw(true);
  }

  draw(fresh = false): void {
    const s = this.s;
    const old = this.root.querySelector('.screen');
    const scrolls = fresh ? [] : [...(old?.querySelectorAll('.scroll') ?? [])].map((x) => x.scrollTop);
    const focus = document.activeElement instanceof HTMLButtonElement && this.root.contains(document.activeElement) ? [document.activeElement.getAttribute('aria-label') ?? '', document.activeElement.textContent ?? ''] : null;
    const special = this.report ? reportScreen(this, this.report) : s.phase === 'review' ? reviewScreen(this) : null;
    const screen = special ?? SCREENS[this.route](this);
    screen.classList.add('screen');
    if (fresh && !settings.reducedMotion) screen.classList.add('enter');
    this.root.className = 'app';
    this.root.replaceChildren(this.header(!!special), h('div', { class: 'body' }, special ? null : this.rail(), screen));
    [...screen.querySelectorAll('.scroll')].forEach((x, i) => (x.scrollTop = scrolls[i] ?? 0));
    if (focus) [...this.root.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? '') === focus[0] && b.textContent === focus[1])?.focus({ preventScroll: true });
    if (!this.root.isConnected) this.host.prepend(this.root);
  }

  private header(bare: boolean): HTMLElement {
    const s = this.s;
    const c = s.clubs[s.mine]!;
    const played = s.league[c.div - 1]!.flat().some((f) => f.hs !== undefined && (f.home === s.mine || f.away === s.mine));
    return h('header', { class: 'top' }, crest(c), h('div', { class: 'name' }, h('b', {}, c.name), h('span', {}, `${DIV_NAMES[c.div - 1]}${bare || !played ? '' : `, ${position(s)}`}`)),
      h('div', { class: 'facts' }, h('span', { class: 'fact' }, `Season ${s.season}`, h('span', {}, s.phase === 'week' ? `Week ${s.week + 1} of ${s.calendar.length}` : 'Summer')),
        h('span', { class: `fact ${s.office.balance < 0 ? 'bad' : ''}` }, h('b', {}, money(s.office.balance)), h('span', {}, 'in the bank'))),
      this.unsaved ? h('b', { class: 'unsaved', role: 'alert' }, 'Not saved') : null,
      button('Menu', { kind: 'quiet', class: 'small', onclick: () => this.menu() }));
  }
  private rail(): HTMLElement {
    const s = this.s;
    const dot: Partial<Record<Route, string>> = {
      market: s.offers.length ? `${s.offers.length}` : '', academy: s.week === 10 && s.office.academy.length ? '!' : '',
      team: s.week >= 11 && s.clubs[s.mine]!.squad.some((id) => s.players[id]!.years <= 1) ? '!' : '',
    };
    return h('nav', { class: 'rail', 'aria-label': 'Sections' }, TABS.map((t, i) => button([t.name, dot[t.id] ? h('i', { class: 'dot' }, dot[t.id]) : null], {
      kind: 'quiet', class: `tab ${t.id === this.route ? 'on' : ''}`, onclick: () => this.go(t.id), sound: 'none', title: `Key ${i + 1}`,
    })));
  }

  // ---- dialogs --------------------------------------------------------------------------------

  /** Opens a panel over the screen. `make` runs again on every redraw so that it always shows current numbers. */
  dialog(label: string, make: (d: DialogHandle) => HTMLElement, o: { locked?: boolean; cls?: string } = {}): DialogHandle {
    const back = document.activeElement;
    const box = h('div', { class: `panel dialog ${o.cls ?? ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': label });
    const veil = h('div', { class: 'veil' }, box);
    if (!o.locked) veil.addEventListener('pointerdown', (e) => { if (e.target === veil) handle.close(); });
    const handle: DialogHandle = {
      close: () => {
        this.dialogs = this.dialogs.filter((d) => d.el !== veil);
        veil.remove();
        if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
      },
      redraw: () => {
        const a = document.activeElement;
        const mark = a instanceof HTMLButtonElement && box.contains(a) ? [a.getAttribute('aria-label') ?? '', a.textContent ?? ''] : null;
        const at = [...box.querySelectorAll('.scroll')].map((x) => x.scrollTop);
        box.replaceChildren(make(handle));
        [...box.querySelectorAll('.scroll')].forEach((x, i) => (x.scrollTop = at[i] ?? 0));
        const to = mark && [...box.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? '') === mark[0] && b.textContent === mark[1]);
        (to || box.querySelector<HTMLElement>('.btn.main') || box.querySelector('button'))?.focus({ preventScroll: true });
      },
    };
    this.dialogs.push({ el: veil, back, redraw: handle.redraw, close: handle.close, locked: !!o.locked });
    this.host.append(veil);
    handle.redraw();
    return handle;
  }
  private closeAll(): void {
    for (const d of this.dialogs) d.el.remove();
    this.dialogs = [];
  }
  confirm(title: string, text: string, yes: string, act: () => void, danger = true): void {
    this.dialog(title, (d) => h('div', { class: 'stack' }, h('h2', {}, title), h('p', {}, text), h('div', { class: 'actions' }, button('Cancel', { sound: 'back', onclick: d.close }),
      button(yes, { kind: danger ? 'warn' : 'main', onclick: () => {
        d.close();
        act();
      } }))));
  }
  private toastTimer = 0;
  toast(text: string, bad = false): void {
    this.toastBox.textContent = text + (this.unsaved && !bad ? ' It is not saved. Use Export in the menu.' : '');
    this.toastBox.className = `toast on ${bad ? 'bad' : ''}`;
    if (bad) audio.ui('no');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toastBox.className = 'toast'), 3600);
  }

  // ---- changes --------------------------------------------------------------------------------

  save(): void {
    const was = this.unsaved;
    this.unsaved = !this.saves.save(this.slot, this.s);
    if (this.unsaved && !was) this.toast('This browser would not store the save. Use Export in the menu to keep a copy.', true);
  }
  /** Call after changing the career: it saves, then redraws the screen and any open panels. */
  commit(): void {
    this.save();
    this.draw();
    for (const d of this.dialogs) d.redraw();
  }
  /** Runs something that may fail with a reason. Returns true if it worked. */
  attempt(reason: string | null, done?: string): boolean {
    if (reason) {
      this.toast(reason, true);
      return false;
    }
    if (done) this.toast(done);
    this.commit();
    return true;
  }

  private menu(): void {
    this.dialog('Menu', (d) => h('div', { class: 'stack' }, h('h2', {}, 'Menu'), h('p', { class: 'dim' }, this.unsaved ? 'This browser will not store saves. Export the career before you close the page.' : `Slot ${this.slot + 1}. The game saves itself after every step.`),
      button('Back to the game', { kind: 'main', sound: 'back', onclick: d.close }),
      button('Settings', { onclick: () => { d.close(); this.settings(); } }),
      this.s.tutorialDone ? button('Repeat the tutorial', { onclick: () => {
        this.s.tutorialDone = false;
        saveSettings({ tips: [] });
        this.commit();
        d.close();
        this.toast('Your next match starts with the lesson.');
      } }) : null,
      button('Export this career', { onclick: () => this.exportSave() }),
      button('Main menu', { onclick: () => { this.save(); this.title(); } })), { cls: 'menu' });
  }
  settings(): void {
    this.dialog('Settings', (d) => settingsPanel(d.close), { cls: 'wide' });
  }
  exportSave(): void {
    const a = h('a', { href: URL.createObjectURL(new Blob([exportText(this.s)], { type: 'application/json' })), download: `short-corner-${this.s.clubs[this.s.mine]!.short.toLowerCase()}-s${this.s.season}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    this.toast('Career saved to a file.');
  }

  askEvent(): void {
    if (eventOf(this.s)) eventDialog(this);
    else this.s.event = null;
  }

  // ---- the week -------------------------------------------------------------------------------

  level(): number {
    return DIFFICULTIES.find((d) => d.id === settings.difficulty)?.level ?? this.s.adaptive;
  }
  async play(): Promise<void> {
    const s = this.s;
    const f = myFixture(s);
    if (!f) return;
    this.save();
    const setup = matchSetup(s, { level: this.level(), pace: settings.pace, moments: settings.moments, autoSubs: settings.autoSubs, tutorial: !s.tutorialDone });
    this.closeAll();
    this.root.remove();
    const badges = [s.clubs[s.mine]!.badge, s.clubs[opponentOf(s, f)]!.badge] as const;
    this.match = new MatchController(this.host, this.stage, this.input, setup, { venue: venueFor(s, f), badges: [badges[0], badges[1]] });
    const r = await this.match.run();
    this.match = null;
    if (!r) return this.enter();
    s.tutorialDone = true;
    this.finishWeek(r);
  }
  skip(): void {
    this.finishWeek(simulateMine(this.s));
  }
  free(choice: FreeWeek): void {
    this.finishWeek(null, choice);
  }
  private finishWeek(r: MatchResult | null, choice: FreeWeek = 'rest'): void {
    const slot = currentSlot(this.s)!;
    const name = slotName(this.s, slot);
    this.report = advance(this.s, r, choice);
    this.report.title = name;
    this.save();
    this.route = 'home';
    audio.play('club');
    this.draw(true);
  }
  closeReport(): void {
    this.report = null;
    this.draw(true);
    if (this.s.phase === 'week') this.askEvent();
  }
}
