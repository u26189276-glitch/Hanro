import { sum } from '../../core/math';
import { attendance, CAPACITY, FACILITIES, MAX_LEVEL, money, staffBill, TICKETS, upgrade, upgradeCost, upkeep, wageBill } from '../../career/economy';
import { hire, release, STAFF } from '../../career/market';
import type { FacilityId, Ledger, StaffRole } from '../../career/types';
import { button, h } from '../dom';
import type { App } from './app';
import { tabs } from './team';
import { choose, face, kv } from './widgets';

export function clubScreen(a: App): HTMLElement {
  const v = a.view.club ?? 'money';
  return h('div', { class: 'page' }, h('div', { class: 'pagehead' }, tabs(a, 'club', [['money', 'Money'], ['buildings', 'Buildings'], ['staff', 'Coaches']])), v === 'money' ? finances(a) : v === 'buildings' ? buildings(a) : staff(a));
}

const NAMES: Record<keyof Ledger, string> = { gate: 'Tickets', sponsor: 'Sponsor', prize: 'Prize money', sales: 'Player sales', other: 'Other', wages: 'Player wages', staff: 'Coaches', upkeep: 'Building upkeep', transfers: 'Transfer fees', building: 'Building work' };
function finances(a: App): HTMLElement {
  const { s } = a;
  const o = s.office;
  const rows = (Object.keys(NAMES) as (keyof Ledger)[]).filter((k) => o.ledger[k] !== 0);
  const crowd = attendance(s, 40, false);
  const gate = Math.round((crowd * TICKETS[o.ticket].price * (1 + (3 - s.clubs[s.mine]!.div) * 0.22)) / 2);
  const week = o.sponsor.weekly - wageBill(s) - staffBill(s) - upkeep(o.facilities) + gate;
  const big = Math.max(1, ...rows.map((k) => Math.abs(o.ledger[k])));
  return h('div', { class: 'cols scroll pad' },
    h('div', { class: 'stack' }, h('h3', {}, 'This season so far'), rows.length ? h('table', { class: 'ledger' }, h('tbody', {}, rows.map((k) => h('tr', {}, h('th', { scope: 'row' }, NAMES[k]), h('td', { class: 'barcell' }, h('i', { class: o.ledger[k] > 0 ? 'in' : 'outgo', style: { width: `${(Math.abs(o.ledger[k]) / big) * 100}%` } })), h('td', { class: 'n' }, `${o.ledger[k] > 0 ? '+' : '−'}${money(Math.abs(o.ledger[k]))}`))),
      h('tr', { class: 'sum' }, h('th', { scope: 'row' }, 'Total'), h('td', {}), h('td', { class: 'n' }, money(sum(rows.map((k) => o.ledger[k])))))))
      : h('p', { class: 'dim' }, 'The books are empty. They fill up after the first match.'),
      h('div', { class: 'stack tight' }, o.history.slice(-5).map((x) => kv(`End of season ${x.season}`, money(x.balance))))),
    h('div', { class: 'stack' }, h('h3', {}, 'A normal week'), kv('Sponsor', `${o.sponsor.name}, ${money(o.sponsor.weekly)}`), kv('Player wages', `${money(wageBill(s))}, limit ${money(o.wageCap)}`), kv('Coaches and buildings', money(staffBill(s) + upkeep(o.facilities))), kv('Tickets, on average', money(gate)),
      kv('Left over', money(week), week < 0 ? 'bad' : 'good'),
      choose('Ticket price', o.ticket, [{ v: 'low', name: `${TICKETS.low.name}, £${TICKETS.low.price}`, note: 'Fuller stands, and fans grow fonder each week.' }, { v: 'fair', name: `${TICKETS.fair.name}, £${TICKETS.fair.price}`, note: 'Nobody writes to the paper.' }, { v: 'high', name: `${TICKETS.high.name}, £${TICKETS.high.price}`, note: 'More money now. Support drops every week.' }], (x) => { o.ticket = x; a.commit(); }),
      kv('Expected crowd', `${crowd.toLocaleString('en')} of ${CAPACITY[o.facilities.stadium]!.toLocaleString('en')}`)));
}

