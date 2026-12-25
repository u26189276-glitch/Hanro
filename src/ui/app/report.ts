import { audio } from '../../audio/audio';
import { money } from '../../career/economy';
import { nth, opponentOf } from '../../career/matchday';
import { ATTRS } from '../../career/players';
import { weekTotal, type WeekReport } from '../../career/week';
import { button, h } from '../dom';
import type { App } from './app';
import { crest, signed } from './widgets';

/** What happened this week and what it changed. */
export function reportScreen(a: App, w: WeekReport): HTMLElement {
  const { s } = a;
  const r = w.result;
  const us = s.clubs[s.mine]!;
  const them = w.fixture ? s.clubs[opponentOf(s, w.fixture)]! : null;
  const ids = r ? [...r.ratings].sort((x, y) => y.rating - x.rating) : [];
  const goals = (side: 0 | 1): string => {
    const m = new Map<string, number[]>();
    for (const g of r!.goals) if (g.side === side) m.set(g.name, [...(m.get(g.name) ?? []), g.min]);
    return [...m].map(([n, t]) => `${n} ${t.map((x) => `${x}'`).join(' ')}`).join(', ');
  };
  const won = r && (r.us > r.them || (r.shootout && r.shootout.us > r.shootout.them));
  const lost = r && (r.us < r.them || (r.shootout && r.shootout.us < r.shootout.them));
  const stat = (n: string, x: number, y: number, unit = ''): HTMLElement => h('tr', {}, h('td', {}, `${x}${unit}`), h('th', { scope: 'row' }, n), h('td', {}, `${y}${unit}`));
  const total = weekTotal(w);
  const go = button(w.seasonOver ? 'See the season review' : 'Next week', { kind: 'main', class: 'huge', onclick: () => a.closeReport() });
  if (w.notes.some((n) => n.text.startsWith('You have won'))) setTimeout(() => audio.jingle('trophy'), 300);
  return h('div', { class: 'reportpage' },
    h('div', { class: `result ${won ? 'won' : lost ? 'lost' : ''}` }, r && them ? [h('div', { class: 'side' }, crest(us, 1.5), h('b', {}, us.name), h('span', {}, goals(0))), h('div', { class: 'score' }, h('b', {}, `${r.us}–${r.them}`), h('span', {}, r.shootout ? `${r.shootout.us}–${r.shootout.them} in the shootout` : w.title)), h('div', { class: 'side' }, crest(them, 1.5), h('b', {}, them.name), h('span', {}, goals(1)))]
      : h('div', { class: 'score' }, h('b', {}, 'Week over'), h('span', {}, 'The rest of the league played on.'))),
    h('div', { class: 'cols three scroll' },
      r ? h('section', { class: 'card' }, h('h3', {}, 'Ratings'), h('ol', { class: 'ratings' }, ids.slice(0, 13).map((x) => {
        const p = s.players[x.id];
        return h('li', { class: x.id === r.star ? 'star' : '' }, h('span', {}, p ? `${p.first[0]} ${p.last}` : 'Left the club', x.id === r.star ? ' ★' : ''), h('b', { class: x.rating >= 7.5 ? 'good' : x.rating < 5.5 ? 'bad' : '' }, x.rating.toFixed(1)));
      })), h('p', { class: 'dim' }, '★ Player of the match')) : null,
      h('section', { class: 'card' }, r ? [h('h3', {}, 'The match'), h('table', { class: 'stats' }, h('tbody', {}, stat('Shots', r.stats[0].shots, r.stats[1].shots), stat('On target', r.stats[0].onTarget, r.stats[1].onTarget), stat('Corners', r.stats[0].corners, r.stats[1].corners), stat('Entries', r.stats[0].entries, r.stats[1].entries), stat('Possession', r.stats[0].possession, r.stats[1].possession, '%')))] : null,
        h('h3', {}, 'Money'), h('table', { class: 'ledger' }, h('tbody', {}, w.lines.map((l) => h('tr', {}, h('th', { scope: 'row' }, l.label), h('td', { class: 'n' }, `${l.amount > 0 ? '+' : '−'}${money(Math.abs(l.amount))}`))), h('tr', { class: 'sum' }, h('th', { scope: 'row' }, 'This week'), h('td', { class: `n ${total < 0 ? 'bad' : 'good'}` }, `${total < 0 ? '−' : '+'}${money(Math.abs(total))}`))))),
      h('section', { class: 'card' }, h('h3', {}, 'What changed'),
        h('ul', { class: 'changes' }, w.crowd ? h('li', {}, `Crowd: ${w.crowd.toLocaleString('en')}`) : null, h('li', { class: w.board < 0 ? 'bad' : '' }, `Board confidence ${signed(w.board)}`), h('li', { class: w.fans < 0 ? 'bad' : '' }, `Fan support ${signed(w.fans)}`),
          h('li', { class: w.rank[1] > w.rank[0] ? 'bad' : '' }, w.rank[0] === w.rank[1] ? `Still ${nth(w.rank[1])} in the league` : `${w.rank[1] < w.rank[0] ? 'Up' : 'Down'} from ${nth(w.rank[0])} to ${nth(w.rank[1])}`),
          w.notes.map((n) => h('li', { class: n.tone }, n.text)),
          w.gains.slice(0, 8).map((g) => h('li', { class: 'good' }, `${g.name}: ${g.attrs.map((k) => ATTRS.find((x) => x.id === k)!.name.toLowerCase()).join(' and ')} up`)), w.gains.length > 8 ? h('li', { class: 'good' }, `${w.gains.length - 8} more players improved`) : null))),
    h('div', { class: 'actions' }, go));
}
