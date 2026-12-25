import { BENCH, fixLineup, pickLineup, slotsFor, SQUAD_MAX, STAR_MAX } from '../../career/lineup';
import { money, wageBill } from '../../career/economy';
import { ovr, playersOf, shortName } from '../../career/players';
import type { Lineup, Player } from '../../career/types';
import { FORMATIONS, type Stance, type Tempo } from '../../match/types';
import { button, h } from '../dom';
import type { App } from './app';
import { playerDialog } from './player';
import { bar, choose, face, formWord, moraleWord, playerCell, pos, starMark, stateOf, table } from './widgets';

const TABS = [['lineup', 'Line-up'], ['tactics', 'Tactics'], ['squad', 'Squad']] as const;
export const tabs = (a: App, key: string, list: readonly (readonly [string, string])[]): HTMLElement =>
  h('div', { class: 'seg tabs', role: 'group', 'aria-label': 'Views' }, list.map(([id, name]) => button(name, { class: 'small', pressed: (a.view[key] ?? list[0]![0]) === id, onclick: () => { a.view[key] = id; a.draw(); } })));

export function teamScreen(a: App): HTMLElement {
  const v = a.view.team ?? 'lineup';
  const squad = playersOf(a.s, a.s.mine);
  return h('div', { class: 'page' }, h('div', { class: 'pagehead' }, tabs(a, 'team', TABS), h('span', { class: 'dim' }, `${squad.length} of ${SQUAD_MAX} players, ${squad.filter((p) => p.star).length} of ${STAR_MAX} stars, wages ${money(wageBill(a.s))} of ${money(a.s.office.wageCap)}`)),
    v === 'squad' ? squadList(a, squad) : v === 'tactics' ? tactics(a) : lineup(a));
}