function buildings(a: App): HTMLElement {
  const { s } = a;
  const o = s.office;
  return h('div', { class: 'scroll grow cards two' }, (Object.keys(FACILITIES) as FacilityId[]).map((id) => {
    const f = FACILITIES[id];
    const l = o.facilities[id];
    const cost = upgradeCost(id, l);
    const full = l >= MAX_LEVEL;
    return h('section', { class: 'card build' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, f.name), h('span', { class: 'pips', role: 'img', 'aria-label': `Level ${l} of ${MAX_LEVEL}` }, Array.from({ length: MAX_LEVEL }, (_, i) => h('i', { class: i < l ? 'on' : '' })))),
      h('p', {}, f.what), kv('Now', f.level(l)), full ? kv('Next', 'Nothing better exists') : kv('Next', f.level(l + 1)),
      button(full ? 'Complete' : `Build for ${money(cost)}`, { kind: !full && o.balance >= cost ? 'main' : 'plain', class: 'small', sound: 'coin', disabled: full, label: full ? `${f.name} is complete` : `Build the next level of the ${f.name.toLowerCase()} for ${money(cost)}`, onclick: () => {
        if (o.balance < cost) return a.toast(`You need ${money(cost)}. The club has ${money(o.balance)}.`, true);
        a.confirm(`Improve the ${f.name.toLowerCase()}?`, `It costs ${money(cost)} and leaves ${money(o.balance - cost)}. Upkeep rises a little.`, 'Build it', () => a.attempt(upgrade(s, id), 'The builders have finished already.'), false);
      } }));
  }));
}

function staff(a: App): HTMLElement {
  const { s } = a;
  const o = s.office;
  const kit = s.clubs[s.mine]!.kit;
  return h('div', { class: 'scroll grow stack' }, (Object.keys(STAFF) as StaffRole[]).map((r) => {
    const c = o.staff[r];
    const n = o.candidates.find((x) => x.role === r);
    const say = (l: number): string => STAFF[r].what(l);
    return h('section', { class: 'card coach' }, h('h3', {}, STAFF[r].name),
      h('div', { class: 'cols' },
        c ? h('div', { class: 'row' }, face(c.look, kit, 45), h('div', { class: 'grow' }, h('b', {}, `${c.name}, level ${c.level}`), h('span', {}, `${say(c.level)}. ${money(c.wage)} a week.`)), button('Let go', { class: 'small', label: `Let ${c.name} go`, onclick: () => a.confirm(`Let ${c.name} go?`, `You pay four weeks of wages: ${money(c.wage * 4)}.`, 'Let go', () => { release(s, r); a.commit(); }) }))
          : h('div', { class: 'row dim' }, 'Nobody in this job.'),
        n ? h('div', { class: 'row' }, face(n.look, kit, 45), h('div', { class: 'grow' }, h('b', {}, `${n.name}, level ${n.level}`), h('span', {}, `${say(n.level)}. ${money(n.wage)} a week.`)), button('Hire', { kind: n.level > (c?.level ?? 0) ? 'main' : 'plain', class: 'small', label: `Hire ${n.name}`, onclick: () => {
          if (!c) return void a.attempt(hire(s, n), `${n.name} starts today.`);
          a.confirm(`Replace ${c.name}?`, `${c.name} is owed four weeks of wages: ${money(c.wage * 4)}. ${n.name} costs ${money(n.wage)} a week.`, 'Hire', () => a.attempt(hire(s, n), `${n.name} starts today.`), false);
        } })) : h('div', { class: 'row dim' }, 'No candidate at the moment. New names arrive every four weeks.')));
  }));
}
