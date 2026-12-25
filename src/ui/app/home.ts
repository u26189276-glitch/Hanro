import { avg } from '../../core/math';
import { currentSlot, isFinal, myFixture, nth, opponentOf, position, slotName, venueFor } from '../../career/matchday';
import { ovr, playersOf, shortName } from '../../career/players';
import { DIV_NAMES } from '../../career/names';
import { divTable, rankOf } from '../../career/season';
import type { GameState } from '../../career/types';
import { FREE_WEEKS, type FreeWeek } from '../../career/week';
import { DIFFICULTIES } from '../../match/tuning';
import { button, h } from '../dom';
import { settings } from '../settings';
import type { App } from './app';
import { bar, clubName, crest, face, formLong, signed, starMark } from './widgets';

const level = (s: GameState, id: number): number => Math.round(avg(playersOf(s, id).filter((p) => p.injury === 0).map(ovr).sort((a, b) => b - a).slice(0, 11)));

/** The last five league results, newest last. */
export function lastFive(s: GameState, id: number): ('W' | 'D' | 'L')[] {
  const d = s.league[s.clubs[id]!.div - 1]!;
  return d.flatMap((r) => r.filter((f) => f.hs !== undefined && (f.home === id || f.away === id)).map((f): 'W' | 'D' | 'L' => {
    const g = f.home === id ? f.hs! - f.as! : f.as! - f.hs!;
    return g > 0 ? 'W' : g < 0 ? 'L' : 'D';
  })).slice(-5);
}
export const formDots = (list: ('W' | 'D' | 'L')[]): HTMLElement => h('span', { class: 'form', 'aria-label': `Recent results: ${list.join(' ') || 'none'}` }, list.length ? list.map((x) => h('i', { class: x }, x)) : h('span', { class: 'dim' }, 'No games yet'));

/** Our place in the table with the clubs just above and below. */
function near(s: GameState): [ReturnType<typeof divTable>[number], number][] {
  const t = divTable(s, s.clubs[s.mine]!.div).map((r, i) => [r, i] as [typeof r, number]);
  const at = Math.min(Math.max(0, t.findIndex(([r]) => r.club === s.mine) - 1), t.length - 4);
  return t.slice(at, at + 4);
}

