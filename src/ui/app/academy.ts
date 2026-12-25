import { fullName, ovr } from '../../career/players';
import { PROSPECT_MAX } from '../../career/week';
import { FACILITIES } from '../../career/economy';
import { button, h } from '../dom';
import type { App } from './app';
import { prospectDialog } from './player';
import { face, pos, potText, starMark, traitList } from './widgets';

export function academyScreen(a: App): HTMLElement {
  const { s } = a;
  const kids = s.office.academy.map((id) => s.players[id]!).filter(Boolean);
  const wait = 10 - s.week;
  const l = s.office.facilities.academy;
  return h('div', { class: 'page' }, h('div', { class: 'pagehead' }, h('h3', {}, `Prospects: ${kids.length} of ${PROSPECT_MAX} places`), h('span', { class: 'dim' }, wait > 0 ? `Next intake in ${wait} week${wait > 1 ? 's' : ''}: ${FACILITIES.academy.level(l)}.` : 'The next intake arrives in the middle of next season.')),
    kids.length ? h('div', { class: 'scroll grow cards' }, kids.map((p) => button([face(p.look, s.clubs[s.mine]!.kit, p.age, 2), h('span', { class: 'info' }, h('b', {}, starMark(p), fullName(p)), h('span', {}, pos(p), ` ${p.age} years old`), h('span', {}, `Rating ${ovr(p)}, ceiling ${potText(p)}`), traitList(p, false))], { class: 'prospect', label: `${fullName(p)}, ${p.pos}, ${p.age}, rating ${ovr(p)}, ceiling ${potText(p)}`, onclick: () => prospectDialog(a, p.id) })))
      : h('div', { class: 'empty' }, h('p', {}, wait > 0 ? 'No prospects yet. New faces arrive halfway through the season.' : 'The academy is empty until next season.'), h('p', { class: 'dim' }, 'A better academy brings more of them, and a chief scout judges their ceilings more sharply.'), button('See the academy building', { onclick: () => { a.view.club = 'buildings'; a.go('club'); } })));
}
