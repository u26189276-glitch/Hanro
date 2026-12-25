import { Rng } from '../core/rng';
import type { Club, CupRound, Fixture, GameState, Row, Slot } from './types';

/** Everyone meets everyone twice; the second half mirrors the first. */
export function doubleRoundRobin(ids: number[], r: Rng): Fixture[][] {
  const t = r.shuffle([...ids]);
  const n = t.length;
  if (n % 2) throw new Error('needs an even number of clubs');
  const half: Fixture[][] = [];
  for (let round = 0; round < n - 1; round++) {
    const games: Fixture[] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = t[i]!;
      const b = t[n - 1 - i]!;
      // Alternate the first pairing so that nobody is at home for weeks on end.
      const flip = i === 0 ? round % 2 === 1 : i % 2 === 1;
      games.push(flip ? { home: b, away: a } : { home: a, away: b });
    }
    half.push(games);
    t.splice(1, 0, t.pop()!);
  }
  return [...half, ...half.map((g) => g.map((f) => ({ home: f.away, away: f.home })))];
}

/** Fourteen league rounds with a cup round after some of them. The final ends the season. */
export const CALENDAR: Slot[] = (() => {
  const cupAfter = [2, 5, 8, 11, 14];
  const out: Slot[] = [];
  for (let i = 1; i <= 14; i++) {
    out.push({ type: 'league', round: i - 1 });
    const c = cupAfter.indexOf(i);
    if (c >= 0) out.push({ type: 'cup', round: c });
  }
  return out;
})();
export const CUP_ROUNDS = ['First round', 'Second round', 'Quarter-final', 'Semi-final', 'Final'];

export function table(clubs: number[], rounds: Fixture[][]): Row[] {
  const rows = new Map<number, Row>(clubs.map((c) => [c, { club: c, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
  for (const f of rounds.flat()) {
    if (f.hs === undefined || f.as === undefined) continue;
    const h = rows.get(f.home);
    const a = rows.get(f.away);
    if (!h || !a) continue;
    h.p++;
    a.p++;
    h.gf += f.hs;
    h.ga += f.as;
    a.gf += f.as;
    a.ga += f.hs;
    if (f.hs > f.as) {
      h.w++;
      a.l++;
      h.pts += 3;
    } else if (f.hs < f.as) {
      a.w++;
      h.l++;
      a.pts += 3;
    } else {
      h.d++;
      a.d++;
      h.pts++;
      a.pts++;
    }
  }
  return [...rows.values()].sort((x, y) => y.pts - x.pts || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf || y.w - x.w || x.club - y.club);
}
export const divClubs = (s: GameState, div: number): Club[] => s.clubs.filter((c) => c.div === div);
export const divTable = (s: GameState, div: number): Row[] => table(divClubs(s, div).map((c) => c.id), s.league[div - 1] ?? []);
export const rankOf = (s: GameState, club: number): number => divTable(s, s.clubs[club]!.div).findIndex((r) => r.club === club) + 1;

/** Sixteen clubs from the lower divisions start; the top division joins in round two. */
export function drawCup(s: GameState, round: number, alive: number[], r: Rng): CupRound {
  let playing = alive;
  let byes: number[] = [];
  if (round === 0) {
    byes = alive.filter((id) => s.clubs[id]!.div === 1);
    playing = alive.filter((id) => s.clubs[id]!.div !== 1);
  }
  const pot = r.shuffle([...playing]);
  const ties: Fixture[] = [];
  for (let i = 0; i + 1 < pot.length; i += 2) ties.push({ home: pot[i]!, away: pot[i + 1]! });
  return { name: CUP_ROUNDS[round]!, ties, byes };
}
export function tieWinner(f: Fixture): number {
  if (f.hs === undefined || f.as === undefined) throw new Error('tie not played');
  if (f.hs !== f.as) return f.hs > f.as ? f.home : f.away;
  if (f.so === undefined) throw new Error('drawn tie without a shootout');
  return f.so;
}
