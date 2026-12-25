import type { Director } from '../../match/director';
import { QUARTER } from '../../match/director';
import type { MatchPlayer, TeamSheet } from '../../match/types';
import { button, clear, h } from '../dom';

export interface Prompt {
  text: string;
  sub?: string;
}

/** Everything drawn over the match with HTML: scoreboard, prompts, banners and commentary. */
export class Hud {
  readonly root = h('div', { class: 'hud' });
  readonly layer = h('div', { class: 'touch', 'aria-hidden': 'true' });
  private scoreUs = h('b', { class: 'num' }, '0');
  private scoreThem = h('b', { class: 'num' }, '0');
  private clock = h('span', { class: 'clock' }, '15:00');
  private quarter = h('span', { class: 'qtr' }, 'Q1');
  private cardsUs = h('span', { class: 'pcards' });
  private cardsThem = h('span', { class: 'pcards' });
  private focusBar = h('div', { class: 'focus', role: 'presentation' }, h('i'));
  private who = h('div', { class: 'who' });
  private bannerEl = h('div', { class: 'banner', role: 'status', 'aria-live': 'polite' });
  private promptEl = h('div', { class: 'prompt', 'aria-live': 'polite' });
  private feed = h('div', { class: 'feed', 'aria-live': 'polite' });
  readonly lift: HTMLButtonElement;
  readonly pause: HTMLButtonElement;
  private overlay = h('div', { class: 'overlay-host' });
  private stroke = h('div', { class: 'strokename' });
  private bannerTimer = 0;
  private lastWho = '';

  constructor(us: TeamSheet, them: TeamSheet, badgeUs: HTMLElement, badgeThem: HTMLElement, onPause: () => void, onLift: () => void) {
    this.pause = button('II', { onclick: onPause, class: 'pausebtn', label: 'Pause', kind: 'quiet' });
    this.lift = button('LIFT', { onclick: () => {
      // Keep the keyboard with the match, not on the button.
      this.lift.blur();
      onLift();
    }, class: 'liftbtn', label: 'Lift the ball', pressed: false, kind: 'quiet' });
    const board = h('div', { class: 'board', role: 'group', 'aria-label': 'Score' },
      h('span', { class: 'side' }, this.cardsUs, badgeUs, h('span', { class: 'abbr' }, us.short)), this.scoreUs,
      h('span', { class: 'mid' }, this.quarter, this.clock),
      this.scoreThem, h('span', { class: 'side' }, h('span', { class: 'abbr' }, them.short), badgeThem, this.cardsThem));
    this.root.append(this.layer, board, this.focusBar, this.pause, this.lift, this.who, this.stroke, this.feed, this.promptEl, this.bannerEl, this.overlay);
  }

  /** Moves banners and prompts away from whatever the current camera needs to show. */
  camera(v: 'pitch' | 'shoot' | 'save'): void {
    this.root.dataset.view = v;
  }

  update(d: Director, clockLeft: number, score = d.score): void {
    this.scoreUs.textContent = String(score[0]);
    this.scoreThem.textContent = String(score[1]);
    const c = Math.max(0, Math.ceil(clockLeft));
    this.clock.textContent = `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
    this.clock.classList.toggle('low', c < 120 && c > 0);
    this.quarter.textContent = d.so ? 'SO' : `Q${d.quarter}`;
    this.cards(this.cardsUs, d, 0);
    this.cards(this.cardsThem, d, 1);
  }
  setClock(text: string, label: string): void {
    this.clock.textContent = text;
    this.quarter.textContent = label;
  }
  private cards(el: HTMLElement, d: Director, side: 0 | 1): void {
    const list = d.off.filter((o) => o.side === side).map((o) => {
      const len = o.until - d.elapsed;
      const kind = o.until > 1e8 ? 'red' : (d.cards.findLast((c) => c.id === o.id)?.card ?? 'green');
      return { kind, len };
    });
    const sig = list.map((l) => l.kind + Math.ceil(l.len / 60)).join();
    if (el.dataset.sig === sig) return;
    el.dataset.sig = sig;
    clear(el);
    for (const l of list) {
      const m = l.len > QUARTER * 5 ? '' : `${Math.max(1, Math.ceil(l.len / 60))}`;
      el.append(h('span', { class: `pcard ${l.kind}`, title: `${l.kind} card` }, m || '×'));
    }
  }

  focus(v: number, on: boolean): void {
    this.focusBar.classList.toggle('on', on);
    (this.focusBar.firstChild as HTMLElement).style.transform = `scaleX(${Math.max(0, v).toFixed(3)})`;
  }
  player(p: MatchPlayer | null): void {
    const key = p ? `${p.id}|${Math.round(p.energy * 20)}` : '';
    if (key === this.lastWho) return;
    this.lastWho = key;
    clear(this.who);
    this.who.classList.toggle('on', !!p);
    if (!p) return;
    this.who.append(h('span', { class: 'n' }, String(p.num)), h('span', { class: 'nm' }, p.short, p.star ? h('i', { class: 'starmark' }, ' ★') : null),
      h('span', { class: `bar ${p.energy < 0.35 ? 'low' : ''}`, title: 'Energy' }, h('i', { style: { width: `${Math.round(p.energy * 100)}%` } })));
  }
  strokeName(text: string): void {
    if (this.stroke.textContent !== text) this.stroke.textContent = text;
    this.stroke.classList.toggle('on', !!text);
  }
  liftOn(on: boolean): void {
    this.lift.setAttribute('aria-pressed', String(on));
  }
  showLift(on: boolean): void {
    this.lift.classList.toggle('hide', !on);
  }

  banner(text: string, tone: 'good' | 'bad' | 'plain' = 'plain', sub = '', ms = 1300): void {
    clear(this.bannerEl);
    this.bannerEl.className = `banner on ${tone}${ms > 0 && ms <= 1100 ? ' mini' : ''}`;
    this.bannerEl.append(h('b', {}, text), sub ? h('span', {}, sub) : '');
    clearTimeout(this.bannerTimer);
    if (ms) this.bannerTimer = window.setTimeout(() => this.hideBanner(), ms);
  }
  hideBanner(): void {
    this.bannerEl.classList.remove('on');
  }
  prompt(p: Prompt | string | null): void {
    const text = p === null ? '' : typeof p === 'string' ? p : p.text;
    const sub = p && typeof p === 'object' ? (p.sub ?? '') : '';
    const sig = `${text}|${sub}`;
    if (this.promptEl.dataset.sig === sig) return;
    this.promptEl.dataset.sig = sig;
    clear(this.promptEl);
    this.promptEl.classList.toggle('on', !!text);
    this.promptEl.classList.toggle('coach', !!sub);
    if (text) this.promptEl.append(h('span', {}, text), sub ? h('small', {}, sub) : '');
  }
  say(text: string, tone: string): void {
    while (this.feed.children.length >= 3) this.feed.firstChild!.remove();
    this.feed.append(h('p', { class: tone }, text));
    this.feed.classList.add('on');
  }
  clearFeed(): void {
    clear(this.feed);
    this.feed.classList.remove('on');
  }

  /** Shows a panel over the match and returns a function that removes it. */
  open(panel: HTMLElement): () => void {
    this.overlay.append(panel);
    this.root.classList.add('covered');
    (panel.querySelector('.btn.main') as HTMLElement | null)?.focus({ preventScroll: true });
    return () => {
      panel.remove();
      if (!this.overlay.children.length) this.root.classList.remove('covered');
    };
  }
  get covered(): boolean {
    return this.overlay.children.length > 0;
  }
}
