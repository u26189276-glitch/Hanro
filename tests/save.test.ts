import { describe, expect, it } from 'vitest';
import { playSeason, moveOn } from '../tools/coach';
import { Rng } from '../src/core/rng';
import { newGame, SAVE_VERSION } from '../src/career/world';
import { advance, simulateMine } from '../src/career/week';
import { exportText, parseSave, Saves, type Store } from '../src/save/save';

class Mem implements Store {
  m = new Map<string, string>();
  full = false;
  getItem(k: string): string | null { return this.m.get(k) ?? null; }
  setItem(k: string, v: string): void { if (this.full) throw new Error('quota'); this.m.set(k, v); }
  removeItem(k: string): void { this.m.delete(k); }
}
const game = () => newGame({ manager: 'Test', look: 1, club: 17, seed: 3 });

describe('saves', () => {
  it('come back exactly, and the future is the same too', () => {
    const st = new Saves(new Mem(), () => 5);
    const a = game();
    st.save(1, a);
    const b = st.load(1)!;
    expect(b).toEqual(a);
    a.event = b.event = null;
    advance(a, simulateMine(a));
    advance(b, simulateMine(b));
    expect(b).toEqual(a);
  });
  it('keep slots apart and remember the last one', () => {
    const st = new Saves(new Mem(), () => 5);
    const a = game();
    st.save(0, a);
    st.save(2, a);
    expect(st.list().map((i) => i?.slot)).toEqual([0, undefined, 2]);
    expect(st.last()).toBe(2);
    st.remove(2);
    expect(st.last()).toBeNull();
    expect(st.load(2)).toBeNull();
  });
  it('report a full disk instead of crashing', () => {
    const m = new Mem();
    m.full = true;
    expect(new Saves(m).save(0, game())).toBe(false);
  });
  it('stay valid through seasons and fit in browser storage', () => {
    const s = game();
    const r = new Rng(2);
    for (let i = 0; i < 6; i++) {
      playSeason(s, r, 'steady');
      expect(() => parseSave(exportText(s))).not.toThrow();
      moveOn(s, r);
      expect(() => parseSave(exportText(s))).not.toThrow();
    }
    expect(exportText(s).length * 3).toBeLessThan(4.5e6);
  });
  it('bring old versions up to date', () => {
    const s = JSON.parse(JSON.stringify(game()));
    s.v = 1;
    delete s.tally;
    delete s.flags;
    const up = parseSave(JSON.stringify(s));
    expect(up.v).toBe(SAVE_VERSION);
    expect(up.tally).toEqual({ corners: 0, cornerGoals: 0, saves: 0 });
  });
  it('refuse broken, foreign and future files with a plain message', () => {
    expect(() => parseSave('{"a":')).toThrow(/cannot be read/);
    expect(() => parseSave('[]')).toThrow(/not a saved career/);
    expect(() => parseSave('{"hello":1}')).toThrow();
    const edit = (f: (s: ReturnType<typeof game>) => void): string => { const s = game(); f(s); return JSON.stringify(s); };
    expect(() => parseSave(edit((s) => { s.v = 99; }))).toThrow(/newer/);
    expect(() => parseSave(edit((s) => { s.clubs[0]!.squad.push(999999); }))).toThrow(/squad/);
    expect(() => parseSave(edit((s) => { s.clubs[0]!.kit.shirt = 'red;background:url(x)'; }))).toThrow(/kit/);
    expect(() => parseSave(edit((s) => { (s.office as { balance: unknown }).balance = 'lots'; }))).toThrow(/office/);
    expect(() => parseSave(edit((s) => { s.week = 80; }))).toThrow(/damaged/);
  });
  it('show a damaged slot instead of hiding it', () => {
    const m = new Mem();
    const st = new Saves(m);
    m.setItem('short-corner:save:1', '{"v":2}');
    expect(st.info(1)?.broken).toBe(true);
    expect(st.info(0)).toBeNull();
  });
});
