/** Plays many seasons without a screen and reports what happened. `npm run sim -- 10 20` is ten careers of twenty seasons. */
import { Rng } from '../src/core/rng';
import { avg } from '../src/core/math';
import { newGame } from '../src/career/world';
import { ovr, playersOf } from '../src/career/players';
import { wageBill } from '../src/career/economy';
import { checkState } from './check';
import { moveOn, playSeason, type Style } from './coach';

const careers = Number(process.argv[2] ?? 10);
const seasons = Number(process.argv[3] ?? 12);
const styles: Style[] = ['steady', 'spender', 'youth', 'idle'];
const t0 = Date.now();
let played = 0;
const goals: number[] = [];
const byStyle: Record<string, { rank: number[]; div: number[]; bal: number[]; sacked: number; n: number }> = {};
const levels: Record<number, number[]> = {};
let maxOvr = 0;
for (let c = 0; c < careers; c++) {
  const style = styles[c % styles.length]!;
  const s = newGame({ manager: 'Sim', look: 1, club: 16 + (c % 8), seed: 1000 + c });
  const r = new Rng(50 + c);
  const b = (byStyle[style] ??= { rank: [], div: [], bal: [], sacked: 0, n: 0 });
  const trail: string[] = [];
  for (let y = 0; y < seasons; y++) {
    playSeason(s, r, style);
    played++;
    checkState(s);
    const rv = s.review!;
    b.n++;
    b.rank.push(rv.rank);
    b.div.push(rv.div);
    b.bal.push(s.office.balance);
    if (rv.sacked) b.sacked++;
    for (const d of s.league) for (const g of d.flat()) goals.push(g.hs! + g.as!);
    for (const cl of s.clubs) (levels[cl.div * 100 + Math.min(y, 19)] ??= []).push(avg(playersOf(s, cl.id).map(ovr).sort((p, q) => q - p).slice(0, 11)));
    maxOvr = Math.max(maxOvr, ...Object.values(s.players).map(ovr));
    trail.push(`${rv.div}/${rv.rank}${rv.sacked ? 'X' : ''}${rv.cup === 'Winners' ? 'C' : ''} ${Math.round(s.office.balance / 1000)}k ${Math.round(wageBill(s) / 100) / 10}/${s.office.wageCap / 1000} c${Math.round(s.office.confidence)} f${Math.round(s.office.fans)} sq${s.clubs[s.mine]!.squad.length} o${Math.round(avg(playersOf(s, s.mine).map(ovr).sort((p, q) => q - p).slice(0, 11)))}`);
    moveOn(s, r);
    checkState(s);
  }
  if (c < 4) console.log(`${style}\n  ${trail.join('\n  ')}`);
  if (c === 0) console.log(`save size ${(JSON.stringify(s).length / 1024).toFixed(0)} kB`);
}
console.log(`\n${played} seasons in ${((Date.now() - t0) / 1000).toFixed(1)} s, no errors`);
console.log(`goals per match ${avg(goals).toFixed(2)}, most ${Math.max(...goals)}, best player ${maxOvr}`);
for (const [k, v] of Object.entries(byStyle)) console.log(`${k.padEnd(8)} division ${avg(v.div).toFixed(2)} rank ${avg(v.rank).toFixed(2)} balance ${Math.round(avg(v.bal) / 1000)}k sacked ${v.sacked}/${v.n}`);
for (const d of [1, 2, 3]) console.log(`division ${d} level by season: ${[0, 4, 9, 14, 19].filter((y) => levels[d * 100 + y]).map((y) => avg(levels[d * 100 + y]!).toFixed(1)).join(' ')}`);
