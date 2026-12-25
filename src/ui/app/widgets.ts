import { clamp } from '../../core/math';
import type { AttrId, Club, GameState, Player } from '../../career/types';
import { ATTRS, ovr, rangeText, seenOvr, seenPot, TRAITS } from '../../career/players';
import type { Kit } from '../../match/types';
import { cupPix, FACE, kitPix, portraitPix } from '../../render/portrait';
import { badge } from '../badge';
import { button, h } from '../dom';

const cache = new Map<string, string>();
function img(key: string, make: () => { toCanvas(): HTMLCanvasElement; w: number; h: number }, w: number, tall: number, cls: string, scale: number, alt = ''): HTMLImageElement {
  let url = cache.get(key);
  if (!url) {
    if (cache.size > 900) cache.clear();
    cache.set(key, (url = make().toCanvas().toDataURL()));
  }
  return h('img', { src: url, alt, class: `px ${cls}`, draggable: 'false', style: { width: `calc(${w * scale} * var(--u))`, height: `calc(${tall * scale} * var(--u))` } });
}
const kitKey = (k: Kit): string => `${k.shirt}${k.trim}${k.shorts}${k.pattern}`;
export const face = (look: number, kit: Kit, age = 25, scale = 1): HTMLElement =>
  h('span', { class: 'face', style: { '--s': String(scale) } }, img(`f${look}${kitKey(kit)}${age >= 33 ? 2 : age >= 31 ? 1 : 0}`, () => portraitPix(look, kit, age), FACE, FACE, '', scale));
export const shirt = (k: Kit, scale = 1): HTMLElement => img(`k${kitKey(k)}`, () => kitPix(k), 22, 24, '', scale);
export const cup = (colour: string, scale = 1, small = false): HTMLElement => img(`c${colour}${small}`, () => cupPix(colour, small), 20, 24, '', scale);
export const crest = (c: Club, scale = 1): HTMLElement => badge(c.badge, scale);

export const clubName = (s: GameState, id: number, crestToo = true): HTMLElement =>
  h('span', { class: `club ${id === s.mine ? 'ours' : ''}` }, crestToo ? crest(s.clubs[id]!, 0.5) : null, h('span', {}, s.clubs[id]!.name));

export function bar(v: number, max = 100, o: { low?: number; label?: string; wide?: boolean } = {}): HTMLElement {
  const k = clamp(v / max, 0, 1);
  return h('span', { class: `bar ${v < (o.low ?? 0) ? 'low' : ''} ${o.wide ? 'wide' : ''}`, role: 'img', 'aria-label': o.label ?? `${Math.round(v)} of ${max}` }, h('i', { style: { width: `${k * 100}%` } }));
}
export const pos = (p: Player | string): HTMLElement => {
  const t = typeof p === 'string' ? p : p.pos;
  return h('span', { class: `pos ${t}` }, t);
};
export const starMark = (p: { star: boolean }): HTMLElement | null => (p.star ? h('b', { class: 'starmark', title: 'Star player', 'aria-label': 'Star player' }, '★') : null);

/** Mood and form in words, so nobody has to read a colour. */
export const moraleWord = (m: number): string => (m >= 80 ? 'Buzzing' : m >= 62 ? 'Happy' : m >= 42 ? 'Fine' : m >= 25 ? 'Unhappy' : 'Miserable');
export const formWord = (f: number): string => (f >= 5 ? '▲▲' : f >= 2 ? '▲' : f <= -5 ? '▼▼' : f <= -2 ? '▼' : '–');
export const formLong = (f: number): string => (f >= 5 ? 'Excellent form' : f >= 2 ? 'Good form' : f <= -5 ? 'Awful form' : f <= -2 ? 'Poor form' : 'Steady form');
export const stateOf = (p: Player): string => (p.injury ? `Hurt, ${p.injury} wk` : p.ban ? `Banned, ${p.ban}` : `${Math.round(p.energy)}`);

export const ratingText = (p: Player): string => rangeText(seenOvr(p));
export const potText = (p: Player): string => rangeText(seenPot(p));

