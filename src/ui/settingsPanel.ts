import { audio } from '../audio/audio';
import { DIFFICULTIES } from '../match/tuning';
import { button, h } from './dom';
import { ACTIONS, DEFAULT_KEYS, keyName, saveSettings, settings, type Action, type Settings } from './settings';

/** Used from the main menu and from the pause menu. */
export function settingsPanel(back: () => void, inMatch = false): HTMLElement {
  const root = h('div', { class: 'settings' });
  let tab: 'sound' | 'play' | 'view' | 'keys' = 'play';
  const slider = (label: string, value: number, set: (v: number) => void, test?: () => void): HTMLElement => {
    const out = h('output', {}, String(Math.round(value * 10)));
    const inp = h('input', { type: 'range', min: 0, max: 10, step: 1, value: String(Math.round(value * 10)), 'aria-label': label });
    inp.addEventListener('input', () => {
      out.textContent = inp.value;
      set(Number(inp.value) / 10);
    });
    inp.addEventListener('change', () => test?.());
    return h('label', { class: 'line' }, h('span', {}, label), inp, out);
  };
  const seg = <T extends string | number | boolean>(label: string, now: T, opts: [T, string][], set: (v: T) => void, note = ''): HTMLElement =>
    h('div', { class: 'line' }, h('span', {}, label, note ? h('small', {}, note) : null),
      h('div', { class: 'seg', role: 'group', 'aria-label': label }, opts.map(([v, n]) => button(n, { class: 'small', pressed: v === now, onclick: () => {
        set(v);
        draw(label, n);
      } }))));
  const put = (c: Partial<Settings>): void => saveSettings(c);
  const vol = (k: keyof Settings['volumes'], v: number): void => {
    put({ volumes: { ...settings.volumes, [k]: v } });
    audio.setVolumes(settings.volumes);
  };

  const draw = (focusLabel = '', focusText = ''): void => {
    const s = settings;
    const tabs = h('div', { class: 'seg tabs', role: 'group', 'aria-label': 'Settings sections' },
      ([['play', 'Play'], ['view', 'Display'], ['sound', 'Sound'], ['keys', 'Keys']] as const).map(([id, n]) => button(n, { pressed: tab === id, class: 'small', onclick: () => {
        tab = id;
        draw('Settings sections', n);
      } })));
    const body = h('div', { class: 'lines scroll', tabindex: '-1' });
    if (tab === 'sound') {
      body.append(
        slider('Everything', s.volumes.master, (v) => vol('master', v), () => audio.ui('ok')), slider('Music', s.volumes.music, (v) => vol('music', v)),
        slider('Effects', s.volumes.sfx, (v) => vol('sfx', v), () => audio.ui('coin')), slider('Crowd', s.volumes.crowd, (v) => vol('crowd', v)));
    } else if (tab === 'play') {
      const d = DIFFICULTIES.find((x) => x.id === s.difficulty);
      body.append(
        seg('Difficulty', s.difficulty, [['adaptive', 'Adaptive'], ...DIFFICULTIES.map((x) => [x.id, x.name] as [typeof s.difficulty, string])], (v) => put({ difficulty: v }),
          (d ? d.note : 'Follows your results, a little at a time.') + (inMatch ? ' From the next match.' : '')),
        seg('Aim by', s.aimStyle, [['pull', 'Pulling back'], ['push', 'Pushing forward']], (v) => put({ aimStyle: v })),
        slider('Aim assist', s.aimAssist, (v) => put({ aimAssist: v })),
        seg('Match length', s.pace, [[1.35, 'Short'], [1, 'Normal'], [0.75, 'Long']], (v) => put({ pace: v }), inMatch ? 'From the next match.' : ''),
        seg('Defensive moments', s.moments, [['few', 'Few'], ['normal', 'Some'], ['many', 'Many']], (v) => put({ moments: v }), inMatch ? 'From the next match.' : ''),
        seg('Substitutions', s.autoSubs, [[true, 'Automatic'], [false, 'By hand']], (v) => put({ autoSubs: v })));
      if (!inMatch) body.append(h('div', { class: 'line' }, h('span', {}, 'First-time tips'), button('Show them again', { class: 'small', disabled: !s.tips.length, onclick: () => {
        put({ tips: [] });
        draw();
      } })));
    } else if (tab === 'view') {
      body.append(
        seg('Text size', s.textScale, [[1, 'Normal'], [1.25, 'Large'], [1.5, 'Largest']], (v) => put({ textScale: v })),
        seg('Motion', s.reducedMotion, [[false, 'Full'], [true, 'Reduced']], (v) => put({ reducedMotion: v }), 'Reduced turns off shake, confetti and replays.'),
        seg('Team markers', s.markers, [[true, 'On'], [false, 'Off']], (v) => put({ markers: v }), 'A white ring under your players, a dark cross under theirs.'),
        seg('Goal replays', s.replays, [[true, 'On'], [false, 'Off']], (v) => put({ replays: v })));
    } else {
      body.append(h('div', { class: 'keys' }, ACTIONS.map((a) => h('div', { class: 'line' }, h('span', {}, a.name), h('div', { class: 'seg' }, [0, 1].map((i) => keyButton(a.id, i as 0 | 1, draw)))))),
        button('Reset keys', { class: 'small', onclick: () => {
          put({ keys: structuredClone(DEFAULT_KEYS) });
          draw();
        } }));
    }
    root.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'Settings'), tabs), body, h('div', { class: 'actions' }, button('Done', { kind: 'main', sound: 'back', onclick: back })));
    if (focusLabel) {
      const g = root.querySelector(`[aria-label="${focusLabel}"]`);
      ([...(g?.querySelectorAll('button') ?? [])].find((b) => b.textContent === focusText) as HTMLElement | undefined)?.focus();
    }
  };
  draw();
  return root;
}

/** Stops listening for a new key, if a button is waiting for one. */
let stopWaiting: (() => void) | null = null;
function keyButton(action: Action, i: 0 | 1, redraw: () => void): HTMLElement {
  const b = button(keyName(settings.keys[action][i]), { class: 'small key', label: `${action} key ${i + 1}: ${keyName(settings.keys[action][i])}. Activate, then press a key`, onclick: () => {
    stopWaiting?.();
    b.textContent = 'press...';
    b.classList.add('wait');
    const stop = (): void => {
      window.removeEventListener('keydown', take, true);
      stopWaiting = null;
      b.textContent = keyName(settings.keys[action][i]);
      b.classList.remove('wait');
    };
    const take = (e: KeyboardEvent): void => {
      stop();
      // The panel was closed without a key. This one is meant for something else.
      if (!b.isConnected) return;
      e.preventDefault();
      e.stopPropagation();
      const keys = structuredClone(settings.keys);
      // A key does one job. Taking it from another action leaves that slot empty.
      for (const a of ACTIONS) for (const k of [0, 1] as const) if (keys[a.id][k] === e.code) keys[a.id][k] = '';
      keys[action][i] = e.code;
      // Never leave an action with no key at all.
      for (const a of ACTIONS) if (!keys[a.id][0] && !keys[a.id][1]) keys[a.id] = [...DEFAULT_KEYS[a.id]];
      saveSettings({ keys });
      redraw();
    };
    window.addEventListener('keydown', take, true);
    stopWaiting = stop;
  } });
  return b;
}
