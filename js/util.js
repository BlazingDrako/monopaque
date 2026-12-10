// Small helpers shared across monopaque.
import { h } from 'preact';
import htm from 'htm';
import { plain } from './md.js';

export const html = htm.bind(h);

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const KINDS = {
  spark: { label: 'Spark', dot: '#C9973F' },
  thread: { label: 'Thread', dot: '#7F9A78' },
  belief: { label: 'Belief', dot: '#B9806A' },
  question: { label: 'Question', dot: '#6F8FB0' },
  source: { label: 'Source', dot: '#9A82B0' },
};

export const RELS = ['relates to', 'supports', 'contradicts', 'grew from', 'led to', 'answers', 'example of'];

// The reverse wording of a relation, as seen from the other page.
export function inverseRel(rel) {
  return { 'grew from': 'led to', 'led to': 'grew from', answers: 'answered by', 'example of': 'has example' }[rel] || rel;
}

// A short name for a page: its title, else its first line.
export function gist(page, max = 60) {
  if (!page) return '';
  const src = plain(page.title || page.body || '').trim().split('\n').find(l => l.trim())?.trim() || 'Untitled';
  return src.length > max ? src.slice(0, max - 1).trimEnd() + '…' : src;
}

export function excerpt(text, max = 220) {
  const t = plain(text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

const DAY = 86400000;
export function startOfDay(t = Date.now()) {
  const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime();
}

export function when(t) {
  const d = new Date(t), today = startOfDay();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (t >= today) return time;
  if (t >= today - DAY) return 'Yesterday';
  if (t >= today - 6 * DAY) return d.toLocaleDateString([], { weekday: 'long' });
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString([], sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

export function longDate(t) {
  return new Date(t).toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

export function bucket(t) {
  const today = startOfDay();
  if (t >= today) return 'Today';
  if (t >= today - 6 * DAY) return 'This week';
  if (t >= today - 30 * DAY) return 'This month';
  return 'Earlier';
}

export const URL_RE = /https?:\/\/[^\s<>"')]+/g;

export function matches(page, q) {
  if (!q) return true;
  const hay = ((page.title || '') + ' ' + plain(page.body || '')).toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

export function navigate(path) {
  location.hash = '#/' + path;
}

export function debounce(fn, ms) {
  let t;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.flush = (...a) => { clearTimeout(t); fn(...a); };
  return d;
}

// Grow a textarea to fit its content.
export function autosize(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 'px';
}

export const Icon = ({ d, size = 18, label }) => html`
  <svg width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden=${label ? undefined : 'true'} role=${label ? 'img' : undefined}
    aria-label=${label}>${[].concat(d).map(p => html`<path d=${p} />`)}</svg>`;

export const ICONS = {
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  sliders: ['M4 7h10M18 7h2M4 17h4M12 17h8', 'M16 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', 'M10 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'],
  panel: ['M6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9A2.5 2.5 0 0 1 6.5 5z', 'M14 5v14'],
  search: ['M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z', 'M20 20l-4-4'],
  back: 'M15 6l-6 6 6 6',
  close: 'M6 6l12 12M18 6L6 18',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  lock: ['M7 10h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z', 'M8 10V7a4 4 0 0 1 8 0v3'],
  plus: 'M12 5v14M5 12h14',
  trash: ['M5 7h14', 'M10 11v6M14 11v6', 'M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12', 'M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2'],
  image: ['M5 5h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M4 16l5-5 4 4 3-3 4 4', 'M15 9.5a1 1 0 1 0 0-.01'],
  link: ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
};
