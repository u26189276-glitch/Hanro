import type { Rng } from '../core/rng';
import { SQUAD_MIN } from './lineup';
import { joinUs, news } from './market';
import { makePlayer, playersOf } from './players';
import type { GameState, Player } from './types';

/** The club can always field a side: trialists fill any gap. */
export function emergencyCover(s: GameState, r: Rng, notes: { text: string; tone: 'good' | 'bad' | 'plain' }[]): void {
  const club = s.clubs[s.mine]!;
  const base = [0, 70, 58, 46][club.div]!;
  const fit = (gk: boolean): number => playersOf(s, s.mine).filter((p) => p.injury === 0 && p.ban === 0 && (p.pos === 'GK') === gk).length;
  let n = 0;
  const bring = (pos: Player['pos']): void => {
    const p = makePlayer(s, r, { pos, level: base - 9 + r.normal(0, 2), age: r.int(18, 32), star: false });
    p.years = 1;
    p.wage = Math.round((p.wage * 0.7) / 10) * 10;
    s.players[p.id] = p;
    joinUs(s, p);
    n++;
  };
  if (fit(true) < 1) bring('GK');
  while (fit(false) < 11 || club.squad.length < SQUAD_MIN) {
    const c = (pos: string): number => playersOf(s, s.mine).filter((p) => p.pos === pos && p.injury === 0).length;
    bring(c('DF') < 4 ? 'DF' : c('MF') < 4 ? 'MF' : c('FW') < 3 ? 'FW' : r.pick(['DF', 'MF', 'FW']));
  }
  if (n) {
    notes.push({ text: `${n === 1 ? 'A trialist joins' : `${n} trialists join`} on short contracts so you can field a side.`, tone: 'plain' });
    news(s, `${n} trialist${n > 1 ? 's' : ''} signed to fill the squad.`);
  }
}
