import './ui/style.css';
import './ui/app.css';
import { audio } from './audio/audio';
import { Stage } from './render/stage';
import { App } from './ui/app/app';
import { Input } from './ui/input';
import { loadSettings, onSettings, settings } from './ui/settings';

loadSettings();
const ui = document.getElementById('ui')!;
const stage = new Stage(document.getElementById('stage')!);
const input = new Input(ui, () => stage.view.u);
onSettings(() => {
  document.documentElement.style.setProperty('--ts', String(settings.textScale));
  document.documentElement.classList.toggle('calm', settings.reducedMotion);
  audio.setVolumes(settings.volumes);
});
window.addEventListener('pointerdown', () => audio.unlock(), true);
window.addEventListener('keydown', () => audio.unlock(), true);
const app = new App(ui, stage, input);
app.title();
// Lets the browser tests look inside while developing. Not part of the finished build.
if (import.meta.env.DEV) (window as unknown as { app: App }).app = app;
