import { playersOf, ovr } from '../../career/players';
import type { TrainFocus } from '../../career/types';
import { TRAINING } from '../../career/week';
import { ATTRS } from '../../career/players';
import { button, h } from '../dom';
import type { App } from './app';
import { playerDialog } from './player';
import { bar, playerCell, pos, potText, signed, table } from './widgets';

export function trainingScreen(a: App): HTMLElement {
  const { s } = a;
  const o = s.office;
  const squad = playersOf(s, s.mine);
  const energy = squad.reduce((t, p) => t + p.energy, 0) / squad.length;
  const best = squad.filter((p) => p.energy < 55 && !p.injury).length;
  const why = energy < 65 ? 'Legs are heavy. A rest week would pay for itself.' : best > 3 ? `${best} players are running low.` : 'The squad is fresh enough to work.';
  const change = (id: number): number => ovr(s.players[id]!) - (s.startRatings[id] ?? ovr(s.players[id]!));
  return h('div', { class: 'page' }, h('div', { class: 'pagehead' }, h('h3', {}, 'This week, the squad works on'), h('span', { class: 'dim' }, why)),
    h('div', { class: 'focusrow', role: 'group', 'aria-label': 'Training focus' }, (Object.keys(TRAINING) as TrainFocus[]).map((k) => button([h('b', {}, TRAINING[k].name), h('span', {}, TRAINING[k].what)], { class: 'option', pressed: o.training === k, onclick: () => { o.training = k; a.commit(); } }))),
    h('div', { class: 'scroll grow' }, table('training', [
      { name: 'Name', cell: (p) => playerCell(p, () => playerDialog(a, p.id)), sort: (p) => p.last }, { name: 'Pos', cell: (p) => pos(p), sort: (p) => p.pos }, { name: 'Age', cell: (p) => p.age, sort: (p) => p.age, cls: 'n' },
      { name: 'Rating', cell: (p) => h('b', {}, String(ovr(p))), sort: (p) => ovr(p), cls: 'n' }, { name: 'Ceiling', title: 'Estimated best rating', cell: (p) => (p.age >= 30 ? h('span', { class: 'dim' }, 'Past it') : potText(p)), sort: (p) => p.pot, cls: 'n' },
      { name: 'Season', title: 'Change this season', cell: (p) => h('span', { class: change(p.id) > 0 ? 'good' : change(p.id) < 0 ? 'bad' : 'dim' }, signed(change(p.id))), sort: (p) => change(p.id), cls: 'n' },
      { name: 'Energy', cell: (p) => bar(p.energy, 100, { low: 55 }), sort: (p) => p.energy }, { name: 'Own training', cell: (p) => (p.focus ? ATTRS.find((x) => x.id === p.focus)!.name : h('span', { class: 'dim' }, 'Team')), sort: (p) => p.focus ?? '' },
    ], [...squad].sort((x, y) => x.age - y.age), { open: (p) => playerDialog(a, p.id), redraw: () => a.draw() })));
}
