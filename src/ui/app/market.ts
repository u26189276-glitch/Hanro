import { money } from '../../career/economy';
import { demand } from '../../career/market';
import { fullName, ovr, playersOf, seenOvr, valueOf } from '../../career/players';
import type { Listing } from '../../career/types';
import { button, h } from '../dom';
import type { App } from './app';
import { acceptOffer, playerDialog, targetDialog } from './player';
import { tabs } from './team';
import { clubName, playerCell, pos, potText, ratingText, table } from './widgets';

export function marketScreen(a: App): HTMLElement {
  const { s } = a;
  const v = a.view.market ?? 'buy';
  const who = a.view.marketPos ?? 'all';
  const p = (l: Listing) => s.players[l.player]!;
  const list = s.market.filter((l) => (v === 'free' ? l.from === null : l.from !== null) && (who === 'all' || p(l).pos === who));
  const weakest = (x: string): number => Math.min(...playersOf(s, s.mine).filter((q) => q.pos === x).map(ovr), 99);
  return h('div', { class: 'page' }, h('div', { class: 'pagehead' }, tabs(a, 'market', [['buy', 'For sale'], ['free', 'Free agents'], ['offers', `Offers to you${s.offers.length ? ` (${s.offers.length})` : ''}`]]),
    v === 'offers' ? null : h('div', { class: 'seg', role: 'group', 'aria-label': 'Position' }, ['all', 'GK', 'DF', 'MF', 'FW'].map((x) => button(x === 'all' ? 'All' : x, { class: 'small', pressed: who === x, onclick: () => { a.view.marketPos = x; a.draw(); } })))),
    v === 'offers' ? offers(a) : h('div', { class: 'scroll grow' }, list.length ? table<Listing>('market', [
      { name: 'Name', cell: (l) => playerCell(p(l), () => targetDialog(a, l)), sort: (l) => p(l).last }, { name: 'Pos', cell: (l) => pos(p(l)), sort: (l) => p(l).pos }, { name: 'Age', cell: (l) => p(l).age, sort: (l) => p(l).age, cls: 'n' },
      { name: 'Rating', cell: (l) => h('b', { class: seenOvr(p(l)).lo > weakest(p(l).pos) ? 'good' : '' }, ratingText(p(l))), sort: (l) => seenOvr(p(l)).lo, cls: 'n' }, { name: 'Ceiling', title: 'Estimated best rating', cell: (l) => potText(p(l)), cls: 'n' },
      { name: 'From', cell: (l) => (l.from === null ? 'Free' : clubName(s, l.from)), sort: (l) => l.from ?? -1 }, { name: 'Fee', cell: (l) => (l.fee ? h('span', { class: l.fee > s.office.balance ? 'bad' : '' }, money(l.fee)) : '–'), sort: (l) => l.fee, cls: 'n' },
      { name: 'Wage', cell: (l) => money(demand(s, p(l), false)), sort: (l) => demand(s, p(l), false), cls: 'n' }, { name: 'Weeks', title: 'Weeks left on the list', cell: (l) => l.weeks, sort: (l) => l.weeks, cls: 'n' },
    ], list, { open: (l) => targetDialog(a, l), redraw: () => a.draw() }) : h('p', { class: 'empty' }, 'Nobody in this position this week. New names arrive after every match.')),
    v === 'offers' ? null : h('p', { class: 'dim foot' }, `Green ratings would improve your weakest player there. You have ${money(s.office.balance)} and ${s.office.scoutsLeft} scout report${s.office.scoutsLeft === 1 ? '' : 's'} left this week.`));
}
function offers(a: App): HTMLElement {
  const { s } = a;
  if (!s.offers.length) return h('p', { class: 'empty' }, 'No offers at the moment. Open a player and list them for transfer to invite some.');
  return h('div', { class: 'scroll grow stack' }, s.offers.map((o) => {
    const p = s.players[o.player]!;
    return h('div', { class: 'offer' }, pos(p), h('div', { class: 'grow' }, h('b', {}, fullName(p)), h('span', {}, `${s.clubs[o.from]!.name} offer ${money(o.fee)}. Value about ${money(valueOf(p))}. ${o.weeks} week${o.weeks > 1 ? 's' : ''} to decide.`)),
      button('Profile', { class: 'small', label: `Profile of ${fullName(p)}`, onclick: () => playerDialog(a, p.id) }), button('Refuse', { class: 'small', label: `Refuse the offer for ${fullName(p)}`, onclick: () => { s.offers = s.offers.filter((x) => x !== o); a.commit(); } }),
      button('Accept', { kind: 'main', class: 'small', label: `Accept the offer for ${fullName(p)}`, onclick: () => acceptOffer(a, p.id, o.from, o.fee) }));
  }));
}
