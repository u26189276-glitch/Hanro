import { Rng } from '../../core/rng';
import { money, wageBill } from '../../career/economy';
import { acceptChance, bid, canAfford, canLeave, chanceWord, completeSigning, demand, negotiate, releasePlayer, scout, sell, severance, type Terms } from '../../career/market';
import { fixLineup } from '../../career/lineup';
import { ATTRS, avgRating, fullName, ovr, valueOf } from '../../career/players';
import type { AttrId, GameState, Listing, Player } from '../../career/types';
import { letGo, promote } from '../../career/week';
import { button, h } from '../dom';
import type { App } from './app';
import { attrGrid, bar, choose, face, formLong, kv, moraleWord, pos, potText, ratingText, starMark, traitList } from './widgets';

/** Uses the career's own dice, so reloading a save gives the same answer. */
export function dice<T>(s: GameState, f: (r: Rng) => T): T {
  const r = new Rng(s.rng);
  const x = f(r);
  s.rng = Math.floor(r.next() * 4294967296);
  return x;
}

const head = (a: App, p: Player, where: string): HTMLElement => {
  const club = a.s.clubs.find((c) => c.squad.includes(p.id)) ?? a.s.clubs[a.s.mine]!;
  return h('div', { class: 'phead' }, face(p.look, club.kit, p.age, 2), h('div', { class: 'grow' }, h('h2', {}, starMark(p), fullName(p)), h('p', {}, pos(p), ` ${p.age} years old. ${where}`)),
    h('div', { class: 'big' }, h('b', {}, ratingText(p)), h('span', {}, 'rating')), h('div', { class: 'big' }, h('b', {}, potText(p)), h('span', {}, 'ceiling')));
};

/** One of our own players: numbers, mood, contract and what to do about them. */
export function playerDialog(a: App, id: number): void {
  const { s } = a;
  a.dialog('Player', (d) => {
    const p = s.players[id];
    if (!p || !s.clubs[s.mine]!.squad.includes(id)) {
      queueMicrotask(d.close);
      return h('div');
    }
    const stat = (l: Player['season'], name: string): HTMLElement => h('tr', {}, h('th', { scope: 'row' }, name), [l.apps, l.goals, l.assists, l.apps ? avgRating(l).toFixed(1) : '–', l.cards].map((x) => h('td', {}, String(x))));
    const ending = p.years <= 1;
    return h('div', { class: 'stack player' }, head(a, p, p.years <= 1 ? 'Contract ends this summer.' : `Contract: ${p.years} seasons.`),
      h('div', { class: 'cols scroll' },
        h('div', { class: 'stack' }, attrGrid(p), traitList(p)),
        h('div', { class: 'stack' },
          h('div', { class: 'meter' }, h('span', {}, 'Energy'), bar(p.energy, 100, { low: 55 }), h('b', {}, p.injury ? `Hurt, ${p.injury} weeks` : p.ban ? `Banned, ${p.ban}` : `${Math.round(p.energy)}`)),
          h('div', { class: 'meter' }, h('span', {}, 'Morale'), bar(p.morale, 100, { low: 30 }), h('b', {}, moraleWord(p.morale))),
          kv('Form', formLong(p.form)), kv('Wage', `${money(p.wage)} a week`), kv('Value', money(valueOf(p))),
          h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, [['', ''], ['Pld', 'Matches played'], ['Gls', 'Goals'], ['Ast', 'Assists'], ['Rtg', 'Average rating'], ['Crd', 'Cards']].map(([x, full]) => h('th', { scope: 'col', title: full, 'aria-label': full }, x)))), h('tbody', {}, stat(p.season, 'Season'), stat(p.club, 'Here'))),
          choose<AttrId | 'none'>('Own training', p.focus ?? 'none', [{ v: 'none', name: 'Team', note: 'Trains with everyone else.' }, ...ATTRS.filter((x) => (p.pos === 'GK' ? ['gk', 'pac', 'pas', 'sta'].includes(x.id) : x.id !== 'gk')).map((x) => ({ v: x.id as AttrId | 'none', name: x.name, note: x.what }))], (v) => { p.focus = v === 'none' ? null : v; a.commit(); }))),
      h('div', { class: 'actions' },
        button('Release', { kind: 'warn', class: 'small', onclick: () => {
          const no = canLeave(s);
          if (no) return a.toast(no, true);
          a.confirm(`Release ${fullName(p)}?`, `Paying up the contract costs ${money(severance(p))}. This cannot be undone.`, 'Release', () => { releasePlayer(s, p); a.commit(); });
        } }),
        s.phase === 'week' ? button(p.listed ? 'Take off the list' : 'List for transfer', { class: 'small', onclick: () => { p.listed = !p.listed; if (p.listed) p.morale = Math.max(0, p.morale - 4); a.commit(); a.toast(p.listed ? 'Offers should follow in the next few weeks.' : 'No longer for sale.'); } }) : null,
        button(ending ? 'Renew contract' : 'New contract', { kind: ending ? 'main' : 'plain', class: 'small', onclick: () => contractDialog(a, p, true, 0, () => a.commit()) }),
        button('Close', { class: 'small', sound: 'back', onclick: d.close })));
  }, { cls: 'wide' });
}

