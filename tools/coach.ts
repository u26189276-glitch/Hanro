/** A simple computer coach that makes the same kind of choices a player would. Used by the season simulator and the tests. */
import { Rng } from '../src/core/rng';
import { bid, canAfford, completeSigning, demand, hire, negotiate, sell } from '../src/career/market';
import { answerEvent, eventOf } from '../src/career/events';
import { upgrade, upgradeCost, wageBill } from '../src/career/economy';
import { fairWage, ovr, playersOf, seenOvr } from '../src/career/players';
import { nextSeason } from '../src/career/review';
import { advance, promote, simulateMine } from '../src/career/week';
import { myFixture } from '../src/career/matchday';
import type { FacilityId, GameState } from '../src/career/types';
import type { MatchResult } from '../src/match/director';

export type Style = 'steady' | 'spender' | 'youth' | 'idle';

export function manageWeek(s: GameState, r: Rng, style: Style): void {
  const o = s.office;
  const x = eventOf(s);
  if (x) answerEvent(s, r.int(0, x.e.choices.length - 1), r);
  if (style === 'idle') return;
  const squad = playersOf(s, s.mine);
  const avgEnergy = squad.reduce((t, p) => t + p.energy, 0) / squad.length;
  o.training = avgEnergy < 68 ? 'rest' : r.pick(['attack', 'defence', 'fitness', 'setpiece']);
  for (const p of squad) if (p.years <= 1 && p.age < 33 && s.week > 6 && r.chance(0.5)) {
    const wage = Math.round(demand(s, p, true) * 1.02);
    if (!canAfford(s, p, wage, 0, true)) negotiate(s, p, { wage, years: 2, promise: false }, true, r);
  }
  for (const f of [...s.offers]) {
    const p = s.players[f.player]!;
    if (squad.length > 15 && (p.age > 28 || f.fee > fairWage(p) * 60) && r.chance(0.5)) sell(s, p.id, f.from, f.fee);
  }
  const reserve = style === 'spender' ? 2000 : 15000;
  for (const l of [...s.market]) {
    const p = s.players[l.player]!;
    const same = playersOf(s, s.mine).filter((q) => q.pos === p.pos).map(ovr).sort((a, b) => a - b);
    const seen = seenOvr(p);
    const better = (seen.lo + seen.hi) / 2 - (same[0] ?? 0);
    if (better < 4 || o.balance - l.fee < reserve) continue;
    const wage = demand(s, p, false);
    if (canAfford(s, p, wage, l.fee, false) || wageBill(s) + wage > o.wageCap) continue;
    if (l.from !== null && !bid(l, 1, r)) continue;
    if (negotiate(s, p, { wage, years: 3, promise: false }, false, r).ok) completeSigning(s, l, l.fee);
  }
  for (const id of [...o.academy]) if (ovr(s.players[id]!) > Math.min(...playersOf(s, s.mine).map(ovr)) - (style === 'youth' ? 6 : 0)) promote(s, s.players[id]!);
  const want: FacilityId[] = style === 'youth' ? ['academy', 'training', 'stadium', 'medical'] : ['training', 'stadium', 'medical', 'academy'];
  for (const id of want) if (o.facilities[id] < 5 && o.balance > upgradeCost(id, o.facilities[id]) + reserve * 1.5) {
    upgrade(s, id);
    break;
  }
  for (const c of [...o.candidates]) if (c.level > (o.staff[c.role]?.level ?? 0) && o.balance > c.wage * 40) hire(s, c);
}

export function playSeason(s: GameState, r: Rng, style: Style, play: (s: GameState) => MatchResult = simulateMine): void {
  while (s.phase === 'week') {
    manageWeek(s, r, style);
    advance(s, myFixture(s) ? play(s) : null, r.pick(['rest', 'train', 'friendly']));
  }
}
export function moveOn(s: GameState, r: Rng): void {
  const rv = s.review!;
  const take = rv.sacked || (rv.offers.length && r.chance(0.3)) ? r.pick(rv.offers).club : null;
  nextSeason(s, take);
}
