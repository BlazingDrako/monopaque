import { useEffect, useState } from 'preact/hooks';
import { html } from './util.js';

const subs = new Set();
// toast('Deleted', { action: 'Undo', onAction: fn }) shows a button and stays a little longer.
export function toast(text, opts = {}) { subs.forEach(fn => fn({ text, at: Date.now(), ...opts })); }

export function Toast() {
  const [t, set] = useState(null);
  useEffect(() => { subs.add(set); return () => subs.delete(set); }, []);
  useEffect(() => { if (!t) return; const id = setTimeout(() => set(null), t.action ? 6000 : 2200); return () => clearTimeout(id); }, [t]);
  return html`<div class="toast" role="status" aria-live="polite">${t ? html`<span key=${t.at} class="rise">${t.text}${t.action
    ? html`<button class="toast-act" onClick=${() => { set(null); t.onAction?.(); }}>${t.action}</button>` : null}</span>` : null}</div>`;
}
