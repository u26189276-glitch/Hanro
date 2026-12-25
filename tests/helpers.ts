import { Rng } from '../src/core/rng';
import type { MatchPlayer, Pos, TeamSheet } from '../src/match/types';

export function sheet(name: string, rating: number, seed = 1, formation = '4-3-3'): TeamSheet {
  const rng = new Rng(seed);
  const roles: Pos[] = ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'FW', 'FW', 'FW', 'GK', 'DF', 'MF', 'FW', 'FW'];
  const players = roles.map((pos, i): MatchPlayer => {
    const a = () => Math.max(20, Math.min(95, Math.round(rating + rng.normal(0, 5))));
    const low = () => Math.round(a() * 0.7);
    return {
      id: seed * 100 + i, name: `${name} ${i}`, short: `P${i}`, pos, num: i + 1,
      pac: a(), stk: a(), pas: a(), sho: pos === 'FW' ? a() : low(), tac: pos === 'DF' ? a() : low(),
      gk: pos === 'GK' ? a() : 10, sta: a(), ovr: rating, star: i === 8, traits: [], look: i, energy: 1,
    };
  });
  return {
    name, short: name.slice(0, 3).toUpperCase(),
    kit: { shirt: '#e8503a', trim: '#ffffff', shorts: '#222244', socks: '#e8503a', pattern: 'plain' },
    players: players.slice(0, 11), bench: players.slice(11), formation, stance: 'hold', tempo: 'balanced',
    injector: players[5]!.id, trapper: players[6]!.id, flicker: players[8]!.id, strokeTaker: players[8]!.id, cornerBonus: 0,
  };
}