export function attrGrid(p: Player, known = true): HTMLElement {
  return h('div', { class: 'attrs' }, ATTRS.filter((a) => a.id !== 'gk' || p.pos === 'GK').filter((a) => p.pos !== 'GK' || ['gk', 'pas', 'sta', 'pac'].includes(a.id)).map((a) =>
    h('div', { class: 'attr', title: a.what }, h('span', {}, a.name), known ? bar(p.attrs[a.id], 99, { label: '' }) : null, h('b', {}, known ? String(p.attrs[a.id]) : fuzzy(p, a.id)))));
}
/** For players we do not own: attributes in bands of ten that narrow as scouts report. */
function fuzzy(p: Player, a: AttrId): string {
  const w = Math.round((1 - p.known) * 14);
  if (w < 2) return String(p.attrs[a]);
  const mid = p.attrs[a] + (((p.id * 31 + a.charCodeAt(0) * 7) % 11) / 11 - 0.5) * w;
  return `${Math.max(1, Math.round(mid - w))}–${Math.min(99, Math.round(mid + w))}`;
}
export const traitList = (p: Player, long = true): HTMLElement | null =>
  p.traits.length ? h('div', { class: 'traits' }, p.traits.map((t) => h('span', { class: `trait ${TRAITS[t].good ? '' : 'flaw'}`, title: TRAITS[t].line }, h('b', {}, TRAITS[t].name), long ? h('span', {}, TRAITS[t].line) : null))) : null;

export interface Col<T> {
  name: string;
  /** Short heading for narrow columns. */
  title?: string;
  cell: (t: T) => Node | string | number | null;
  sort?: (t: T) => number | string;
  cls?: string;
}
export interface TableState { key: string; down: boolean }
const memory = new Map<string, TableState>();
/** Sortable table. Rows can open something; the whole row is the target and the first text cell is a real button. */
export function table<T>(id: string, cols: Col<T>[], rows: T[], o: { open?: (t: T) => void; label?: (t: T) => string; redraw?: () => void; mark?: (t: T) => string; caption?: string } = {}): HTMLElement {
  const st = memory.get(id);
  const c = st && cols.find((x) => x.name === st.key);
  const list = [...rows];
  if (st && c?.sort) list.sort((a, b) => {
    const x = c.sort!(a);
    const y = c.sort!(b);
    return (typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number)) * (st.down ? -1 : 1);
  });
  const root = h('table', { class: 'list' }, o.caption ? h('caption', {}, o.caption) : null,
    h('thead', {}, h('tr', {}, cols.map((x) => h('th', { scope: 'col', class: x.cls, title: x.title, 'aria-sort': st?.key === x.name ? (st.down ? 'descending' : 'ascending') : undefined },
      x.sort && o.redraw ? h('button', { type: 'button', class: 'sort', 'aria-label': `Sort by ${x.title ?? x.name}`, onclick: () => {
        const now = memory.get(id);
        memory.set(id, { key: x.name, down: now?.key === x.name ? !now.down : typeof x.sort!(rows[0]!) !== 'string' });
        o.redraw!();
      } }, x.name, st?.key === x.name ? (st.down ? '▼' : '▲') : '') : x.name)))),
    h('tbody', {}, list.map((t) => {
      const tr = h('tr', { class: `${o.mark?.(t) ?? ''} ${o.open ? 'can' : ''}` }, cols.map((x) => h('td', { class: x.cls }, x.cell(t))));
      if (o.open) tr.addEventListener('click', () => o.open!(t));
      return tr;
    })));
  return root;
}
export const link = (text: string, onclick: () => void, label?: string): HTMLButtonElement => button(text, { class: 'link', onclick, label });

export interface Choice<T> { v: T; name: string; note?: string }
/** A row of choices with a line under it that explains the current one. */
export function choose<T extends string>(label: string, now: T, opts: Choice<T>[], set: (v: T) => void): HTMLElement {
  return h('div', { class: 'choice' }, h('label', {}, label),
    h('div', { class: 'seg', role: 'group', 'aria-label': label }, opts.map((o) => button(o.name, { class: 'small', pressed: o.v === now, onclick: () => set(o.v) }))),
    opts.find((o) => o.v === now)?.note ? h('small', {}, opts.find((o) => o.v === now)!.note!) : null);
}
export const kv = (k: string, v: Node | string | number, cls = ''): HTMLElement => h('div', { class: `kv ${cls}` }, h('span', {}, k), h('b', {}, v));
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
export const playerCell = (p: Player, open?: () => void): HTMLElement => h('span', { class: 'who-cell' }, starMark(p), open ? link(`${p.first[0]} ${p.last}`, open, `${p.first} ${p.last}`) : `${p.first[0]} ${p.last}`);
export const topRating = (p: Player): number => ovr(p);
