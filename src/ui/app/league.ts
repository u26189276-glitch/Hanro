import { CUP_NAME, DIV_NAMES } from '../../career/names';
import { avgRating, playersOf } from '../../career/players';
import { CUP_ROUNDS, divTable } from '../../career/season';
import type { Fixture, Player } from '../../career/types';
import { MOVES } from '../../career/review';
import { button, h } from '../dom';
import type { App } from './app';
import { formDots, lastFive } from './home';
import { tabs } from './team';
import { clubName, playerCell, pos, signed, table } from './widgets';

export function leagueScreen(a: App): HTMLElement {
  const { s } = a;
  const v = a.view.league ?? 'table';
  const div = Number(a.view.div ?? s.clubs[s.mine]!.div);
  const divs = h('div', { class: 'seg', role: 'group', 'aria-label': 'Division' }, [1, 2, 3].map((d) => button(DIV_NAMES[d - 1]!.split(' ')[0]!, { class: 'small', pressed: d === div, label: DIV_NAMES[d - 1], onclick: () => { a.view.div = String(d); a.draw(); } })));
  return h('div', { class: 'page' }, h('div', { class: 'pagehead' }, tabs(a, 'league', [['table', 'Table'], ['fixtures', 'Fixtures'], ['cup', 'Cup'], ['stats', 'Players']]), v === 'table' || v === 'stats' ? divs : null),
    h('div', { class: 'scroll grow' }, v === 'table' ? standings(a, div) : v === 'fixtures' ? fixtures(a) : v === 'cup' ? cupView(a) : leaders(a, div)));
}

function standings(a: App, div: number): HTMLElement {
  const { s } = a;
  const rows = divTable(s, div);
  return h('div', { class: 'stack' }, h('table', { class: 'list standings' }, h('thead', {}, h('tr', {}, [['', 'Place'], ['Club', ''], ['P', 'Played'], ['W', 'Won'], ['D', 'Drawn'], ['L', 'Lost'], ['GF', 'Goals for'], ['GA', 'Goals against'], ['GD', 'Goal difference'], ['Pts', 'Points'], ['Form', '']].map(([x, t]) => h('th', { scope: 'col', title: t || undefined, class: x === 'Club' || x === 'Form' ? '' : 'n' }, x!)))),
    h('tbody', {}, rows.map((r, i) => h('tr', { class: `${r.club === s.mine ? 'mine' : ''} ${div > 1 && i < MOVES ? 'up' : ''} ${div < 3 && i >= 8 - MOVES ? 'down' : ''}` }, h('td', { class: 'n' }, `${i + 1}${div > 1 && i < MOVES ? '▲' : div < 3 && i >= 8 - MOVES ? '▼' : ''}`), h('td', {}, clubName(s, r.club)),
      [r.p, r.w, r.d, r.l, r.gf, r.ga, signed(r.gf - r.ga)].map((x) => h('td', { class: 'n' }, String(x))), h('td', { class: 'n' }, h('b', {}, String(r.pts))), h('td', {}, formDots(lastFive(s, r.club))))))),
    h('p', { class: 'dim' }, div === 1 ? '▼ The last two go down. First place wins the title.' : div === 2 ? '▲ The top two go up. ▼ The last two go down.' : '▲ The top two go up. Nobody drops out of the last division.'));
}

const score = (f: Fixture): string => (f.hs === undefined ? 'v' : `${f.hs}–${f.as}`);
function fixtures(a: App): HTMLElement {
  const { s } = a;
  return h('table', { class: 'list' }, h('thead', {}, h('tr', {}, ['Week', 'Match', 'Opponent', '', 'Result'].map((x, i) => h('th', { scope: 'col', class: i ? '' : 'n' }, x)))), h('tbody', {}, s.calendar.map((slot, w) => {
    const pool = slot.type === 'league' ? s.league[s.clubs[s.mine]!.div - 1]![slot.round]! : (s.cup.rounds[slot.round]?.ties ?? []);
    const f = pool.find((x) => x.home === s.mine || x.away === s.mine);
    const name = slot.type === 'cup' ? `Cup, ${CUP_ROUNDS[slot.round]!.toLowerCase()}` : `League ${slot.round + 1}`;
    const known = slot.type === 'league' || s.cup.rounds[slot.round];
    let res: HTMLElement | string = '';
    if (f && f.hs !== undefined) {
      const us = f.home === s.mine ? f.hs : f.as!;
      const them = f.home === s.mine ? f.as! : f.hs;
      const k = us > them || f.so === s.mine ? 'W' : us < them || f.so !== undefined ? 'L' : 'D';
      res = h('span', { class: 'form' }, h('i', { class: k }, k), ` ${us}–${them}${f.so !== undefined ? ', shootout' : ''}`);
    }
    return h('tr', { class: `${w === s.week ? 'mine' : ''} ${slot.type}` }, h('td', { class: 'n' }, String(w + 1)), h('td', {}, name), h('td', {}, f ? clubName(s, f.home === s.mine ? f.away : f.home) : h('span', { class: 'dim' }, known ? 'No match' : 'If you are still in')), h('td', {}, f ? (slot.type === 'cup' && slot.round === 4 ? 'Neutral' : f.home === s.mine ? 'Home' : 'Away') : ''), h('td', {}, res));
  })));
}

function cupView(a: App): HTMLElement {
  const { s } = a;
  return h('div', { class: 'stack' }, h('h3', {}, CUP_NAME), h('p', { class: 'dim' }, 'Level ties go to a shootout. The Premier Circle clubs join in the second round.'),
    h('div', { class: 'cupcols' }, [...s.cup.rounds].reverse().map((r) => h('section', { class: 'card' }, h('h3', {}, r.name), r.ties.map((f) => h('div', { class: `tie ${f.home === s.mine || f.away === s.mine ? 'mine' : ''}` }, clubName(s, f.home), h('b', {}, score(f), f.so !== undefined ? '*' : ''), clubName(s, f.away)))))),
    s.cup.rounds.some((r) => r.ties.some((t) => t.so !== undefined)) ? h('p', { class: 'dim' }, '* Decided by a shootout.') : null);
}

function leaders(a: App, div: number): HTMLElement {
  const { s } = a;
  const all = s.clubs.filter((c) => c.div === div).flatMap((c) => playersOf(s, c.id).map((p) => ({ p, c })));
  type Row = (typeof all)[number];
  const board = (name: string, val: (p: Player) => number, show: (n: number) => string, min = 1): HTMLElement => {
    const top = all.filter((x) => val(x.p) >= min).sort((x, y) => val(y.p) - val(x.p)).slice(0, 8);
    return h('section', { class: 'card' }, h('h3', {}, name), top.length ? table<Row>(`lead-${name}`, [{ name: 'Player', cell: (x) => playerCell(x.p) }, { name: '', cell: (x) => pos(x.p) }, { name: 'Club', cell: (x) => x.c.short }, { name: '#', title: name, cell: (x) => h('b', {}, show(val(x.p))), cls: 'n' }], top, { mark: (x) => (x.c.id === s.mine ? 'mine' : '') }) : h('p', { class: 'dim' }, 'Nothing to count yet.'));
  };
  return h('div', { class: 'cols three' }, board('Goals', (p) => p.season.goals, String), board('Assists', (p) => p.season.assists, String), board('Average rating', (p) => (p.season.apps >= 3 ? avgRating(p.season) : 0), (n) => n.toFixed(2)));
}
