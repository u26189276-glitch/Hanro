import { avg, clamp } from '../core/math';
import { Rng } from '../core/rng';
import type { MatchPlayer, TeamSheet } from './types';

export interface Strength {
  att: number;
  mid: number;
  def: number;
  gk: number;
  corner: number;
}

/** Stars count nearly double, so a couple of them can carry a modest side. */
const weight = (p: MatchPlayer): number => (p.star ? 1.8 : 1);
function line(list: MatchPlayer[], f: (p: MatchPlayer) => number): number {
  let t = 0;
  let w = 0;
  for (const p of list) {
    t += f(p) * (0.8 + 0.2 * p.energy) * weight(p);
    w += weight(p);
  }
  return w ? t / w : 30;
}

export function strengthOf(s: TeamSheet, players = s.players): Strength {
  const of = (pos: string) => players.filter((p) => p.pos === pos);
  const fw = of('FW');
  const mf = of('MF');
  const df = of('DF');
  const press = s.stance === 'press' ? 1.5 : s.stance === 'drop' ? -1.5 : 0;
  const fl = players.find((p) => p.id === s.flicker) ?? fw[0] ?? players[1]!;
  return {
    att: line([...fw, ...mf], (p) => p.sho * 0.4 + p.stk * 0.3 + p.pas * 0.15 + p.pac * 0.15) + (fw.length - 3) * 1.6 + press * 0.6,
    mid: line([...mf, ...df], (p) => p.pas * 0.4 + p.stk * 0.3 + p.sta * 0.15 + p.pac * 0.15) + (mf.length - 3) * 1.4,
    def: line([...df, ...mf.slice(0, 2)], (p) => p.tac * 0.65 + p.pac * 0.2 + p.pas * 0.15) + (df.length - 4) * 1.8 - press,
    gk: players[0]?.gk ?? 30,
    corner: fl.sho * 0.7 + fl.pas * 0.3 + s.cornerBonus * 40,
  };
}

export const overall = (s: Strength): number => avg([s.att, s.mid, s.def, s.gk]);

export interface QuickResult {
  a: number;
  b: number;
  /** Shootout score when a draw had to be settled. */
  so?: { a: number; b: number };
  scorers: { side: 0 | 1; id: number; assist: number | null; min: number; type: 'field' | 'corner' | 'stroke' }[];
}

export function expectedGoals(att: Strength, def: Strength, home: number): number {
  const edge = (att.att - def.def) * 0.5 + (att.mid - def.mid) * 0.25 + (att.corner - def.gk) * 0.12 + (att.att - def.gk) * 0.13;
  return clamp(2.05 * Math.exp(edge * 0.034) + home, 0.25, 7);
}

/** Full match by numbers alone, for clubs nobody is playing. */
export function quickMatch(a: TeamSheet, b: TeamSheet, seed: number, opt: { neutral?: boolean; knockout?: boolean } = {}): QuickResult {
  const rng = new Rng(seed);
  const sa = strengthOf(a);
  const sb = strengthOf(b);
  const home = opt.neutral ? 0 : 0.18;
  const ga = Math.min(9, rng.poisson(expectedGoals(sa, sb, home)));
  const gb = Math.min(9, rng.poisson(expectedGoals(sb, sa, -home * 0.5)));
  const scorers: QuickResult['scorers'] = [];
  const add = (side: 0 | 1, n: number, sheet: TeamSheet): void => {
    for (let i = 0; i < n; i++) {
      const g = pickScorer(sheet.players, sheet.flicker, rng);
      scorers.push({ side, min: rng.int(1, 60), ...g });
    }
  };
  add(0, ga, a);
  add(1, gb, b);
  scorers.sort((p, q) => p.min - q.min);
  const res: QuickResult = { a: ga, b: gb, scorers };
  if (opt.knockout && ga === gb) res.so = quickShootout(sa.gk - sb.gk, rng);
  return res;
}

export function pickScorer(players: MatchPlayer[], flicker: number, rng: Rng): { id: number; assist: number | null; type: 'field' | 'corner' | 'stroke' } {
  const r = rng.next();
  const type = r < 0.26 ? 'corner' : r < 0.31 ? 'stroke' : 'field';
  const field = players.filter((p) => p.pos !== 'GK');
  const fl = field.find((p) => p.id === flicker);
  const w = (p: MatchPlayer): number => (p.pos === 'FW' ? 5 : p.pos === 'MF' ? 2 : 0.5) * Math.pow(p.sho / 50, 2.2) * (p.star ? 1.5 : 1);
  const scorer = type !== 'field' && fl && rng.chance(0.75) ? fl : rng.weighted(field, w);
  const others = field.filter((p) => p !== scorer);
  const assist = type === 'field' && others.length && rng.chance(0.72) ? rng.weighted(others, (p) => p.pas * (p.pos === 'DF' ? 0.5 : 1)).id : null;
  return { id: scorer.id, assist, type };
}

export function quickShootout(keeperEdge: number, rng: Rng): { a: number; b: number } {
  const pa = clamp(0.55 + keeperEdge * 0.004, 0.35, 0.75);
  const pb = clamp(0.55 - keeperEdge * 0.004, 0.35, 0.75);
  let a = 0;
  let b = 0;
  for (let i = 0; i < 40; i++) {
    if (rng.chance(pa)) a++;
    if (!(i < 5 && a > b + (5 - i))) if (rng.chance(pb)) b++;
    const left = 4 - i;
    if (left > 0 && (a > b + left || b > a + left)) break;
    if (left <= 0 && a !== b) break;
  }
  if (a === b) a++;
  return { a, b };
}
