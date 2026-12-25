import { clamp } from '../core/math';
import type { MatchPlayer, TeamSheet } from '../match/types';
import type { MatchSetup } from '../match/director';
import { Rng } from '../core/rng';
import { emergencyCover } from './cover';
import { attendance, CAPACITY, o_effect } from './economy';
import { fixLineup, pickLineup, slotsFor } from './lineup';
import { CUP_NAME, DIV_NAMES } from './names';
import { ovr, playersOf, shortName } from './players';
import { CUP_ROUNDS, rankOf } from './season';
import type { Fixture, GameState, Player, Slot } from './types';

export const currentSlot = (s: GameState): Slot | null => s.calendar[s.week] ?? null;

export function fixturesIn(s: GameState, slot: Slot): Fixture[] {
  return slot.type === 'league' ? s.league.flatMap((d) => d[slot.round] ?? []) : (s.cup.rounds[slot.round]?.ties ?? []);
}
export function fixtureOf(s: GameState, club: number, slot = currentSlot(s)): Fixture | null {
  return slot ? (fixturesIn(s, slot).find((f) => f.home === club || f.away === club) ?? null) : null;
}
export const myFixture = (s: GameState): Fixture | null => fixtureOf(s, s.mine);
export const opponentOf = (s: GameState, f: Fixture): number => (f.home === s.mine ? f.away : f.home);

export function slotName(s: GameState, slot: Slot): string {
  return slot.type === 'league' ? `${DIV_NAMES[s.clubs[s.mine]!.div - 1]}, round ${slot.round + 1}` : `${CUP_NAME}, ${CUP_ROUNDS[slot.round]!.toLowerCase()}`;
}
/** Finals are played on neutral turf. */
export const isFinal = (slot: Slot | null): boolean => slot?.type === 'cup' && slot.round === CUP_ROUNDS.length - 1;

/** Form and mood move every attribute a little: at most about five points. */
export const mood = (p: Player): number => clamp(p.form * 0.28 + (p.morale - 60) * 0.055, -5, 5);
export function toMatch(p: Player, energy?: number): MatchPlayer {
  const m = mood(p);
  const at = (v: number): number => clamp(Math.round(v + m), 3, 99);
  const a = p.attrs;
  return {
    id: p.id, name: `${p.first} ${p.last}`, short: shortName(p), pos: p.pos, num: p.num, pac: at(a.pac), stk: at(a.stk), pas: at(a.pas), sho: at(a.sho), tac: at(a.tac),
    gk: at(a.gk), sta: a.sta, ovr: ovr(p), star: p.star, traits: [...p.traits], look: p.look, energy: energy ?? clamp(p.energy / 100, 0.15, 1),
  };
}

/** A line-up slot may be filled by someone from another line. They play the slot, a little less well. */
function inSlots(s: GameState, ids: number[], formation: string, energy?: number): MatchPlayer[] {
  const slots = slotsFor(formation);
  return ids.map((id, i) => {
    const m = toMatch(s.players[id]!, energy);
    const want = slots[i] ?? m.pos;
    if (want === m.pos) return m;
    const k = want === 'GK' ? 0.7 : 0.93;
    return { ...m, pos: want, pac: m.pac * k, stk: m.stk * k, pas: m.pas * k, sho: m.sho * k, tac: m.tac * k };
  });
}

export function sheetFor(s: GameState, clubId: number): TeamSheet {
  const c = s.clubs[clubId]!;
  const mine = clubId === s.mine;
  if (mine) fixLineup(s);
  const l = mine ? s.office.lineup : pickLineup(playersOf(s, clubId), c.formation);
  const coach = mine ? (s.office.staff.setpiece?.level ?? 0) * 0.03 + (s.office.training === 'setpiece' ? 0.05 : 0) + o_effect(s.office, 'corner') : 0.03 * (3 - c.div);
  const players = inSlots(s, l.xi, c.formation, mine ? undefined : 0.95);
  const bench = l.bench.map((id) => toMatch(s.players[id]!, mine ? undefined : 0.95));
  // Two players with one surname get their initial back, or the scoreboard would not say who scored.
  const all = [...players, ...bench];
  const shared = new Set(all.filter((p, i) => all.findIndex((q) => q.short === p.short) !== i).map((p) => p.short));
  for (const p of all) if (shared.has(p.short)) p.short = `${p.name[0]} ${p.short}`;
  return {
    name: c.name, short: c.short, kit: c.kit, players, bench,
    formation: c.formation, stance: c.stance, tempo: c.tempo, injector: l.injector, trapper: l.trapper, flicker: l.flicker, strokeTaker: l.stroke, cornerBonus: clamp(coach, -0.1, 0.35),
  };
}

export function matchSetup(s: GameState, o: { level: number; pace: number; moments: MatchSetup['moments']; autoSubs: boolean; tutorial?: boolean }): MatchSetup {
  const f = myFixture(s);
  const slot = currentSlot(s);
  if (!f || !slot) throw new Error('no fixture this week');
  // A dilemma may have cost us players since the week began.
  emergencyCover(s, new Rng(s.rng), []);
  return {
    us: sheetFor(s, s.mine), them: sheetFor(s, opponentOf(s, f)), home: f.home === s.mine, knockout: slot.type === 'cup', level: o.level, pace: o.pace, moments: o.moments,
    autoSubs: o.autoSubs, tutorial: o.tutorial, seed: s.rng, title: slotName(s, slot),
  };
}

export interface MatchVenue { stand: number; time: 'day' | 'dusk' | 'night'; colours: [string, string]; crowd: number; seed: number; name: string; people: number }
export function venueFor(s: GameState, f: Fixture): MatchVenue {
  const slot = currentSlot(s);
  const host = s.clubs[f.home]!;
  const time = (['day', 'dusk', 'night'] as const)[slot?.type === 'cup' ? 2 : (slot?.round ?? 0) % 3]!;
  if (isFinal(slot)) return { stand: 5, time: 'night', colours: [s.clubs[f.home]!.kit.shirt, s.clubs[f.away]!.kit.shirt], crowd: 1, seed: 77, name: 'Lantern Park', people: CAPACITY[5]! };
  const mine = f.home === s.mine;
  const stand = mine ? s.office.facilities.stadium : clamp(3 - host.div + (host.rep > 60 ? 2 : host.rep > 30 ? 1 : 0), 0, 5);
  const cap = CAPACITY[stand]!;
  const people = mine ? attendance(s, s.clubs[f.away]!.rep, slot?.type === 'cup') : Math.round(cap * clamp(0.4 + host.rep * 0.005, 0.3, 0.98));
  return { stand, time, colours: [host.kit.shirt, host.kit.trim], crowd: people / cap, seed: host.id * 31 + 5, name: `${host.town} ${['Green', 'Turf', 'Ground', 'Park', 'Fields'][host.id % 5]}`, people };
}

export const nth = (n: number): string => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
export const position = (s: GameState): string => nth(rankOf(s, s.mine));
