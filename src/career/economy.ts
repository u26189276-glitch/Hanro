import { clamp, sum } from '../core/math';
import { playersOf } from './players';
import type { FacilityId, GameState, Ledger, Office } from './types';

export const FACILITIES: Record<FacilityId, { name: string; what: string; level: (l: number) => string }> = {
  training: { name: 'Training turf', what: 'Players improve faster.', level: (l) => `+${l * 9}% growth` },
  medical: { name: 'Treatment room', what: 'Injuries heal sooner and tired legs recover.', level: (l) => `+${l * 3} energy a week` },
  academy: { name: 'Academy', what: 'More and better youngsters each year.', level: (l) => `${2 + Math.floor(l / 2)} a year, ${['raw', 'fair', 'good', 'strong', 'excellent', 'elite'][l]} talent` },
  stadium: { name: 'Stadium', what: 'Room for more fans on match day.', level: (l) => `${CAPACITY[l]!.toLocaleString('en')} seats` },
};
export const CAPACITY = [450, 1000, 2000, 3400, 5200, 7800];
export const MAX_LEVEL = 5;
export const upgradeCost = (id: FacilityId, level: number): number => {
  const base = { training: 24000, medical: 16000, academy: 20000, stadium: 30000 }[id];
  return Math.round((base * 2.05 ** level) / 1000) * 1000;
};
export const upkeep = (f: Office['facilities']): number => sum(Object.values(f).map((l) => Math.round(70 * l ** 1.55)));

export const TICKETS = { low: { price: 6, fill: 1.18, fans: 0.35, name: 'Cheap' }, fair: { price: 9, fill: 1, fans: 0, name: 'Fair' }, high: { price: 13, fill: 0.78, fans: -0.5, name: 'Dear' } };

export function attendance(s: GameState, opponentRep: number, cup: boolean): number {
  const o = s.office;
  const cap = CAPACITY[o.facilities.stadium]!;
  const draw = 0.3 + o.fans * 0.0072 + opponentRep * 0.0016 + (cup ? 0.06 : 0);
  return Math.round(cap * clamp(draw * TICKETS[o.ticket].fill, 0.12, 1));
}
export function gateIncome(s: GameState, crowd: number): number {
  const div = s.clubs[s.mine]!.div;
  const boost = o_effect(s.office, 'gate');
  return Math.round(crowd * TICKETS[s.office.ticket].price * (1 + (3 - div) * 0.22) * (1 + boost));
}
export const o_effect = (o: Office, kind: Office['effects'][number]['kind']): number => sum(o.effects.filter((e) => e.kind === kind).map((e) => e.amount));

export const wageBill = (s: GameState): number =>
  sum(playersOf(s, s.mine).map((p) => p.wage)) + sum(s.office.academy.map((id) => s.players[id]?.wage ?? 0));
export const staffBill = (s: GameState): number => sum(Object.values(s.office.staff).map((c) => c?.wage ?? 0));

/** What the board allows for player wages each week. */
export function wageCapFor(div: number, fans: number, rep: number): number {
  const base = [0, 21500, 11200, 5900][div]!;
  return Math.round((base * (0.85 + fans * 0.002 + rep * 0.0022)) / 100) * 100;
}
export const sponsorWeekly = (div: number, rep: number): number => Math.round(([0, 13000, 6600, 3300][div]! * (0.8 + rep * 0.006)) / 50) * 50;
export const leaguePrize = (div: number, rank: number): number => Math.round(([0, 150000, 74000, 38000][div]! * (1.12 - rank * 0.12)) / 500) * 500;
export const CUP_PRIZE = [0, 4000, 8000, 16000, 30000, 70000];

export const blankLedger = (): Ledger => ({ gate: 0, sponsor: 0, prize: 0, sales: 0, other: 0, wages: 0, staff: 0, upkeep: 0, transfers: 0, building: 0 });
/** Every change to the balance goes through here, so the books always add up. */
export function pay(s: GameState, kind: keyof Ledger, amount: number): void {
  const n = Math.round(amount);
  s.office.balance += n;
  s.office.ledger[kind] += n;
}
export const money = (n: number): string => {
  const a = Math.abs(n);
  const t = a >= 1e6 ? `${(a / 1e6).toFixed(2)}m` : a >= 10000 ? `${Math.round(a / 1000)}k` : a >= 1000 ? `${(a / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(Math.round(a));
  return `${n < 0 ? '-' : ''}£${t}`;
};

export function upgrade(s: GameState, id: FacilityId): string | null {
  const l = s.office.facilities[id];
  if (l >= MAX_LEVEL) return 'Already as good as it gets.';
  const c = upgradeCost(id, l);
  if (s.office.balance < c) return `You need ${money(c)}.`;
  pay(s, 'building', -c);
  s.office.facilities[id]++;
  return null;
}
