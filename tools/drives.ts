import { LiveSim } from '../src/match/live';
import { Bot, playDrive } from '../src/match/bot';
import { sheet } from '../tests/helpers';
import { DIFFICULTIES } from '../src/match/tuning';

const N = Number(process.argv[2] ?? 600);
for (const d of DIFFICULTIES) {
  for (const skill of [0.3, 0.9]) {
    const tally: Record<string, number> = {};
    let time = 0, passes = 0, done = 0, shots = 0;
    for (let i = 0; i < N; i++) {
      const sim = new LiveSim({
        attack: sheet('A', 60, i + 1), defence: sheet('B', 60, i + 5000), startX: 20 + (i % 6) * 9, restart: 'open',
        level: d.level, seed: i, clock: 900, clockRate: 16,
      });
      playDrive(sim, new Bot(skill, i));
      const k = sim.result!.kind === 'lost' ? sim.result!.why : sim.result!.kind;
      tally[k] = (tally[k] ?? 0) + 1;
      time += sim.time; passes += sim.stats.passes; done += sim.stats.completed; shots += sim.stats.shots;
    }
    const pct = Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((v / N) * 100).toFixed(0)}`).join('  ');
    console.log(`${d.id.padEnd(7)} bot ${skill}: ${(time / N).toFixed(1)}s pass ${(passes / N).toFixed(1)} (${((done / passes) * 100).toFixed(0)}%) shots ${(shots / N).toFixed(2)} | ${pct}`);
  }
}
