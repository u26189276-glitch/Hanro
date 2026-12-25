import { audio } from '../audio/audio';

type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, unknown>;

/** Builds an element. Text always goes in as text, so names from a save file can never become markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'style') {
      for (const [p, val] of Object.entries(v as Record<string, string>)) {
        if (p.startsWith('--')) el.style.setProperty(p, val);
        else (el.style as unknown as Record<string, string>)[p] = val;
      }
    } else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'value' || k === 'checked' || k === 'disabled') (el as unknown as Attrs)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  add(el, kids);
  return el;
}
function add(el: HTMLElement, kids: Child[]): void {
  for (const c of kids) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) add(el, c);
    else el.append(c instanceof Node ? c : String(c));
  }
}

export interface ButtonOpts {
  kind?: 'main' | 'plain' | 'quiet' | 'warn';
  onclick: () => void;
  disabled?: boolean;
  title?: string;
  class?: string;
  sound?: 'tap' | 'ok' | 'back' | 'coin' | 'none';
  label?: string;
  pressed?: boolean;
  id?: string;
}
export function button(text: Child, o: ButtonOpts): HTMLButtonElement {
  const b = h('button', {
    class: `btn ${o.kind ?? 'plain'} ${o.class ?? ''}`, type: 'button', title: o.title, 'aria-label': o.label, id: o.id,
    'aria-pressed': o.pressed === undefined ? undefined : String(o.pressed), disabled: o.disabled,
  }, text);
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (o.sound !== 'none') audio.ui(o.sound ?? (o.kind === 'main' ? 'ok' : 'tap'));
    o.onclick();
  });
  return b;
}
export const clear = (el: HTMLElement): void => el.replaceChildren();
export const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document): T | null => root.querySelector<T>(sel);
