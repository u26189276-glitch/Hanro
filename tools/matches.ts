/** Plays bot matches at every difficulty and prints score, length and set piece rates. */
import { playMatch } from '../src/match/botmatch';
import { DIFFICULTIES } from '../src/match/tuning';
import { sheet } from '../tests/helpers';

const N = Number(process.argv[2] ?? 60);
for (const d of DIFFICULTIES.filter((x) => !process.argv[3] || x.id === process.argv[3])) {
  for (const skill of [0.3, 0.9]) {
    let f = 0, a = 0, w = 0, dr = 0, real = 0, c = 0, cg = 0, drives = 0, oc = 0, sv = 0, cards = 0, os = 0, st = 0, sg = 0;
    for (let i = 0; i < N; i++) {
      const { result: r, director, realTime } = playMatch({
        us: sheet('Us', 60, i + 1), them: sheet('Them', 60, i + 900), home: i % 2 === 0, knockout: false, level: d.level,
        seed: i * 7 + 3, pace: 1, moments: 'normal', autoSubs: true, title: '',
      }, skill);
      f += r.us; a += r.them; if (r.us > r.them) w++; else if (r.us === r.them) dr++;
      real += realTime; c += r.stats[0].corners; cg += r.stats[0].cornerGoals; oc += r.stats[1].corners; os += r.stats[1].shots;
      drives += director.drives; sv += r.saves; cards += r.cards.length; sg += r.goals.filter((g) => g.type === 'stroke').length; st += r.stats[0].shots;
    }
    const n = (v: number) => (v / N).toFixed(1);
    console.log(`${d.id.padEnd(7)} bot ${skill}  ${n(f)}-${n(a)}  W${Math.round((w / N) * 100)}% D${Math.round((dr / N) * 100)}%  ${n(real / 60)}min  drives ${n(drives)}  shots ${n(st)}-${n(os)} corners ${n(c)} (${c ? Math.round((cg / c) * 100) : 0}%) v ${n(oc)}  saves ${n(sv)} cards ${n(cards)} strokes ${n(sg)}`);
  }
}
