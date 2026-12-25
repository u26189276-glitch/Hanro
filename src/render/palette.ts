/** The whole game is drawn from these 32 colours, plus club kit colours chosen from KIT_COLOURS. */
export const P = {
  ink: '#12142b', night: '#1d2347', dusk: '#2f3c73', slate: '#56639c', fog: '#97a3c9', cloud: '#d3daee',
  turfDeep: '#17568f', turf: '#1f6cb0', turfLight: '#2b7ec4', turfShine: '#5cabe2', water: '#c4ecf9',
  run: '#a83c5f', runDark: '#86304f', runLight: '#c4557a',
  paper: '#fbf3dc', paperMid: '#eadcb5', paperDark: '#c4ae80', board: '#7b6242',
  ball: '#f7e244', ballDark: '#d1a52a', coral: '#ee5a4f', coralDark: '#b93a3c', amber: '#f2a33c',
  green: '#3fae68', greenDark: '#27754a', violet: '#7a52b3', white: '#ffffff', black: '#0a0b18',
  skinA: '#f3cfa9', skinB: '#c98d5e', skinC: '#7d4b30', wood: '#b57b44', woodDark: '#7d4f2b',
} as const;

export const SKINS = ['#f6d7b6', '#eabf94', '#d39c6b', '#b07546', '#855132', '#5e3825'];
export const HAIRS = ['#1b1620', '#3b2419', '#6d4025', '#a8662d', '#dba94e', '#8f2f22', '#9aa0ad'];

export const KIT_COLOURS: { name: string; hex: string }[] = [
  { name: 'Coral', hex: '#ee5a4f' }, { name: 'Crimson', hex: '#b2243d' }, { name: 'Orange', hex: '#f28a2e' },
  { name: 'Amber', hex: '#f7c331' }, { name: 'Lime', hex: '#a4d13c' }, { name: 'Emerald', hex: '#23955a' },
  { name: 'Forest', hex: '#1d5b41' }, { name: 'Teal', hex: '#1fa7a0' }, { name: 'Sky', hex: '#86d3f0' },
  { name: 'Navy', hex: '#1f2a5e' }, { name: 'Violet', hex: '#7a48b8' }, { name: 'Plum', hex: '#5a2553' },
  { name: 'Pink', hex: '#f08cb4' }, { name: 'White', hex: '#f6f6f0' }, { name: 'Silver', hex: '#a9b0bf' },
  { name: 'Black', hex: '#23232f' }, { name: 'Brown', hex: '#7b4a2d' }, { name: 'Sand', hex: '#dcc48f' },
];

export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const num = (hex: string): number => parseInt(hex.slice(1), 16);
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, '0')).join('');
}
export const shade = (hex: string, t = 0.28): string => mix(hex, P.ink, t);
export const tint = (hex: string, t = 0.25): string => mix(hex, '#ffffff', t);
export function luma(hex: string): number {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
/** Rough visual difference, 0 to 1, weighted to brightness so that it also holds for colour-blind players. */
export function colourGap(a: string, b: string): number {
  const x = rgb(a);
  const y = rgb(b);
  const hue = Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / 441;
  return hue * 0.5 + Math.abs(luma(a) - luma(b)) * 0.9;
}
/** Black or white, whichever reads better on this colour. */
export const onColour = (hex: string): string => (luma(hex) > 0.55 ? P.ink : P.white);
