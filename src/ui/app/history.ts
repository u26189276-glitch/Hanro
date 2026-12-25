import { money } from '../../career/economy';
import { h } from '../dom';
import type { App } from './app';
import { tabs } from './team';
import { cup, face, kv, pos } from './widgets';

export const trophyColour = (title: string): string => (title.startsWith('Promoted') ? '#a9b0bf' : title.includes('Premier') ? '#f7c331' : title.includes('Cup') ? '#1fa7a0' : title.includes('Second') ? '#d3daee' : '#b57b44');
export function historyScreen(a: App): HTMLElement {
  const { s } = a;
  const v = a.view.history ?? 'trophies';
  const m = s.manager;
  const r = s.records;
  const body = v === 'trophies'
    ? s.honours.length ? h('div', { class: 'trophies' }, s.honours.map((x) => h('figure', {}, cup(trophyColour(x.title), 2, x.title.startsWith('Promoted')), h('figcaption', {}, h('b', {}, x.title), h('span', {}, `Season ${x.season}, ${x.club}`)))))
      : h('div', { class: 'empty' }, cup('#97a3c9', 2), h('p', {}, 'The cabinet is empty, but it has been dusted.'), h('p', { class: 'dim' }, 'Win a division, earn promotion or lift the Lantern Cup to put something in it.'))
    : v === 'records' ? h('div', { class: 'cols pad' },
      h('div', { class: 'stack' }, h('h3', {}, 'Matches'), kv('Biggest win', r.bigWin?.text ?? 'None yet'), kv('Heaviest defeat', r.bigLoss?.text ?? 'None yet'), kv('Longest winning run', String(r.streak)), kv('Biggest home crowd', r.crowd ? `${r.crowd.n.toLocaleString('en')} ${r.crowd.text}` : 'None yet'), kv('Corners won', `${s.tally.corners}, scored ${s.tally.cornerGoals}`), kv('Saves', String(s.tally.saves))),
      h('div', { class: 'stack' }, h('h3', {}, 'Players'), kv('Goals in a season', r.seasonGoals ? `${r.seasonGoals.name}, ${r.seasonGoals.n}` : 'After season one'), kv('Goals for one club', r.topScorer ? `${r.topScorer.name}, ${r.topScorer.n}` : 'After season one'), kv('Matches for one club', r.mostApps ? `${r.mostApps.name}, ${r.mostApps.n}` : 'After season one'), kv('Dearest signing', r.buy ? `${r.buy.name}, ${money(r.buy.n)}` : 'None yet'), kv('Record sale', r.sale ? `${r.sale.name}, ${money(r.sale.n)}` : 'None yet'),
        h('h3', {}, m.name), kv('Record', `${m.w} won, ${m.d} drawn, ${m.l} lost`), kv('Seasons finished', String(m.seasons)), kv('Reputation', `${Math.round(m.rep)} of 100`), kv('Times sacked', String(m.sacked))))
      : s.legends.length ? h('div', { class: 'cards' }, [...s.legends].reverse().map((l) => h('div', { class: 'legend' }, face(l.look, l.kit, 30, 2), h('div', { class: 'info' }, h('b', {}, l.name), h('span', {}, pos(l.pos), ` ${l.club}, until season ${l.season}`), h('span', {}, `${l.apps} matches, ${l.goals} goals${l.awards ? `, ${l.awards} award${l.awards > 1 ? 's' : ''}` : ''}`)))))
        : h('div', { class: 'empty' }, h('p', {}, 'Nobody has been honoured yet.'), h('p', { class: 'dim' }, 'Long servants, top scorers and award winners take their place here when they leave or retire.'));
  return h('div', { class: 'page' }, h('div', { class: 'pagehead' }, tabs(a, 'history', [['trophies', 'Trophies'], ['records', 'Records'], ['legends', 'Hall of fame']])), h('div', { class: 'scroll grow' }, body));
}
