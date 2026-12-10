// Pieces used by more than one view.
import { useEffect, useState } from 'preact/hooks';
import { html, Icon, ICONS, gist, matches, RELS } from '../util.js';
import { KindDot } from '../kinds.js';
export { KindDot };
import { fileURL, saveFile, useStore } from '../store.js';
import { isApp } from '../backend.js';

// Links attached to a page, kept outside its text.
export const cleanUrl = raw => {
  let u = (raw || '').trim();
  if (!u) return null;
  if (!/^[a-z]+:/i.test(u)) u = 'https://' + u;
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; }
};
export const shortUrl = u => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

export function LinkChips({ urls, onRemove, small }) {
  if (!urls?.length) return null;
  return html`<div class=${'link-chips' + (small ? ' small' : '')}>${urls.map(u => html`<span class="link-chip">
    <a href=${u} target="_blank" rel="noopener noreferrer" title=${u} onPointerDown=${e => e.stopPropagation()}><${Icon} d=${ICONS.link} size=${small ? 12 : 14} /><span>${shortUrl(u)}</span></a>
    ${onRemove ? html`<button aria-label=${'Remove link ' + shortUrl(u)} onClick=${() => onRemove(u)}><${Icon} d=${ICONS.close} size=${12} /></button>` : null}
  </span>`)}</div>`;
}

export function LinkAdder({ onAdd, label = 'Link', cls = 'ghost-btn' }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState('');
  const [bad, setBad] = useState(false);
  if (!open) return html`<button class=${cls} title="Attach a link (it stays out of your text)" onClick=${() => setOpen(true)}><${Icon} d=${ICONS.link} size=${16} />${label}</button>`;
  const submit = e => { e.preventDefault(); const u = cleanUrl(v); if (!u) { setBad(true); return; } onAdd(u); setV(''); setOpen(false); setBad(false); };
  return html`<form class="link-add rise" onSubmit=${submit}>
    <label class="sr" for="link-in">Link</label>
    <input id="link-in" class=${'field' + (bad ? ' bad' : '')} placeholder="Paste a link" value=${v} autofocus
      onInput=${e => { setV(e.target.value); setBad(false); }} onKeyDown=${e => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } }} />
    <button class="primary small" type="submit" disabled=${!v.trim()}>Attach</button>
    <button class="icon-btn small" type="button" aria-label="Cancel" onClick=${() => setOpen(false)}><${Icon} d=${ICONS.close} size=${14} /></button>
  </form>`;
}

export function Img({ id, onRemove, cls = 'img', plain }) {
  const [src, set] = useState(null);
  useEffect(() => { fileURL(id).then(set); }, [id]);
  return html`<figure class=${cls}>
    ${src ? (plain || isApp ? html`<img src=${src} alt="Picture" draggable="false" />` : html`<a href=${src} target="_blank" rel="noopener"><img src=${src} alt="Attached picture" /></a>`) : html`<div class="img-ph"></div>`}
    ${onRemove ? html`<button class="img-x" aria-label="Remove picture" onClick=${onRemove}><${Icon} d=${ICONS.close} size=${14} /></button>` : null}
  </figure>`;
}

// Turn pasted or dropped pictures into stored files.
export async function picturesFrom(dataTransfer) {
  const ids = [];
  for (const f of Array.from(dataTransfer?.files || [])) if (f.type.startsWith('image/')) ids.push(await saveFile(f));
  return ids;
}

// Search-and-pick a page to connect to.
export function ConnectPicker({ fromId, onPick, onClose }) {
  const { pages } = useStore();
  const [q, setQ] = useState('');
  const [rel, setRel] = useState('relates to');
  const list = pages.filter(p => p.id !== fromId && matches(p, q)).slice(0, 30);
  return html`<div class="picker" role="dialog" aria-label="Connect to another thought">
    <div class="picker-top">
      <label class="sr" for="pick-q">Find a thought</label>
      <input id="pick-q" class="field" placeholder="Find a thought" value=${q} onInput=${e => setQ(e.target.value)} autofocus />
      <label class="sr" for="pick-rel">How they relate</label>
      <select id="pick-rel" class="field select" value=${rel} onChange=${e => setRel(e.target.value)}>
        ${RELS.map(r => html`<option value=${r}>${r}</option>`)}
      </select>
      <button class="icon-btn" aria-label="Close" onClick=${onClose}><${Icon} d=${ICONS.close} /></button>
    </div>
    <div class="picker-list">
      ${list.length ? list.map(p => html`<button class="row" onClick=${() => onPick(p.id, rel)}><${KindDot} kind=${p.kind} /><span>${gist(p, 90)}</span></button>`)
        : html`<p class="quiet">Nothing found.</p>`}
    </div>
  </div>`;
}