export function homeScreen(a: App): HTMLElement {
  const { s } = a;
  const o = s.office;
  const slot = currentSlot(s)!;
  const f = myFixture(s);
  const conf = o.confidence >= 75 ? 'Delighted' : o.confidence >= 50 ? 'Content' : o.confidence >= 30 ? 'Uneasy' : o.confidence >= 20 ? 'Worried' : 'Ready to act';
  const d = DIFFICULTIES.find((x) => x.id === settings.difficulty);
  let card: HTMLElement;
  if (f) {
    const opp = s.clubs[opponentOf(s, f)]!;
    const v = venueFor(s, f);
    const side = (id: number): HTMLElement => {
      const c = s.clubs[id]!;
      return h('div', { class: 'team' }, crest(c, 3), h('b', {}, c.name), h('span', {}, c.div !== s.clubs[s.mine]!.div ? DIV_NAMES[c.div - 1]! : lastFive(s, id).length ? `${nth(rankOf(s, id))} in the league` : 'New season'), h('span', {}, `Strength ${level(s, id)}`), formDots(lastFive(s, id)));
    };
    const hurt = o.lineup.xi.map((id) => s.players[id]!).filter((p) => p.energy < 55).length;
    // One name to look out for on each side.
    const watch = (id: number): HTMLElement => {
      const p = playersOf(s, id).filter((q) => q.injury === 0 && q.ban === 0 && q.pos !== 'GK').sort((x, y) => ovr(y) + y.form - ovr(x) - x.form)[0]!;
      return h('div', { class: 'watch' }, face(p.look, s.clubs[id]!.kit, p.age), h('div', {}, h('b', {}, starMark(p), shortName(p)), h('span', {}, `${p.season.goals} goal${p.season.goals === 1 ? '' : 's'}, ${formLong(p.form).toLowerCase()}`)));
    };
    card = h('section', { class: `card fixture ${slot.type}` },
      h('div', { class: 'strip' }, h('b', {}, slotName(s, slot)), h('span', {}, isFinal(slot) ? 'Neutral turf' : f.home === s.mine ? 'At home' : 'Away')),
      h('div', { class: 'versus' }, side(f.home), h('b', { class: 'v' }, 'v'), side(f.away)), h('div', { class: 'watchrow' }, watch(f.home), h('span', { class: 'dim' }, 'Ones to watch'), watch(f.away)),
      h('p', { class: 'dim' }, `${v.name}, ${v.time === 'day' ? 'afternoon' : v.time === 'dusk' ? 'early evening' : 'under lights'}. ${v.people.toLocaleString('en')} expected.${hurt ? ` ${hurt} of your side ${hurt > 1 ? 'are' : 'is'} tired.` : ''}`),
      h('div', { class: 'go' }, button('Play match', { kind: 'main', class: 'huge', onclick: () => void a.play() }),
        h('div', { class: 'stack tight' }, button('Skip match', { class: 'small', onclick: () => a.confirm('Skip this match?', `Your assistant takes charge against ${opp.name}. The result comes from the strength of both sides, not your touch.`, 'Skip it', () => a.skip(), false) }), button(d ? d.name : 'Adaptive', { class: 'small', label: `Difficulty: ${d ? d.name : 'Adaptive'}. Open settings`, onclick: () => a.settings() }))));
  } else {
    card = h('section', { class: 'card fixture free' }, h('div', { class: 'strip' }, h('b', {}, 'A week without a match'), h('span', {}, slotName(s, slot))),
      h('p', {}, slot.round === 0 && s.cup.rounds[0]!.byes.includes(s.mine) ? 'Top clubs enter the cup in the second round. How will you use the week?' : 'You are out of the cup, so the week is yours.'),
      h('div', { class: 'stack' }, (Object.keys(FREE_WEEKS) as FreeWeek[]).map((k) => button([h('b', {}, FREE_WEEKS[k].name), h('span', {}, FREE_WEEKS[k].what)], { class: 'option', onclick: () => a.free(k) }))));
  }
  const wants = s.week > 3 ? (rankOf(s, s.mine) <= o.objective.rank ? 'On course' : `${position(s)} is not enough`) : 'Early days';
  return h('div', { class: 'home' }, card,
    h('div', { class: 'side' },
      h('section', { class: 'card' }, h('h3', {}, 'The board'), h('p', {}, `Wants: ${o.objective.text.toLowerCase()}. ${wants}.`),
        h('div', { class: 'meter' }, h('span', {}, 'Confidence'), bar(o.confidence, 100, { low: 25, label: `Board confidence ${Math.round(o.confidence)} of 100` }), h('b', {}, conf)),
        h('div', { class: 'meter' }, h('span', {}, 'Fans'), bar(o.fans, 100, { low: 25, label: `Fan support ${Math.round(o.fans)} of 100` }), h('b', {}, o.fans >= 75 ? 'Singing' : o.fans >= 50 ? 'Behind you' : o.fans >= 28 ? 'Patient' : 'Drifting off')),
        o.effects.map((e) => h('p', { class: 'effect' }, `${e.note}: ${e.weeks} week${e.weeks > 1 ? 's' : ''} left`))),
      s.week > 0 ? h('section', { class: 'card' }, h('h3', {}, 'Around you'), h('table', { class: 'near' }, h('tbody', {}, near(s).map(([r, i]) => h('tr', { class: r.club === s.mine ? 'mine' : '' }, h('td', { class: 'n' }, String(i + 1)), h('td', {}, clubName(s, r.club)), h('td', { class: 'n' }, signed(r.gf - r.ga)), h('td', { class: 'n' }, h('b', {}, String(r.pts)))))))) : null,
      h('section', { class: 'card news' }, h('h3', {}, 'News'), h('ul', { class: 'scroll', tabindex: '0', 'aria-label': 'News' }, s.news.slice(0, 14).map((n) => h('li', { class: n.tone }, h('i', {}, n.season === s.season ? `W${n.week + 1}` : `S${n.season}`), h('span', {}, n.text)))),
        s.offers.length ? button(`${s.offers.length} offer${s.offers.length > 1 ? 's' : ''} for your players`, { class: 'small', onclick: () => { a.view.market = 'offers'; a.go('market'); } }) : null)));
}
