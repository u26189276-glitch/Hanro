import { CLUB_SEEDS, DIV_NAMES } from '../../career/names';
import type { Club } from '../../career/types';
import { newGame } from '../../career/world';
import type { Kit } from '../../match/types';
import { colourGap, KIT_COLOURS } from '../../render/palette';
import { badge, ICONS, SHAPES } from '../badge';
import { button, h } from '../dom';
import type { App } from './app';
import { face, shirt } from './widgets';

const PATTERNS: Kit['pattern'][] = ['plain', 'hoops', 'stripes', 'halves', 'sash', 'chevron'];
const clean = (t: string, n: number): string => t.replace(/[^\p{L}\p{N} .'&-]/gu, '').replace(/\s+/g, ' ').slice(0, n);

interface Draft { manager: string; look: number; club: number; name: string; short: string; kit: Kit; badge: Club['badge'] }
const fromSeed = (i: number): Pick<Draft, 'club' | 'name' | 'short' | 'kit' | 'badge'> => {
  const [, name, short, shirtC, trim, shorts, pattern, icon, shape] = CLUB_SEEDS[i]!;
  return { club: i, name, short, kit: { shirt: shirtC, trim, shorts, socks: shirtC, pattern: pattern as Kit['pattern'] }, badge: { shape, icon, main: shirtC, accent: trim } };
};

/** Two short steps: who you are and which club, then its name and colours. */
export function createScreen(a: App, slot: number): void {
  const seed = Math.floor(Math.random() * 2 ** 31);
  const d: Draft = { manager: '', look: Math.floor(Math.random() * 9e5) + 1, ...fromSeed(16 + Math.floor(Math.random() * 8)) };
  let step = 1;
  a.dialog('New career', (dlg) => {
    const start = (): void => {
      const s = newGame({ manager: d.manager.trim() || 'The Coach', look: d.look, club: d.club, seed, rename: { name: d.name.trim() || CLUB_SEEDS[d.club]![1], short: d.short.trim().toUpperCase() || 'CLB', kit: d.kit, badge: d.badge } });
      a.open(slot, s);
      a.save();
    };
    const field = (label: string, key: 'manager' | 'name' | 'short', n: number, hint: string): HTMLElement => {
      const i = h('input', { type: 'text', maxlength: n, value: d[key], placeholder: hint, 'aria-label': label, autocomplete: 'off', spellcheck: 'false' });
      i.addEventListener('input', () => (d[key] = clean(i.value, n)));
      i.addEventListener('keydown', (e) => e.stopPropagation());
      return h('label', { class: 'field' }, h('span', {}, label), i);
    };
    const swatches = (label: string, now: string, set: (c: string) => void): HTMLElement => h('div', { class: 'field' }, h('span', {}, label),
      h('div', { class: 'swatches', role: 'group', 'aria-label': label }, KIT_COLOURS.map((c) => button('', { class: `swatch ${c.hex === now ? 'on' : ''}`, label: `${label}: ${c.name}`, title: c.name, pressed: c.hex === now, onclick: () => {
        set(c.hex);
        dlg.redraw();
      } }))));
    if (step === 1) {
      const el = h('div', { class: 'stack create' }, h('h2', {}, 'New career'),
        h('div', { class: 'cols' }, h('div', { class: 'stack' }, field('Your name', 'manager', 18, 'The Coach'),
          h('div', { class: 'row' }, face(d.look, d.kit, 35, 2), button('Another face', { class: 'small', onclick: () => { d.look = Math.floor(Math.random() * 9e5) + 1; dlg.redraw(); } })),
          h('p', { class: 'dim' }, `You start in the ${DIV_NAMES[2]}, the lowest of three divisions.`)),
        h('div', { class: 'stack' }, h('h3', {}, 'Pick a club'), h('div', { class: 'clubgrid' }, CLUB_SEEDS.slice(16).map((c, i) => {
          const f = fromSeed(16 + i);
          return button([badge(f.badge, 0.5), h('span', {}, c[1])], { class: 'small clubpick', pressed: d.club === 16 + i, onclick: () => { Object.assign(d, f); dlg.redraw(); } });
        })), h('p', { class: 'dim' }, d.club < 19 ? 'One of the stronger squads. The board expects a push.' : d.club < 22 ? 'A middling squad with room to grow.' : 'A weak squad. Every point will be earned.'))),
        h('div', { class: 'actions' }, button('Cancel', { sound: 'back', onclick: dlg.close }), button('Name and colours', { kind: 'main', onclick: () => { step = 2; dlg.redraw(); } })));
      return el;
    }
    const clash = colourGap(d.kit.shirt, d.kit.trim) < 0.18;
    const cycle = (label: string, text: string, move: (n: number) => void): HTMLElement => h('div', { class: 'field' }, h('span', {}, label),
      h('div', { class: 'cycle' }, button('◀', { class: 'small', label: `Previous ${label.toLowerCase()}`, onclick: () => { move(-1); dlg.redraw(); } }), h('b', {}, text), button('▶', { class: 'small', label: `Next ${label.toLowerCase()}`, onclick: () => { move(1); dlg.redraw(); } })));
    const wrap = (v: number, n: number): number => (v + n) % n;
    const el = h('div', { class: 'stack create' }, h('h2', {}, 'Name and colours'),
      h('div', { class: 'cols' }, h('div', { class: 'stack look' }, h('div', { class: 'row big' }, badge(d.badge, 2), shirt(d.kit, 2)),
        field('Club name', 'name', 18, 'Club name'), field('Short name', 'short', 3, 'ABC'),
        cycle('Badge', SHAPES[d.badge.shape]!, (n) => (d.badge = { ...d.badge, shape: wrap(d.badge.shape + n, SHAPES.length) })),
        cycle('Emblem', ICONS[d.badge.icon]!.name, (n) => (d.badge = { ...d.badge, icon: wrap(d.badge.icon + n, ICONS.length) }))),
      h('div', { class: 'stack' }, swatches('Shirt', d.kit.shirt, (c) => { d.kit = { ...d.kit, shirt: c, socks: c }; d.badge = { ...d.badge, main: c }; }),
        swatches('Trim', d.kit.trim, (c) => { d.kit = { ...d.kit, trim: c }; d.badge = { ...d.badge, accent: c }; }), swatches('Shorts', d.kit.shorts, (c) => (d.kit = { ...d.kit, shorts: c })),
        cycle('Pattern', d.kit.pattern[0]!.toUpperCase() + d.kit.pattern.slice(1), (n) => (d.kit = { ...d.kit, pattern: PATTERNS[wrap(PATTERNS.indexOf(d.kit.pattern) + n, PATTERNS.length)]! })),
        h('p', { class: 'dim' }, clash ? 'Shirt and trim are very alike. The badge may be hard to read.' : ''))),
      h('div', { class: 'actions' }, button('Back', { sound: 'back', onclick: () => { step = 1; dlg.redraw(); } }), button('Take charge', { kind: 'main', onclick: start })));
    el.querySelectorAll<HTMLElement>('.swatch').forEach((x, i) => x.style.setProperty('--c', KIT_COLOURS[i % KIT_COLOURS.length]!.hex));
    return el;
  }, { locked: true, cls: 'wide' });
}
