import { SQUAD_MAX, SQUAD_MIN } from '../src/career/lineup';
import type { GameState } from '../src/career/types';

/** Throws if a career holds anything impossible. Runs after every simulated season and in the tests. */
export function checkState(s: GameState): void {
  const bad = (m: string): never => { throw new Error(`season ${s.season} week ${s.week}: ${m}`); };
  const walk = (v: unknown, path: string): void => {
    if (typeof v === 'number' && !Number.isFinite(v)) bad(`${path} is ${v}`);
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(s, 'state');
  const seen = new Set<number>();
  for (const c of s.clubs) {
    if (c.squad.length < SQUAD_MIN || c.squad.length > SQUAD_MAX + 11) bad(`${c.name} has ${c.squad.length} players`);
    for (const id of c.squad) {
      if (!s.players[id]) bad(`${c.name} lists missing player ${id}`);
      if (seen.has(id)) bad(`player ${id} is at two clubs`);
      seen.add(id);
    }
  }
  for (const d of [1, 2, 3]) if (s.clubs.filter((c) => c.div === d).length !== 8) bad(`division ${d} does not have eight clubs`);
  for (const l of s.market) {
    if (!s.players[l.player]) bad('the market lists a missing player');
    if (l.from === null ? seen.has(l.player) : !s.clubs[l.from]!.squad.includes(l.player)) bad('a listing points to the wrong club');
  }
  for (const p of Object.values(s.players)) {
    for (const [k, v] of Object.entries(p.attrs)) if (v < 1 || v > 99) bad(`${p.last} has ${k} ${v}`);
    if (p.energy < 0 || p.energy > 100 || p.morale < 0 || p.morale > 100 || p.wage < 0) bad(`${p.last} is out of range`);
  }
  const xi = s.office.lineup.xi;
  if (xi.length !== 11 || new Set(xi).size !== 11) bad(`line-up has ${xi.length} players`);
  if (!xi.every((id) => s.clubs[s.mine]!.squad.includes(id))) bad('line-up has someone else\'s player');
}
