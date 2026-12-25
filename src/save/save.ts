import type { GameState } from '../career/types';
import { SAVE_VERSION } from '../career/world';

export const SLOTS = 3;
const KEY = 'short-corner:save:';
const LAST = 'short-corner:last';

export interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}
export interface SlotInfo {
  slot: number;
  club: string;
  manager: string;
  season: number;
  week: number;
  div: number;
  savedAt: number;
  broken: boolean;
}

/** Each step turns a save of that version into the next. Never edit an old step. */
const MIGRATIONS: Record<number, (s: Record<string, unknown>) => void> = {
  1: (s) => {
    // Version 1 was the development format. It had no running totals.
    s.tally ??= { corners: 0, cornerGoals: 0, saves: 0 };
    s.flags ??= [];
  },
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Finds the first problem in a parsed save, or null. Imported files are not to be trusted. */
export function problemWith(s: unknown): string | null {
  if (!isObj(s)) return 'This is not a saved career.';
  if (typeof s.v !== 'number') return 'This file has no version number.';
  if (s.v > SAVE_VERSION) return 'This save comes from a newer version of the game.';
  const g = s as unknown as GameState;
  if (!Array.isArray(g.clubs) || g.clubs.length !== 24 || !isObj(g.players) || !isObj(g.office) || !isObj(g.manager) || !isObj(g.cup) || !isObj(g.records)) return 'Parts of this save are missing.';
  if (!Array.isArray(g.league) || g.league.length !== 3 || !Array.isArray(g.calendar) || !Array.isArray(g.market) || !Array.isArray(g.news) || !Array.isArray(g.honours) || !Array.isArray(g.legends)) return 'Parts of this save are missing.';
  for (const k of ['rng', 'mine', 'nextId', 'season', 'week', 'adaptive', 'streak'] as const) if (!Number.isFinite(g[k])) return `The value for "${k}" is damaged.`;
  if (!g.clubs[g.mine] || (g.phase !== 'week' && g.phase !== 'review') || (g.phase === 'review' && !isObj(g.review))) return 'This save is damaged.';
  if (g.phase === 'week' && !g.calendar[g.week]) return 'This save is damaged.';
  for (const c of g.clubs) {
    if (!isObj(c) || typeof c.name !== 'string' || !isObj(c.kit) || !isObj(c.badge) || !Array.isArray(c.squad) || ![1, 2, 3].includes(c.div)) return 'A club in this save is damaged.';
    if (!Object.values(c.kit).every((x) => typeof x === 'string') || !/^#[0-9a-f]{6}$/i.test(c.kit.shirt) || !/^#[0-9a-f]{6}$/i.test(c.kit.trim) || !/^#[0-9a-f]{6}$/i.test(c.kit.shorts) || !/^#[0-9a-f]{6}$/i.test(c.kit.socks)) return 'A kit in this save is damaged.';
    for (const id of c.squad) if (!isObj(g.players[id])) return 'A squad in this save is damaged.';
  }
  for (const p of Object.values(g.players)) {
    if (!isObj(p) || typeof p.first !== 'string' || typeof p.last !== 'string' || !['GK', 'DF', 'MF', 'FW'].includes(p.pos) || !Array.isArray(p.traits) || !isObj(p.attrs)) return 'A player in this save is damaged.';
    if (!Object.values(p.attrs).every((v) => Number.isFinite(v)) || ![p.age, p.pot, p.energy, p.morale, p.form, p.wage, p.years].every((v) => Number.isFinite(v))) return 'A player in this save is damaged.';
  }
  const o = g.office;
  if (!Number.isFinite(o.balance) || !isObj(o.facilities) || !isObj(o.lineup) || !Array.isArray(o.lineup.xi) || !isObj(o.lineup.chosen ?? {}) || !isObj(o.staff) || !Array.isArray(o.academy) || !Array.isArray(o.effects) || !isObj(o.sponsor) || !isObj(o.ledger)) return 'The club office in this save is damaged.';
  return null;
}

/** Reads a save from text, bringing old versions up to date. Throws a message fit for the player. */
export function parseSave(text: string): GameState {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This file cannot be read. It may be cut short.');
  }
  if (isObj(raw) && raw.game === 'short-corner' && isObj(raw.save)) raw = raw.save;
  if (isObj(raw) && typeof raw.v === 'number') {
    while ((raw.v as number) < SAVE_VERSION) {
      const step = MIGRATIONS[raw.v as number];
      if (!step) throw new Error('This save is too old to open.');
      step(raw);
      raw.v = (raw.v as number) + 1;
    }
  }
  const bad = problemWith(raw);
  if (bad) throw new Error(bad);
  return raw as unknown as GameState;
}

export class Saves {
  constructor(private store: Store, private now: () => number = Date.now) {}

  /** Returns false when the browser refuses, for example because storage is full. */
  save(slot: number, s: GameState): boolean {
    s.savedAt = this.now();
    try {
      this.store.setItem(KEY + slot, JSON.stringify(s));
      this.store.setItem(LAST, String(slot));
      return true;
    } catch {
      return false;
    }
  }
  load(slot: number): GameState | null {
    const t = this.read(slot);
    return t ? parseSave(t) : null;
  }
  private read(slot: number): string | null {
    try {
      return this.store.getItem(KEY + slot);
    } catch {
      return null;
    }
  }
  info(slot: number): SlotInfo | null {
    const t = this.read(slot);
    if (!t) return null;
    try {
      const s = parseSave(t);
      const c = s.clubs[s.mine]!;
      return { slot, club: c.name, manager: s.manager.name, season: s.season, week: s.week, div: c.div, savedAt: s.savedAt, broken: false };
    } catch {
      return { slot, club: 'Damaged save', manager: '', season: 0, week: 0, div: 0, savedAt: 0, broken: true };
    }
  }
  list(): (SlotInfo | null)[] {
    return Array.from({ length: SLOTS }, (_, i) => this.info(i));
  }
  remove(slot: number): void {
    try {
      this.store.removeItem(KEY + slot);
    } catch {
      /* Nothing to remove if storage is closed to us. */
    }
  }
  last(): number | null {
    let t: string | null = null;
    try {
      t = this.store.getItem(LAST);
    } catch {
      return null;
    }
    const n = Number(t);
    const i = t === null || !Number.isInteger(n) ? null : this.info(n);
    return i && !i.broken ? n : null;
  }
}
export const exportText = (s: GameState): string => JSON.stringify({ game: 'short-corner', save: s });