/** Wage, length and a promise. The odds are shown in words before anything is signed. */
export function contractDialog(a: App, p: Player, renewing: boolean, fee: number, signed: () => void): void {
  const { s } = a;
  const want = demand(s, p, renewing);
  const t: Terms = { wage: want, years: p.age >= 32 ? 1 : 2, promise: p.promise && renewing };
  let reply = '';
  let tries = 3;
  a.dialog('Contract', (d) => {
    const step = Math.max(10, Math.round((want * 0.05) / 10) * 10);
    const c = acceptChance(s, p, t, renewing);
    const block = canAfford(s, p, t.wage, fee, renewing);
    const bill = wageBill(s) - (renewing ? p.wage : 0) + t.wage;
    return h('div', { class: 'stack' }, h('h2', {}, renewing ? 'New contract' : 'Personal terms'), h('p', {}, `${fullName(p)} is looking for about ${money(want)} a week.${renewing ? ` Now on ${money(p.wage)}.` : ''}`),
      h('div', { class: 'field' }, h('span', {}, 'Wage'), h('div', { class: 'cycle' }, button('−', { class: 'small', label: 'Lower the wage', onclick: () => { t.wage = Math.max(50, t.wage - step); d.redraw(); } }), h('b', {}, `${money(t.wage)} a week`), button('+', { class: 'small', label: 'Raise the wage', onclick: () => { t.wage += step; d.redraw(); } }))),
      choose('Length', String(t.years), ['1', '2', '3', '4'].map((v) => ({ v, name: v, note: `${renewing ? `${v} more season${v === '1' ? '' : 's'} after this one` : `Until the end of season ${s.season + Number(v) - 1}`}. ${p.age <= 23 && p.star ? 'Young stars prefer it short.' : p.age >= 31 ? 'Older players like security.' : ''}` })), (v) => { t.years = Number(v); d.redraw(); }),
      choose('Promise', t.promise ? 'yes' : 'no', [{ v: 'no', name: 'None', note: 'No promises.' }, { v: 'yes', name: 'A regular place', note: 'Helps now. Morale drops fast if they sit out.' }], (v) => { t.promise = v === 'yes'; d.redraw(); }),
      kv('Wage bill', `${money(bill)} of ${money(s.office.wageCap)}`, bill > s.office.wageCap ? 'bad' : ''), kv('Their mood', chanceWord(c)),
      reply ? h('p', { class: 'quote', role: 'status' }, `“${reply}”`) : null, block ? h('p', { class: 'bad' }, block) : null,
      h('div', { class: 'actions' }, button('Walk away', { sound: 'back', onclick: d.close }), button(tries > 0 ? `Offer (${tries} left)` : 'Talks are over', { kind: 'main', disabled: !!block || tries <= 0, onclick: () => {
        const r = dice(s, (x) => negotiate(s, p, t, renewing, x));
        tries--;
        if (r.ok) {
          d.close();
          signed();
          a.toast(`${fullName(p)} signs. “${r.reply}”`);
        } else {
          reply = tries ? r.reply : `${r.reply} We are done here.`;
          a.save();
          d.redraw();
        }
      } })));
  });
}

