export const THEMES = [
  ['petrol', 'Petrol', '#0f4a56'], ['moss', 'Moss', '#2f4a2b'], ['ink', 'Ink', '#1f2a52'],
  ['aubergine', 'Aubergine', '#4a2346'], ['brick', 'Brick', '#78302a'], ['night', 'Night', '#000000'],
  ['sky', 'Sky', '#93c6ea'], ['mint', 'Mint', '#93d2b3'], ['lilac', 'Lilac', '#c6b4ec'],
  ['marigold', 'Marigold', '#f3b93b'], ['coral', 'Coral', '#f28a6e'], ['paper', 'Paper', '#ffffff'],
];
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
// Whichever of black or white reads better on this color.
export const inkOn = (hex) => (luminance(hex) > 0.179 ? '#000000' : '#ffffff');
export const themeColor = (s) => (s.theme === 'custom' ? s.custom : (THEMES.find((t) => t[0] === s.theme) || THEMES[0])[2]);
export function applyTheme(s) {
  const bg = themeColor(s), ink = inkOn(bg), r = document.documentElement;
  r.style.setProperty('--bg', bg);
  r.style.setProperty('--ink', ink);
  r.style.setProperty('--on-ink', ink === '#ffffff' ? '#000000' : '#ffffff');
  r.style.colorScheme = ink === '#ffffff' ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = bg;
}