let picked: number | null = null;
function lineup(a: App): HTMLElement {
  const { s } = a;
  const o = s.office;
  const club = s.clubs[s.mine]!;
  if (picked !== null && !club.squad.includes(picked)) picked = null;
  const slots = slotsFor(club.formation);
  const swap = (id: number): void => {
    if (picked === null) {
      picked = id;
      return a.draw();
    }
    const x = picked;
    picked = null;
    if (x === id) return a.draw();
    const l = o.lineup;
    const where = (k: number): [number[], number] | null => (l.xi.includes(k) ? [l.xi, l.xi.indexOf(k)] : l.bench.includes(k) ? [l.bench, l.bench.indexOf(k)] : null);
    const p = where(x);
    const q = where(id);
    const inGoal = (w: [number[], number] | null): boolean => !!w && w[0] === l.xi && w[1] === 0;
    const gk = (k: number): boolean => s.players[k]!.pos === 'GK';
    if ((inGoal(p) && !gk(id)) || (inGoal(q) && !gk(x))) return void (a.draw(), a.toast('Only a goalkeeper can play in goal.', true));
    if ((gk(x) && q && !inGoal(q)) || (gk(id) && p && !inGoal(p))) return void (a.draw(), a.toast('Goalkeepers only play in goal.', true));
    const out = [x, id].find((k) => (s.players[k]!.injury || s.players[k]!.ban) && !(where(k)));
    if (out !== undefined) return void (a.draw(), a.toast(`${shortName(s.players[out]!)} cannot play this week.`, true));
    if (p) p[0][p[1]] = id;
    if (q) q[0][q[1]] = x;
    o.auto = false;
    fixLineup(s);
    a.commit();
  };
  const chip = (id: number, slot?: string): HTMLElement => {
    const p = s.players[id]!;
    const off = slot && slot !== p.pos;
    return button([h('span', { class: 'top' }, starMark(p), shortName(p)), h('span', { class: 'low' }, h('b', {}, String(ovr(p))), h('span', {}, formWord(p.form)), bar(p.energy, 100, { low: 55, label: `Energy ${Math.round(p.energy)}` })), off ? h('i', { class: 'off' }, `Plays ${p.pos}`) : null],
      { class: `chip ${picked === id ? 'picked' : ''} ${p.injury || p.ban ? 'out' : ''}`, onclick: () => swap(id), label: `${p.first} ${p.last}, ${p.pos}, rating ${ovr(p)}, energy ${Math.round(p.energy)}${picked === id ? ', selected' : ''}` });
  };
  const rows: { pos: string; ids: number[] }[] = [];
  o.lineup.xi.forEach((id, i) => {
    const last = rows[rows.length - 1];
    if (last && last.pos === slots[i]) last.ids.push(id);
    else rows.push({ pos: slots[i]!, ids: [id] });
  });
  const rest = playersOf(s, s.mine).filter((p) => !o.lineup.xi.includes(p.id) && !o.lineup.bench.includes(p.id));
  return h('div', { class: 'lineup' },
    h('div', { class: 'turf' }, rows.map((r) => h('div', { class: 'col', style: { '--n': String(r.ids.length) } }, r.ids.map((id) => chip(id, r.pos))))),
    h('div', { class: 'benchrow' },
      h('div', { class: 'grow stack tight' }, h('h3', {}, `Bench, up to ${BENCH}`), h('div', { class: 'chips' }, o.lineup.bench.map((id) => chip(id)))),
      h('div', { class: 'grow stack tight' }, h('h3', {}, 'Not in the squad'), h('div', { class: 'chips' }, rest.length ? rest.map((p) => (p.injury || p.ban ? h('span', { class: 'chip-out' }, `${shortName(p)}: ${stateOf(p)}`) : chip(p.id))) : h('span', { class: 'dim' }, 'Everyone is involved.')))),
    h('div', { class: 'actions spread' }, h('span', { class: 'dim' }, picked ? 'Now pick who to swap with.' : o.auto ? 'Your assistant picks the best side each week.' : 'Pick two players to swap them.'),
      picked ? button('Open profile', { class: 'small', onclick: () => { const id = picked!; picked = null; a.draw(); playerDialog(a, id); } }) : null,
      button('Best side now', { class: 'small', onclick: () => { const spec = o.lineup; o.lineup = keepSpecialists(spec, pickLineup(playersOf(s, s.mine), club.formation)); a.commit(); } }),
      button(o.auto ? 'Picked for you: on' : 'Picked for you: off', { class: 'small', pressed: o.auto, onclick: () => { o.auto = !o.auto; fixLineup(s); a.commit(); } })));
}
const keepSpecialists = (old: Lineup, next: Lineup): Lineup => {
  const k = (id: number, alt: number): number => (next.xi.includes(id) ? id : alt);
  return { ...next, injector: k(old.injector, next.injector), trapper: k(old.trapper, next.trapper), flicker: k(old.flicker, next.flicker), stroke: k(old.stroke, next.stroke) };
};

