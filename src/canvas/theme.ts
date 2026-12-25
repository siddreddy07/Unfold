// Three dark sheets, each with pens tuned to it. Elements store the Graphite colour;
// `paint` shows its partner on the current sheet, so switching recolours the whole drawing.
export type ThemeId = 'graphite' | 'chalkboard' | 'midnight';
export interface Theme {
  id: ThemeId; name: string;
  paper: string; surface: string; raised: string; dot: string;
  pens: string[];
  fills: string[];
}

export const PEN_NAMES = ['White', 'Grey', 'Yellow', 'Green', 'Blue', 'Red'];
export const FILL_NAMES = ['Smoke', 'Ash', 'Amber', 'Moss', 'Ink blue'];

export const THEMES: Theme[] = [
  {
    id: 'graphite', name: 'Graphite', paper: '#141414', surface: '#1d1d1d', raised: '#2a2a2a', dot: '#2e2e2e',
    pens: ['#e6e6e3', '#9a9a96', '#dcc68c', '#a3c2a8', '#9db8dc', '#d9a19a'],
    fills: ['#2a2a2a', '#3d3d3b', '#3b3424', '#27352a', '#25303f'],
  },
  {
    id: 'chalkboard', name: 'Chalkboard', paper: '#17221e', surface: '#1f2c27', raised: '#2b3a34', dot: '#2c3d36',
    pens: ['#eef1e6', '#a9b8ae', '#f1db8d', '#b2e0b9', '#a9d3e6', '#f0ada2'],
    fills: ['#243029', '#33433b', '#414027', '#244232', '#213c45'],
  },
  {
    id: 'midnight', name: 'Midnight', paper: '#111623', surface: '#1a2030', raised: '#272f43', dot: '#283049',
    pens: ['#e3e9f7', '#8f9ab5', '#f0cf8a', '#9bd1b8', '#94b9ff', '#f29faa'],
    fills: ['#1f2638', '#2d364c', '#3a3226', '#1d3534', '#1f2e55'],
  },
];

export let theme = THEMES[0];

const [base] = THEMES;
export function paint(colour: string): string {
  const pen = base.pens.indexOf(colour);
  if (pen >= 0) return theme.pens[pen];
  const fill = base.fills.indexOf(colour);
  return fill >= 0 ? theme.fills[fill] : colour;
}

export function applyTheme(id: ThemeId) {
  theme = THEMES.find((t) => t.id === id) ?? base;
  if (typeof document === 'undefined') return;
  const root = document.documentElement.style;
  root.setProperty('--paper', theme.paper);
  root.setProperty('--surface', theme.surface);
  root.setProperty('--raised', theme.raised);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.paper);
}
