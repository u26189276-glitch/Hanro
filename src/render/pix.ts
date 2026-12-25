/** A small pixel buffer. It has no DOM in it, so the art can be generated and tested anywhere. */
export class Pix {
  readonly data: Uint8ClampedArray;
  constructor(readonly w: number, readonly h: number) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }
  set(x: number, y: number, hex: string | null, a = 255): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    if (hex === null) {
      this.data[i + 3] = 0;
      return;
    }
    const n = parseInt(hex.slice(1), 16);
    this.data[i] = (n >> 16) & 255;
    this.data[i + 1] = (n >> 8) & 255;
    this.data[i + 2] = n & 255;
    this.data[i + 3] = a;
  }
  alpha(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[(y * this.w + x) * 4 + 3]!;
  }
  rect(x: number, y: number, w: number, h: number, hex: string): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, hex);
  }
  line(x0: number, y0: number, x1: number, y1: number, hex: string, thick = 1): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 1.5));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const y = y0 + ((y1 - y0) * i) / n;
      if (thick === 1) this.set(x, y, hex);
      else {
        const r = thick / 2;
        for (let dy = 0; dy < thick; dy++) for (let dx = 0; dx < thick; dx++) this.set(Math.round(x - r + 0.5) + dx, Math.round(y - r + 0.5) + dy, hex);
      }
    }
  }
  disc(cx: number, cy: number, r: number, hex: string): void {
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 0.3) this.set(x, y, hex);
  }
  /** Rows of characters; each character is looked up in the key. "." and " " are left alone. */
  art(x: number, y: number, rows: string[], key: Record<string, string>): void {
    rows.forEach((r, j) => [...r].forEach((c, i) => key[c] && this.set(x + i, y + j, key[c]!)));
  }
  /** Draws a dark edge around everything already on the buffer, inside the given box. */
  outline(hex: string, x0 = 0, y0 = 0, w = this.w, h = this.h): void {
    const add: [number, number][] = [];
    const solid = (x: number, y: number): boolean => x >= x0 && y >= y0 && x < x0 + w && y < y0 + h && this.alpha(x, y) > 0;
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        if (this.alpha(x, y)) continue;
        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) add.push([x, y]);
      }
    for (const [x, y] of add) this.set(x, y, hex);
  }
  toCanvas(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = this.w;
    c.height = this.h;
    c.getContext('2d')!.putImageData(new ImageData(this.data as Uint8ClampedArray<ArrayBuffer>, this.w, this.h), 0, 0);
    return c;
  }
}
