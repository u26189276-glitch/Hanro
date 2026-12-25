import { settings, type Action } from './settings';

export type Device = 'touch' | 'mouse' | 'keys';
export interface PointerInfo {
  /** Art pixels. */
  x: number;
  y: number;
  touch: boolean;
}
export interface Handler {
  down?(p: PointerInfo): void;
  move?(p: PointerInfo, pressed: boolean): void;
  up?(p: PointerInfo): void;
  cancel?(): void;
  alt?(): void;
  key?(a: Action, down: boolean): void;
}

/** Turns pointer and key events into game actions, and remembers what the player last used. */
export class Input {
  device: Device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
  handler: Handler | null = null;
  readonly held = new Set<Action>();
  private active: number | null = null;
  onDevice: (() => void) | null = null;

  constructor(layer: HTMLElement, private unit: () => number) {
    const info = (e: PointerEvent): PointerInfo => ({ x: e.clientX / this.unit(), y: e.clientY / this.unit(), touch: e.pointerType !== 'mouse' });
    layer.addEventListener('pointerdown', (e) => {
      // Buttons and panels look after themselves.
      if (!(e.target as HTMLElement).classList.contains('touch')) return;
      this.use(e.pointerType === 'mouse' ? 'mouse' : 'touch');
      e.preventDefault();
      if (e.button === 2) {
        this.handler?.alt?.();
        return;
      }
      // A second finger lifts the ball while the first one aims.
      if (this.active !== null) {
        if (e.pointerId !== this.active) this.handler?.alt?.();
        return;
      }
      this.active = e.pointerId;
      try {
        layer.setPointerCapture(e.pointerId);
      } catch {
        // The pointer may already be gone.
      }
      this.handler?.down?.(info(e));
    });
    const end = (e: PointerEvent, ok: boolean): void => {
      if (e.pointerId !== this.active) return;
      this.active = null;
      if (ok) this.handler?.up?.(info(e));
      else this.handler?.cancel?.();
    };
    layer.addEventListener('pointermove', (e) => {
      if (this.active !== null && e.pointerId !== this.active) return;
      // While one mouse button is down, the browser reports the others as moves.
      if (this.active !== null && e.pointerType === 'mouse') {
        if (e.button === 2 && e.buttons & 2) this.handler?.alt?.();
        else if (!(e.buttons & 1)) return end(e, true);
      }
      this.handler?.move?.(info(e), this.active !== null);
    });
    layer.addEventListener('pointerup', (e) => end(e, true));
    layer.addEventListener('pointercancel', (e) => end(e, false));
    layer.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => {
      for (const a of [...this.held]) {
        this.held.delete(a);
        this.handler?.key?.(a, false);
      }
      if (this.active !== null) {
        this.active = null;
        this.handler?.cancel?.();
      }
    });
  }

  private use(d: Device): void {
    if (this.device === d) return;
    this.device = d;
    this.onDevice?.();
  }

  private key(e: KeyboardEvent, down: boolean): void {
    const action = (Object.keys(settings.keys) as Action[]).find((a) => settings.keys[a].includes(e.code));
    if (!action) return;
    // A key that comes up always counts, wherever the focus is by then. Otherwise it would stay held.
    if (!down) {
      if (this.held.delete(action)) this.handler?.key?.(action, false);
      return;
    }
    if (!this.handler) return;
    // Buttons and fields keep their normal keyboard behaviour.
    const t = e.target as HTMLElement | null;
    if (t && t !== document.body && action !== 'pause' && t.closest('button, input, select, textarea, [role=dialog]')) return;
    e.preventDefault();
    if (e.repeat) return;
    this.use('keys');
    this.held.add(action);
    this.handler.key?.(action, true);
  }
}
