import type { Volumes } from '../audio/audio';
import type { DifficultyId } from '../match/tuning';

export type Action = 'up' | 'down' | 'left' | 'right' | 'aim' | 'lift' | 'pause';
export const ACTIONS: { id: Action; name: string }[] = [
  { id: 'up', name: 'Cut up' }, { id: 'down', name: 'Cut down' }, { id: 'left', name: 'Drag back' }, { id: 'right', name: 'Sprint' },
  { id: 'aim', name: 'Hold to aim, tap to deflect' }, { id: 'lift', name: 'Lift the ball' }, { id: 'pause', name: 'Pause' },
];
export interface Settings {
  v: 1;
  volumes: Volumes;
  textScale: number;
  reducedMotion: boolean;
  aimStyle: 'pull' | 'push';
  aimAssist: number;
  difficulty: DifficultyId;
  moments: 'few' | 'normal' | 'many';
  /** Match length: extra match seconds per second. */
  pace: number;
  markers: boolean;
  replays: boolean;
  autoSubs: boolean;
  keys: Record<Action, [string, string]>;
  tips: string[];
  lastSlot: number;
}
export const DEFAULT_KEYS: Settings['keys'] = {
  up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  aim: ['Space', 'KeyJ'], lift: ['ShiftLeft', 'KeyE'], pause: ['Escape', 'KeyP'],
};
const fresh = (): Settings => ({
  v: 1, volumes: { master: 0.8, music: 0.55, sfx: 0.9, crowd: 0.7 }, textScale: 1,
  reducedMotion: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  aimStyle: 'pull', aimAssist: 0.5, difficulty: 'adaptive', moments: 'normal', pace: 1, markers: true, replays: true, autoSubs: true,
  keys: structuredClone(DEFAULT_KEYS), tips: [], lastSlot: 0,
});

const KEY = 'short-corner:settings';
export let settings: Settings = fresh();
const subs = new Set<() => void>();

const isNum = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;

/** Reads stored settings, keeping only values that make sense. */
export function parseSettings(raw: unknown): Settings {
  const s = fresh();
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Partial<Settings>;
  for (const k of ['master', 'music', 'sfx', 'crowd'] as const) if (isNum(r.volumes?.[k], 0, 1)) s.volumes[k] = r.volumes![k];
  if (isNum(r.textScale, 1, 1.5)) s.textScale = r.textScale;
  for (const k of ['reducedMotion', 'markers', 'replays', 'autoSubs'] as const) if (typeof r[k] === 'boolean') s[k] = r[k];
  if (r.aimStyle === 'push') s.aimStyle = 'push';
  if (isNum(r.aimAssist, 0, 1)) s.aimAssist = r.aimAssist;
  if (['rookie', 'club', 'pro', 'elite', 'adaptive'].includes(r.difficulty as string)) s.difficulty = r.difficulty!;
  if (['few', 'normal', 'many'].includes(r.moments as string)) s.moments = r.moments!;
  if (isNum(r.pace, 0.5, 2)) s.pace = r.pace;
  if (isNum(r.lastSlot, 0, 2)) s.lastSlot = r.lastSlot;
  if (Array.isArray(r.tips)) s.tips = r.tips.filter((t) => typeof t === 'string').slice(0, 40);
  for (const a of ACTIONS) {
    const k = r.keys?.[a.id];
    if (Array.isArray(k) && k.length === 2 && k.every((c) => typeof c === 'string')) s.keys[a.id] = [k[0]!, k[1]!];
  }
  return s;
}
export function loadSettings(): void {
  try {
    settings = parseSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    settings = fresh();
  }
}
export function saveSettings(change: Partial<Settings> = {}): void {
  Object.assign(settings, change);
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage may be full or blocked. The game still works for this visit.
  }
  for (const f of subs) f();
}
export const onSettings = (f: () => void): void => {
  subs.add(f);
  f();
};
export const keyName = (code: string): string =>
  ({ ArrowUp: '▲', ArrowDown: '▼', ArrowLeft: '◀', ArrowRight: '▶', Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R Shift', Escape: 'Esc', '': '-' })[code] ??
  code.replace(/^Key|^Digit/, '').replace('Numpad', 'Num ').replace(/(Left|Right)$/, ' $1');
