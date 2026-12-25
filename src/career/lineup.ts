import { FORMATIONS, type Pos } from '../match/types';
import { ovr, playersOf } from './players';
import type { GameState, Lineup, Player } from './types';

export const SQUAD_MAX = 22;
export const SQUAD_MIN = 14;
export const STAR_MAX = 5;
export const BENCH = 5;

export const available = (p: Player): boolean => p.injury === 0 && p.ban === 0;
/** Match-day worth: rating, adjusted for legs, form and mood. */
export const worth = (p: Player): number => ovr(p) * (0.7 + 0.3 * (p.energy / 100)) + p.form * 0.35 + (p.morale - 60) * 0.04 + (p.star ? 3 : 0) + (p.promise ? 2 : 0);
const NEAR: Record<Pos, Pos[]> = { GK: [], DF: ['MF', 'FW'], MF: ['DF', 'FW'], FW: ['MF', 'DF'] };

export function slotsFor(formation: string): Pos[] {
  const f = FORMATIONS[formation] ?? FORMATIONS['4-3-3']!;
  return ['GK', ...Array<Pos>(f.df).fill('DF'), ...Array<Pos>(f.mf).fill('MF'), ...Array<Pos>(f.fw).fill('FW')];
}

/** Picks the best side for a formation, covering gaps with players from the nearest line. */
export function pickLineup(players: Player[], formation: string): Lineup {
  const free = players.filter(available).sort((a, b) => worth(b) - worth(a));
  const slots = slotsFor(formation);
  const xi: (Player | null)[] = slots.map(() => null);
  const take = (i: number, test: (p: Player) => boolean): void => {
    const k = free.findIndex(test);
    if (k >= 0) xi[i] = free.splice(k, 1)[0]!;
  };
  slots.forEach((pos, i) => take(i, (p) => p.pos === pos));
  slots.forEach((pos, i) => {
    if (xi[i]) return;
    for (const n of NEAR[pos]) if (!xi[i]) take(i, (p) => p.pos === n);
    if (!xi[i]) take(i, (p) => p.pos !== 'GK' || pos === 'GK');
    if (!xi[i]) take(i, () => true);
  });
  const got = xi.filter((p): p is Player => !!p);
  const bench: Player[] = [];
  for (const pos of ['DF', 'MF', 'FW'] as Pos[]) {
    const k = free.findIndex((p) => p.pos === pos);
    if (k >= 0) bench.push(free.splice(k, 1)[0]!);
  }
  while (bench.length < BENCH && free.some((p) => p.pos !== 'GK')) bench.push(free.splice(free.findIndex((p) => p.pos !== 'GK'), 1)[0]!);
  const field = got.filter((p) => p.pos !== 'GK');
  const best = (f: (p: Player) => number, skip: number[] = []): number =>
    [...field].filter((p) => !skip.includes(p.id)).sort((a, b) => f(b) - f(a))[0]?.id ?? got[0]?.id ?? 0;
  const flicker = best((p) => p.attrs.sho + (p.traits.includes('flicker') ? 14 : 0));
  const injector = best((p) => p.attrs.pas, [flicker]);
  return {
    xi: got.map((p) => p.id), bench: bench.map((p) => p.id), flicker, injector, trapper: best((p) => p.attrs.stk, [flicker, injector]),
    stroke: best((p) => p.attrs.sho + (p.traits.includes('ice') ? 14 : 0)),
  };
}

/** Repairs a saved line-up after injuries, bans, sales or a new formation. Returns who came in. */
export function fixLineup(s: GameState): void {
  const o = s.office;
  const club = s.clubs[s.mine]!;
  const squad = playersOf(s, s.mine);
  const auto = pickLineup(squad, club.formation);
  if (o.auto || !o.lineup.xi.length) {
    // Keep chosen specialists if they are playing.
    const keep = (id: number, alt: number): number => (auto.xi.includes(id) ? id : alt);
    o.lineup = { ...auto, injector: keep(o.lineup.injector, auto.injector), trapper: keep(o.lineup.trapper, auto.trapper), flicker: keep(o.lineup.flicker, auto.flicker), stroke: keep(o.lineup.stroke, auto.stroke) };
    return;
  }
  const ok = (id: number | undefined): id is number => id !== undefined && club.squad.includes(id) && !!s.players[id] && available(s.players[id]!);
  const slots = slotsFor(club.formation);
  const xi: number[] = [];
  const spare = [...squad].filter(available).sort((a, b) => worth(b) - worth(a));
  for (let i = 0; i < slots.length; i++) {
    const cur = o.lineup.xi[i];
    if (ok(cur) && !xi.includes(cur) && (s.players[cur]!.pos === 'GK') === (slots[i] === 'GK')) {
      xi.push(cur);
      continue;
    }
    const unused = spare.filter((p) => !xi.includes(p.id) && !o.lineup.xi.slice(i + 1).includes(p.id));
    const next = unused.find((p) => p.pos === slots[i]) ?? unused.find((p) => p.pos !== 'GK') ?? spare.find((p) => !xi.includes(p.id));
    if (next) xi.push(next.id);
  }
  const bench = o.lineup.bench.filter((id) => ok(id) && !xi.includes(id));
  for (const id of auto.bench.concat(spare.map((p) => p.id))) if (bench.length < BENCH && !xi.includes(id) && !bench.includes(id) && s.players[id]!.pos !== 'GK') bench.push(id);
  const keep = (id: number, alt: number): number => (xi.includes(id) ? id : xi.includes(alt) ? alt : xi[xi.length - 1]!);
  o.lineup = {
    xi, bench: bench.slice(0, BENCH), injector: keep(o.lineup.injector, auto.injector), trapper: keep(o.lineup.trapper, auto.trapper),
    flicker: keep(o.lineup.flicker, auto.flicker), stroke: keep(o.lineup.stroke, auto.stroke),
  };
}