/** A player at another club or without one. */
export function targetDialog(a: App, l: Listing): void {
  const { s } = a;
  let share = 1;
  let agreed = l.from === null;
  let note = '';
  a.dialog('Transfer target', (d) => {
    const p = s.players[l.player];
    if (!p || !s.market.includes(l)) {
      queueMicrotask(d.close);
      return h('div');
    }
    const fee = Math.round((l.fee * share) / 500) * 500;
    const seller = l.from === null ? null : s.clubs[l.from]!;
    const sharp = p.known >= 0.97 && p.knownPot >= 0.8;
    return h('div', { class: 'stack player' }, head(a, p, seller ? `At ${seller.name}.` : 'Free agent.'),
      h('div', { class: 'cols scroll' }, h('div', { class: 'stack' }, attrGrid(p, p.known >= 0.97), p.known >= 0.55 ? traitList(p) : h('p', { class: 'dim' }, 'Scout this player to learn their traits.')),
        h('div', { class: 'stack' }, kv('Wants', `${money(demand(s, p, false))} a week`), seller ? kv('Asking price', money(l.fee)) : kv('Fee', 'None'), kv('In the bank', money(s.office.balance)), kv('Leaves the list in', `${l.weeks} week${l.weeks > 1 ? 's' : ''}`),
          button(sharp ? 'Nothing more to learn' : `Send a scout (${s.office.scoutsLeft} left this week)`, { class: 'small', disabled: sharp || s.office.scoutsLeft <= 0, onclick: () => { scout(s, p); a.commit(); } }),
          seller && !agreed ? h('div', { class: 'field' }, h('span', {}, 'Your bid'), h('div', { class: 'cycle' }, button('−', { class: 'small', label: 'Lower the bid', disabled: share <= 0.75, onclick: () => { share = Math.round((share - 0.05) * 100) / 100; d.redraw(); } }), h('b', {}, money(fee)), button('+', { class: 'small', label: 'Raise the bid', disabled: share >= 1, onclick: () => { share = Math.round((share + 0.05) * 100) / 100; d.redraw(); } }))) : null,
          seller && !agreed ? h('p', { class: 'dim' }, share >= 1 ? 'The full price is always accepted.' : share >= 0.9 ? 'A little low. They may take it.' : 'A cheeky bid. If they refuse, talks end for this week.') : null,
          note ? h('p', { class: 'quote', role: 'status' }, note) : null)),
      h('div', { class: 'actions' }, button('Close', { sound: 'back', onclick: d.close }),
        l.cold ? button('No more talks this week', { disabled: true, onclick: () => undefined })
          : !agreed ? button(`Bid ${money(fee)}`, { kind: 'main', onclick: () => {
            const no = canAfford(s, p, 0, fee, false);
            if (no) return a.toast(no, true);
            if (dice(s, (r) => bid(l, share, r))) {
              agreed = true;
              note = `${seller!.name} accept. Now agree terms.`;
            } else note = `${seller!.name} refuse, and hang up.`;
            a.save();
            d.redraw();
          } })
            : button('Discuss terms', { kind: 'main', onclick: () => {
              const no = canAfford(s, p, 0, fee, false);
              if (no) return a.toast(no, true);
              contractDialog(a, p, false, fee, () => {
                completeSigning(s, l, seller ? fee : 0);
                d.close();
                a.commit();
              });
            } })));
  }, { cls: 'wide' });
}

export function prospectDialog(a: App, id: number): void {
  const { s } = a;
  a.dialog('Prospect', (d) => {
    const p = s.players[id];
    if (!p || !s.office.academy.includes(id)) {
      queueMicrotask(d.close);
      return h('div');
    }
    return h('div', { class: 'stack player' }, head(a, p, p.age >= 20 ? 'Must step up this season or leave.' : `Can stay in the academy until 20.`),
      h('div', { class: 'cols scroll' }, h('div', { class: 'stack' }, attrGrid(p), traitList(p)),
        h('div', { class: 'stack' }, h('p', {}, 'Prospects train every week. In the first team they also learn from playing, but they need a squad place and a wage.'),
          choose<AttrId | 'none'>('Own training', p.focus ?? 'none', [{ v: 'none', name: 'Team', note: 'Trains with everyone else.' }, ...ATTRS.filter((x) => (p.pos === 'GK' ? ['gk', 'pac', 'pas', 'sta'].includes(x.id) : x.id !== 'gk')).map((x) => ({ v: x.id as AttrId | 'none', name: x.name, note: x.what }))], (v) => { p.focus = v === 'none' ? null : v; a.commit(); }),
          button(p.knownPot >= 0.8 ? 'Nothing more to learn' : `Watch closely (${s.office.scoutsLeft} reports left)`, { class: 'small', disabled: p.knownPot >= 0.8 || s.office.scoutsLeft <= 0, onclick: () => { scout(s, p); a.commit(); } }))),
      h('div', { class: 'actions' }, button('Let go', { kind: 'warn', class: 'small', onclick: () => a.confirm(`Let ${fullName(p)} go?`, 'They will not come back.', 'Let go', () => { letGo(s, p); a.commit(); }) }),
        button('Close', { class: 'small', sound: 'back', onclick: d.close }), button('Move to first team', { kind: 'main', class: 'small', onclick: () => a.attempt(promote(s, p), `${fullName(p)} joins the first team.`) })));
  }, { cls: 'wide' });
}

export function acceptOffer(a: App, playerId: number, from: number, fee: number): void {
  const { s } = a;
  const p = s.players[playerId]!;
  const no = canLeave(s);
  if (no) return a.toast(no, true);
  a.confirm(`Sell ${fullName(p)}?`, `${s.clubs[from]!.name} will pay ${money(fee)}. Rating ${ovr(p)}, ${p.age} years old.`, `Sell for ${money(fee)}`, () => {
    sell(s, playerId, from, fee);
    fixLineup(s);
    a.commit();
  });
}
