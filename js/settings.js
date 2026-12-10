// Appearance and sound preferences, kept in localStorage on this device.
import { useEffect, useState } from 'preact/hooks';

export const PALETTES = {
  moss: {
    label: 'Moss',
    light: { paper: '#F3F0E6', sheet: '#FAF8F1', ink: '#1F2420', muted: '#5B6157', faint: '#83887D', line: '#E1DDD0', strong: '#C6C2B3', hover: '#E9E5D9', accent: '#4F6B4A', onaccent: '#FAF8F1' },
    dark: { paper: '#171A17', sheet: '#1F231F', ink: '#E8E6DD', muted: '#A3A89B', faint: '#7F8579', line: '#2F342E', strong: '#4A5147', hover: '#262A25', accent: '#9DB894', onaccent: '#171A17' },
  },
  ink: {
    label: 'Ink',
    light: { paper: '#FAF8F3', sheet: '#FFFFFC', ink: '#23262B', muted: '#5D626B', faint: '#868B93', line: '#E6E3DC', strong: '#C9C6BE', hover: '#F0EDE6', accent: '#2F4A6D', onaccent: '#FFFFFC' },
    dark: { paper: '#14171C', sheet: '#1B1F25', ink: '#E6E8EC', muted: '#A0A6B0', faint: '#7C828C', line: '#2A2F37', strong: '#434A55', hover: '#20252C', accent: '#93AFD4', onaccent: '#14171C' },
  },
  plum: {
    label: 'Plum',
    light: { paper: '#F5F2F3', sheet: '#FCFAFA', ink: '#26222B', muted: '#625B68', faint: '#8A8390', line: '#E5DFE3', strong: '#CAC1C8', hover: '#EDE7EA', accent: '#6B4E7A', onaccent: '#FCFAFA' },
    dark: { paper: '#1A171D', sheet: '#221E26', ink: '#ECE6EF', muted: '#ABA1B1', faint: '#857C8B', line: '#332D38', strong: '#4C4452', hover: '#28232D', accent: '#C3A3D3', onaccent: '#1A171D' },
  },
};

export const FACES = {
  book: { label: 'Book', css: "'Literata', Georgia, serif" },
  clean: { label: 'Clean', css: "'Instrument Sans', system-ui, sans-serif" },
  type: { label: 'Typewriter', css: "'Courier Prime', 'Courier New', monospace" },
};
export const SIZES = { s: { label: 'Small', px: 18 }, m: { label: 'Medium', px: 21 }, l: { label: 'Large', px: 25 } };
export const WIDTHS = { narrow: { label: 'Narrow', px: 620 }, wide: { label: 'Wide', px: 840 }, full: { label: 'Full', px: 1160 } };
export const PAPERS = { blank: 'Blank', lined: 'Lined', dotted: 'Dotted' };
export const SOUNDS = { off: 'Off', nkcreams: 'NK Creams', lavender: 'Lavender', tealios: 'Tealios' };

const KEY = 'monopaque.settings';
const DEFAULTS = {
  palette: 'moss',
  mode: window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  width: 'wide', paper: 'lined', face: 'book', size: 'm', sound: 'off', volume: 0.6, lately: false, toolbar: true,
};

let settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
const subs = new Set();

export const getSettings = () => settings;

export function setSetting(patch) {
  settings = { ...settings, ...patch };
  localStorage.setItem(KEY, JSON.stringify(settings));
  applyTheme();
  subs.forEach(fn => fn(settings));
}

export function useSettings() {
  const [s, set] = useState(settings);
  useEffect(() => { subs.add(set); return () => subs.delete(set); }, []);
  return s;
}

export function applyTheme() {
  const s = settings;
  const T = PALETTES[s.palette]?.[s.mode] || PALETTES.moss.light;
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(T)) root.setProperty('--' + k, v);
  root.setProperty('--tint', T.accent + (s.mode === 'dark' ? '33' : '22'));
  const px = SIZES[s.size].px, lh = Math.round(px * 1.7);
  root.setProperty('--face', FACES[s.face].css);
  root.setProperty('--wsize', px + 'px');
  root.setProperty('--lh', lh + 'px');
  root.setProperty('--page', WIDTHS[s.width].px + 'px');
  root.setProperty('--texture',
    s.paper === 'lined' ? `repeating-linear-gradient(to bottom, transparent 0, transparent ${lh - 1}px, ${T.line} ${lh - 1}px, ${T.line} ${lh}px)`
      : s.paper === 'dotted' ? `radial-gradient(circle, ${T.strong} 1.1px, transparent 1.6px) 0 ${-Math.round(lh / 2)}px / ${lh}px ${lh}px`
        : 'none');
  document.documentElement.dataset.mode = s.mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = T.paper;
}
