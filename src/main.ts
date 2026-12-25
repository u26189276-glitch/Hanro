import './ui/style.css';
import { loadSettings, onSettings, settings } from './ui/settings';
import { Stage } from './render/stage';
import { Input } from './ui/input';
import { audio } from './audio/audio';
import { MatchController } from './ui/match/controller';
import { sheet } from '../tests/helpers';

loadSettings();
const ui = document.getElementById('ui')!;
const stage = new Stage(document.getElementById('stage')!);
const input = new Input(ui, () => stage.view.u);
onSettings(() => {
  document.documentElement.style.setProperty('--ts', String(settings.textScale));
  audio.setVolumes(settings.volumes);
});
window.addEventListener('pointerdown', () => audio.unlock(), true);
window.addEventListener('keydown', () => audio.unlock(), true);

const q = new URLSearchParams(location.search);
const us = sheet('Marlow', 60, 3);
const them = sheet('Quill', 60, 9);
them.kit = { shirt: '#f7c331', trim: '#23232f', shorts: '#23232f', socks: '#f7c331', pattern: 'sash' };
const m = new MatchController(ui, stage, input, {
  us, them, home: true, knockout: q.has('so'), level: 0.36, seed: Number(q.get('seed') ?? 5), pace: Number(q.get('pace') ?? 1), moments: 'normal', autoSubs: false, title: 'Test',
  tutorial: q.has('tut'),
}, { venue: { stand: Number(q.get('stand') ?? 2), time: (q.get('time') as 'day') ?? 'dusk', colours: ['#ee5a4f', '#f6f6f0'], crowd: 0.8, seed: 3 }, badges: [{ shape: 0, icon: 1, main: '#ee5a4f', accent: '#f6f6f0' }, { shape: 1, icon: 9, main: '#f7c331', accent: '#23232f' }] });
(window as unknown as { m: unknown }).m = m;
void m.run();
