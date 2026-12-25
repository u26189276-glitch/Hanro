import { money } from '../../career/economy';
import { CUP_NAME, DIV_NAMES } from '../../career/names';
import { fullName, ovr, playersOf } from '../../career/players';
import { nth } from '../../career/matchday';
import { nextSeason } from '../../career/review';
import { button, h } from '../dom';
import type { App } from './app';
import { trophyColour } from './history';
import { playerDialog } from './player';
import { crest, cup, face, kv, pos, signed } from './widgets';

/** The summer: results, awards, contracts that end, and which club comes next. */
export function reviewScreen(a: App): HTMLElement {
  const { s } = a;
  const r = s.review!;
  const club = s.clubs[s.mine]!;
  const page = a.view.review ?? 'season';
  const go = (p: string): void => { a.view.review = p; a.draw(true); };
  const next = (id: number | null): void => {
    const old = club.name;
    nextSeason(s, id);
    delete a.view.review;
    a.route = 'home';
    a.save();
    a.enter();
    a.toast(id === null ? `Season ${s.season} begins.` : `Goodbye ${old}, hello ${s.clubs[s.mine]!.name}.`);
  };
  const headline = r.move === 'champion' ? 'Champions!' : r.move === 'up' ? (r.rank === 1 ? 'Champions and promoted!' : 'Promoted!') : r.move === 'down' ? 'Relegated' : r.objectiveMet ? 'Job done' : 'Not quite enough';
  const ending = playersOf(s, s.mine).filter((p) => p.years <= 1 && !r.retired.some((x) => x.id === p.id));
  let body: HTMLElement;
  let actions: HTMLElement[];
  if (page === 'season') {
    body = h('div', { class: 'cols three scroll' },
      h('section', { class: 'card' }, h('h3', {}, 'Your season'), kv('League', `${nth(r.rank)} in the ${DIV_NAMES[r.div - 1]}`), kv('Target', r.objectiveMet ? 'Met' : 'Missed', r.objectiveMet ? 'good' : 'bad'), kv(CUP_NAME, r.cup), kv('Prize money', money(r.prize)), kv('Board confidence', `${Math.round(s.office.confidence)} of 100`),
        r.rank === 1 || r.move === 'up' || r.cup === 'Winners' ? h('div', { class: 'row center' }, r.rank === 1 ? cup(trophyColour(DIV_NAMES[r.div - 1]!), 2) : r.move === 'up' ? cup('#a9b0bf', 2, true) : null, r.cup === 'Winners' ? cup('#1fa7a0', 2) : null) : null),
      h('section', { class: 'card' }, h('h3', {}, `Awards, ${DIV_NAMES[r.div - 1]}`), r.awards.map((w) => h('div', { class: `row award ${w.ours ? 'mine' : ''}` }, face(w.look, w.kit), h('div', { class: 'grow' }, h('b', {}, w.title), h('span', {}, `${w.name}, ${w.club}`))))),
      h('section', { class: 'card' }, h('h3', {}, 'Around the leagues'), r.champions.map((c) => h('div', { class: 'row' }, crest(s.clubs[c.club]!, 0.5), h('span', { class: 'grow' }, `${DIV_NAMES[c.div - 1]}: ${s.clubs[c.club]!.name}`))), h('div', { class: 'row' }, crest(s.clubs[r.cupWinner]!, 0.5), h('span', { class: 'grow' }, `${CUP_NAME}: ${s.clubs[r.cupWinner]!.name}`)),
        h('p', {}, h('b', {}, 'Going up: '), r.promoted.join(', ')), h('p', {}, h('b', {}, 'Going down: '), r.relegated.join(', '))));
    actions = [button('Your squad', { kind: 'main', onclick: () => go('squad') })];
  } else if (page === 'squad') {
    body = h('div', { class: 'cols three scroll' },
      h('section', { class: 'card wide' }, h('h3', {}, 'Contracts that end now'), r.sacked ? h('p', { class: 'dim' }, 'That is somebody else\'s problem now.') : ending.length ? ending.map((p) => h('div', { class: 'row' }, pos(p), h('span', { class: 'grow' }, `${fullName(p)}, ${p.age}, rating ${ovr(p)}`), button('Renew', { class: 'small', label: `Renew ${fullName(p)}`, onclick: () => playerDialog(a, p.id) }))) : h('p', { class: 'dim' }, 'Everyone else is staying.'),
        ending.length && !r.sacked ? h('p', { class: 'dim' }, 'Anyone you do not renew leaves on a free transfer.') : null),
      h('section', { class: 'card' }, h('h3', {}, 'Retiring'), r.retired.length ? r.retired.map((x) => h('p', {}, x.name, x.legend ? h('b', { class: 'good' }, ' enters the hall of fame') : '')) : h('p', { class: 'dim' }, 'Nobody this year.')),
      h('section', { class: 'card' }, h('h3', {}, 'Who changed most'), r.developed.length ? r.developed.map((d) => h('div', { class: 'row' }, h('span', { class: 'grow' }, d.name), h('span', {}, `${d.from} to ${d.to}`), h('b', { class: d.to > d.from ? 'good' : 'bad' }, signed(d.to - d.from)))) : h('p', { class: 'dim' }, 'A steady year.')));
    actions = [button('Back', { sound: 'back', onclick: () => go('season') }), r.sacked || r.offers.length ? button('Your future', { kind: 'main', onclick: () => go('jobs') }) : button(`Start season ${s.season + 1}`, { kind: 'main', onclick: () => start(ending.length, () => next(null)) })];
  } else {
    body = h('div', { class: 'stack scroll' }, r.sacked ? h('div', { class: 'card' }, h('h2', {}, 'You have been sacked'), h('p', {}, `${club.name} missed the target and the board has run out of patience. Other clubs have called.`)) : h('div', { class: 'card' }, h('h2', {}, 'The phone is ringing'), h('p', {}, `Your work at ${club.name} has been noticed. You can move or stay.`)),
      h('div', { class: 'cards two' }, r.offers.map((o) => {
        const c = s.clubs[o.club]!;
        const to = c.div - (r.promoted.includes(c.name) ? 1 : 0) + (r.relegated.includes(c.name) ? 1 : 0);
        return h('section', { class: 'card job' }, h('div', { class: 'row' }, crest(c, 2), h('div', { class: 'grow' }, h('h3', {}, c.name), h('span', {}, `Next season in the ${DIV_NAMES[to - 1]}`), h('span', {}, o.why))), button(`Join ${c.name}`, { kind: r.sacked ? 'main' : 'plain', onclick: () => a.confirm(`Join ${c.name}?`, `You leave ${club.name}, its players and its trophies behind. Your own record comes with you.`, 'Take the job', () => next(o.club), false) }));
      })));
    actions = [button('Back', { sound: 'back', onclick: () => go('squad') }), r.sacked ? h('span', { class: 'dim' }, 'Choose a club to carry on.') : button(`Stay at ${club.name}`, { kind: 'main', onclick: () => start(ending.length, () => next(null)) })];
  }
  function start(n: number, act: () => void): void {
    if (n) a.confirm('Contracts are still open', `${n} player${n > 1 ? 's' : ''} will leave for nothing if you go on.`, 'Go on', act);
    else act();
  }
  return h('div', { class: 'reviewpage' }, h('div', { class: `result ${r.move === 'down' || r.sacked ? 'lost' : r.objectiveMet ? 'won' : ''}` }, h('div', { class: 'score' }, h('b', {}, headline), h('span', {}, `Season ${r.season}: ${nth(r.rank)} place`))), body, h('div', { class: 'actions' }, actions));
}
