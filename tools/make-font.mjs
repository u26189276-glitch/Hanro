// Turns the bitmaps in font-glyphs.mjs into two TrueType files. Run with: npm run font
import { writeFileSync, mkdirSync } from 'node:fs';
import * as ot from 'opentype.js';
import { BOLD, GLYPHS } from './font-glyphs.mjs';
const { Font, Glyph, Path } = ot.default ?? ot;

const PX = 100; // one art pixel; ten of them make the em, so font-size 10px draws one CSS pixel per dot
const parse = (s) => {
  const rows = s.split('/');
  const w = Math.max(...rows.map((r) => r.length));
  return { w, h: rows.length, on: (x, y) => rows[y]?.[x] === '#' };
};
const embolden = (g) => ({ w: g.w + 1, h: g.h, on: (x, y) => g.on(x, y) || g.on(x - 1, y) });

/** Follow the edges between ink and paper so that each shape becomes one clean outline. */
function trace(g) {
  const next = new Map();
  const add = (a, b) => {
    const k = a.join();
    if (!next.has(k)) next.set(k, []);
    next.get(k).push(b);
  };
  for (let y = 0; y < g.h; y++)
    for (let x = 0; x < g.w; x++) {
      if (!g.on(x, y)) continue;
      if (!g.on(x, y - 1)) add([x, y], [x + 1, y]);
      if (!g.on(x + 1, y)) add([x + 1, y], [x + 1, y + 1]);
      if (!g.on(x, y + 1)) add([x + 1, y + 1], [x, y + 1]);
      if (!g.on(x - 1, y)) add([x, y + 1], [x, y]);
    }
  const loops = [];
  while (next.size) {
    const [k] = next.keys();
    const start = k.split(',').map(Number);
    const loop = [start];
    let cur = start;
    let dir = null;
    for (;;) {
      const key = cur.join();
      const outs = next.get(key);
      // At a corner where two shapes touch, turn right so they stay separate.
      let i = 0;
      if (outs.length > 1 && dir) {
        i = outs.findIndex((o) => dir[0] * (o[1] - cur[1]) - dir[1] * (o[0] - cur[0]) > 0);
        if (i < 0) i = 0;
      }
      const to = outs.splice(i, 1)[0];
      if (!outs.length) next.delete(key);
      dir = [to[0] - cur[0], to[1] - cur[1]];
      cur = to;
      if (cur[0] === start[0] && cur[1] === start[1]) break;
      loop.push(cur);
    }
    loops.push(loop);
  }
  return loops;
}

function build(family, transform, space, own = {}) {
  const glyphs = [new Glyph({ name: '.notdef', unicode: 0, advanceWidth: 500, path: new Path() })];
  glyphs.push(new Glyph({ name: 'space', unicode: 32, advanceWidth: space * PX, path: new Path() }));
  glyphs.push(new Glyph({ name: 'nbsp', unicode: 160, advanceWidth: space * PX, path: new Path() }));
  for (const [ch, src] of Object.entries({ ...GLYPHS, ...own })) {
    const g = transform(parse(src));
    const path = new Path();
    for (const loop of trace(g)) {
      loop.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo'](x * PX, (7 - y) * PX));
      path.close();
    }
    const cp = ch.codePointAt(0);
    glyphs.push(new Glyph({ name: 'u' + cp.toString(16), unicode: cp, advanceWidth: (g.w + 1) * PX, path }));
  }
  const font = new Font({ familyName: family, styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200, glyphs });
  mkdirSync('src/ui/fonts', { recursive: true });
  writeFileSync(`src/ui/fonts/${family.toLowerCase()}.ttf`, Buffer.from(font.toArrayBuffer()));
}
build('Pushpass', (g) => g, 3);
build('Backboard', embolden, 4, BOLD);
console.log('fonts written');