function tactics(a: App): HTMLElement {
  const { s } = a;
  const c = s.clubs[s.mine]!;
  const l = s.office.lineup;
  const field = l.xi.map((id) => s.players[id]!).filter((p) => p.pos !== 'GK');
  const role = (name: string, key: 'injector' | 'trapper' | 'flicker' | 'stroke', why: string, val: (p: Player) => number, unit: string): HTMLElement => {
    const p = s.players[l[key]]!;
    const order = [...field].sort((x, y) => val(y) - val(x));
    const sel = h('select', { 'aria-label': name }, order.map((q) => h('option', { value: String(q.id), selected: q.id === p.id }, `${q.first[0]} ${q.last}, ${unit} ${val(q)}`)));
    sel.value = String(p.id);
    sel.addEventListener('change', () => { l[key] = Number(sel.value); a.commit(); });
    return h('div', { class: 'role' }, face(p.look, c.kit, p.age), h('div', { class: 'grow' }, h('b', {}, name), h('small', {}, why)), sel);
  };
  return h('div', { class: 'cols scroll pad' },
    h('div', { class: 'stack' },
      choose('Formation', c.formation, Object.entries(FORMATIONS).map(([v, f]) => ({ v, name: v, note: f.note })), (v) => { c.formation = v; fixLineup(s); a.commit(); }),
      choose<Stance>('Without the ball', c.stance, [{ v: 'press', name: 'Press', note: 'Win it higher up. Legs go faster and gaps open.' }, { v: 'hold', name: 'Hold', note: 'A steady shape that gives little away.' }, { v: 'drop', name: 'Drop', note: 'Harder to break down, but your attacks start deep.' }], (v) => { c.stance = v; a.commit(); }),
      choose<Tempo>('With the ball', c.tempo, [{ v: 'patient', name: 'Patient', note: 'Fewer, longer attacks for both sides. Good for underdogs.' }, { v: 'balanced', name: 'Even', note: 'No bias either way.' }, { v: 'direct', name: 'Direct', note: 'More attacks for both sides. Good for favourites.' }], (v) => { c.tempo = v; a.commit(); }),
      h('p', { class: 'dim' }, 'You can change both of these at every quarter break.')),
    h('div', { class: 'stack' }, h('h3', {}, 'Set pieces'),
      role('Injector', 'injector', 'Pushes the corner out. Passing.', (p) => p.attrs.pas, 'pass'), role('Trapper', 'trapper', 'Stops it dead. Stick skills.', (p) => p.attrs.stk, 'stick'),
      role('Flicker', 'flicker', 'Takes the shot. Shooting.', (p) => p.attrs.sho, 'shoot'), role('Stroke taker', 'stroke', 'One against the keeper.', (p) => p.attrs.sho, 'shoot')));
}

function squadList(a: App, squad: Player[]): HTMLElement {
  const order = { GK: 0, DF: 1, MF: 2, FW: 3 };
  const rows = [...squad].sort((x, y) => order[x.pos] - order[y.pos] || ovr(y) - ovr(x));
  return h('div', { class: 'scroll grow' }, table<Player>('squad', [
    { name: 'No', title: 'Shirt number', cell: (p) => p.num, sort: (p) => p.num, cls: 'n' },
    { name: 'Name', cell: (p) => playerCell(p, () => playerDialog(a, p.id)), sort: (p) => p.last },
    { name: 'Pos', title: 'Position', cell: (p) => pos(p), sort: (p) => order[p.pos] },
    { name: 'Rtg', title: 'Rating', cell: (p) => h('b', {}, String(ovr(p))), sort: (p) => ovr(p), cls: 'n' },
    { name: 'Age', cell: (p) => p.age, sort: (p) => p.age, cls: 'n' },
    { name: 'Energy', cell: (p) => (p.injury || p.ban ? h('span', { class: 'bad' }, stateOf(p)) : bar(p.energy, 100, { low: 55 })), sort: (p) => p.energy },
    { name: 'Form', cell: (p) => formWord(p.form), sort: (p) => p.form },
    { name: 'Morale', cell: (p) => h('span', { class: p.morale < 30 ? 'bad' : '' }, moraleWord(p.morale)), sort: (p) => p.morale },
    { name: 'Gls', title: 'Goals this season', cell: (p) => p.season.goals, sort: (p) => p.season.goals, cls: 'n' },
    { name: 'Wage', cell: (p) => money(p.wage), sort: (p) => p.wage, cls: 'n' },
    { name: 'Yrs', title: 'Seasons left on contract', cell: (p) => h('span', { class: p.years <= 1 ? 'bad' : '' }, p.years <= 1 ? 'Last' : String(p.years)), sort: (p) => p.years, cls: 'n' },
  ], rows, { open: (p) => playerDialog(a, p.id), redraw: () => a.draw(), mark: (p) => (p.listed ? 'listed' : '') }));
}
