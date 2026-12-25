import { P, shade } from '../render/palette';
import { Pix } from '../render/pix';

export interface Badge {
  shape: number;
  icon: number;
  main: string;
  accent: string;
}
export const SHAPES = ['Shield', 'Round', 'Pennant', 'Diamond', 'Square', 'Crest'];
/** Little emblems, nine by nine. */
export const ICONS: { name: string; art: string[] }[] = [
  { name: 'Sticks', art: ['#.......#', '##.....##', '.##...##.', '..##.##..', '...###...', '..##.##..', '.##...##.', '##.....##', '#.......#'] },
  { name: 'Heron', art: ['..###....', '.##.####.', '..##.....', '...##....', '..#####..', '.######..', '..####...', '...#.#...', '..##.##..'] },
  { name: 'Anchor', art: ['...###...', '...#.#...', '...###...', '.#######.', '....#....', '#...#...#', '##..#..##', '.#######.', '...###...'] },
  { name: 'Crown', art: ['.........', '#...#...#', '#..###..#', '##.###.##', '#########', '#########', '.........', '#########', '.........'] },
  { name: 'Bolt', art: ['....###..', '...###...', '..###....', '.######..', '...###...', '..###....', '.###.....', '.##......', '.#.......'] },
  { name: 'Leaf', art: ['......##.', '...#####.', '..###.##.', '.###.###.', '.##.####.', '.#.####..', '..####...', '.#.......', '#........'] },
  { name: 'Star', art: ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.###.###.', '.#.....#.'] },
  { name: 'Wave', art: ['.........', '.##...##.', '####.####', '#..###..#', '.........', '.##...##.', '####.####', '#..###..#', '.........'] },
  { name: 'Tower', art: ['#.#.#.#.#', '#########', '.#######.', '..#####..', '..##.##..', '..#####..', '..#####..', '..##.##..', '.###.###.'] },
  { name: 'Fox', art: ['#.......#', '##.....##', '###...###', '#########', '##.###.##', '#########', '.#######.', '..##.##..', '....#....'] },
  { name: 'Gear', art: ['...###...', '.#.###.#.', '..#####..', '####.####', '###...###', '####.####', '..#####..', '.#.###.#.', '...###...'] },
  { name: 'Moon', art: ['...####..', '..###....', '.###.....', '.###.....', '.###.....', '.###.....', '.####..#.', '..######.', '...####..'] },
];

const inside = (s: number, x: number, y: number): boolean => {
  const cx = Math.abs(x - 7.5);
  switch (s) {
    case 0: return y < 9 ? cx <= 6.6 : cx <= 6.6 - (y - 8) * 0.95;
    case 1: return Math.hypot(x - 7.5, y - 7.5) <= 7.3;
    case 2: return cx <= 6.6 - Math.max(0, y - 1) * 0.42;
    case 3: return cx + Math.abs(y - 7.5) <= 8;
    case 4: return cx <= 6.6 && y >= 1 && y <= 14;
    default: return (y > 2 || (cx > 1.6 && cx < 6.4) || y > 1) && (y < 10 ? cx <= 6.6 : cx <= 6.6 - (y - 9) * 1.1);
  }
};

export function badgePix(b: Badge): Pix {
  const p = new Pix(18, 18);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (inside(b.shape, x, y)) p.set(x + 1, y + 1, x > 7 ? shade(b.main, 0.12) : b.main);
  const art = ICONS[b.icon % ICONS.length]!.art;
  const oy = b.shape === 2 ? 2 : b.shape === 0 || b.shape === 5 ? 3 : 4;
  p.art(4, oy + 1, art, { '#': b.accent });
  p.outline(P.ink);
  return p;
}
const cache = new Map<string, string>();
/** Badge as an element, drawn at a whole number of art pixels per dot. */
export function badge(b: Badge, size = 1, label = ''): HTMLElement {
  const key = `${b.shape}|${b.icon}|${b.main}|${b.accent}`;
  let url = cache.get(key);
  if (!url) cache.set(key, (url = badgePix(b).toCanvas().toDataURL()));
  const el = document.createElement('img');
  el.src = url;
  el.alt = label;
  el.className = 'badge px';
  el.style.setProperty('--s', String(size));
  el.draggable = false;
  return el;
}
