import { useEffect, useState } from 'preact/hooks';
import { html } from './util.js';

const subs = new Set();
export function toast(text) { subs.forEach(fn => fn({ text, at: Date.now() })); }

export function Toast() {
  const [t, set] = useState(null);
  useEffect(() => { subs.add(set); return () => subs.delete(set); }, []);
  useEffect(() => { if (!t) return; const id = setTimeout(() => set(null), 2200); return () => clearTimeout(id); }, [t]);
  return html`<div class="toast" role="status" aria-live="polite">${t ? html`<span key=${t.at} class="rise">${t.text}</span>` : null}</div>`;
}
