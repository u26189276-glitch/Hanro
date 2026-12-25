import { DIV_NAMES } from '../../career/names';
import { parseSave, SLOTS } from '../../save/save';
import { button, h } from '../dom';
import type { App } from './app';
import { createScreen } from './create';

const ago = (t: number): string => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : m < 48 * 60 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`;
};

export function titleScreen(a: App): HTMLElement {
  const last = a.saves.last();
  const info = last === null ? null : a.saves.info(last);
  const any = a.saves.list().some(Boolean);
  return h('div', { class: 'titlepage' },
    h('div', { class: 'logo' }, h('h1', { 'aria-label': 'Short Corner' }, h('span', {}, 'SHORT'), h('span', {}, 'CORNER')), h('p', {}, 'Play the attacks. Run the club.')),
    h('div', { class: 'mainmenu' },
      info ? button([h('b', {}, 'Continue'), h('span', {}, `${info.club}, season ${info.season}`)], { kind: 'main', class: 'two', onclick: () => load(a, info.slot) }) : null,
      button('New career', { kind: info ? 'plain' : 'main', onclick: () => pickSlot(a) }),
      button('Load or import', { onclick: () => slotsDialog(a), title: any ? undefined : 'Import a career from a file' }),
      button('Settings', { onclick: () => a.settings() })));
}

function load(a: App, slot: number): void {
  try {
    const s = a.saves.load(slot);
    if (s) a.open(slot, s);
  } catch (e) {
    a.toast((e as Error).message, true);
  }
}
/** The first empty slot is used without asking. */
function pickSlot(a: App): void {
  const free = a.saves.list().findIndex((x) => !x);
  if (free >= 0) return createScreen(a, free);
  a.dialog('Choose a slot', (d) => h('div', { class: 'stack' }, h('h2', {}, 'All three slots are in use'), h('p', {}, 'Pick one to replace.'),
    a.saves.list().map((i, k) => button([h('b', {}, `${k + 1}. ${i!.club}`), h('span', {}, i!.broken ? 'Cannot be opened' : `${i!.manager}, season ${i!.season}, ${ago(i!.savedAt)}`)], { class: 'option', onclick: () => {
      a.confirm(`Replace ${i!.club}?`, 'That career will be deleted when the new one begins.', 'Replace it', () => {
        d.close();
        createScreen(a, k);
      });
    } })), h('div', { class: 'actions' }, button('Cancel', { sound: 'back', onclick: d.close }))));
}

function slotsDialog(a: App): void {
  a.dialog('Careers', (d) => h('div', { class: 'stack' }, h('h2', {}, 'Careers'),
    a.saves.list().map((i, k) => h('div', { class: 'slot' }, h('b', { class: 'n' }, String(k + 1)),
      i ? h('div', { class: 'grow' }, h('b', {}, i.club), h('span', {}, i.broken ? 'This save is damaged and cannot be opened.' : `${i.manager}, ${DIV_NAMES[i.div - 1]}, season ${i.season}, ${ago(i.savedAt)}`)) : h('div', { class: 'grow dim' }, 'Empty'),
      i && !i.broken ? button('Play', { kind: 'main', class: 'small', label: `Play ${i.club}`, onclick: () => load(a, k) }) : null,
      i ? button('Delete', { kind: 'warn', class: 'small', label: `Delete ${i.club}`, onclick: () => a.confirm(`Delete ${i.club}?`, 'This cannot be undone. Export it first if you want a copy.', 'Delete', () => {
        a.saves.remove(k);
        d.redraw();
      }) }) : button('Import', { class: 'small', label: `Import a file into slot ${k + 1}`, onclick: () => importInto(a, k) }))),
    h('p', { class: 'dim' }, `There are ${SLOTS} slots. Import needs an empty one.`),
    h('div', { class: 'actions' }, button('Done', { kind: 'main', sound: 'back', onclick: () => { d.close(); a.title(); } }))), { cls: 'wide' });
}
function importInto(a: App, slot: number): void {
  const f = h('input', { type: 'file', accept: '.json,application/json' });
  f.addEventListener('change', () => {
    const file = f.files?.[0];
    if (!file) return;
    if (file.size > 8e6) return a.toast('That file is far too big to be a career.', true);
    void file.text().then((t) => {
      const s = parseSave(t);
      a.open(slot, s);
      a.save();
      a.toast('Career imported.');
    }).catch((e: Error) => a.toast(e.message, true));
  });
  f.click();
}
