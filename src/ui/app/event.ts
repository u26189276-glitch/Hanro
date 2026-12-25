import { Rng } from '../../core/rng';
import { answerEvent, choiceText, eventOf, fillNames } from '../../career/events';
import { fixLineup } from '../../career/lineup';
import { button, h } from '../dom';
import type { App } from './app';
import { face, pos, starMark } from './widgets';

export function eventDialog(a: App): void {
  const x = eventOf(a.s)!;
  const { e, who } = x;
  let answer = '';
  a.dialog(e.title, (d) => answer
    ? h('div', { class: 'stack event' }, h('h2', {}, e.title), h('p', {}, answer), h('div', { class: 'actions' }, button('Continue', { kind: 'main', onclick: d.close })))
    : h('div', { class: 'stack event' }, h('h2', {}, e.title),
      h('div', { class: 'story' }, who.length ? h('div', { class: 'faces' }, who.map((p) => h('div', { class: 'person' }, face(p.look, a.s.clubs[a.s.mine]!.kit, p.age), h('span', {}, starMark(p), p.last), pos(p)))) : null, h('p', {}, fillNames(e.text, who))),
      h('div', { class: 'stack' }, e.choices.map((c, i) => button([h('b', {}, fillNames(c.label, who)), h('span', {}, choiceText(a.s, c, who))], { class: 'option', onclick: () => {
        const r = new Rng(a.s.rng);
        answer = answerEvent(a.s, i, r);
        a.s.rng = Math.floor(r.next() * 4294967296);
        fixLineup(a.s);
        if (!answer) d.close();
        a.commit();
      } })))), { locked: true, cls: 'wide' });
}
