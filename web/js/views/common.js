// Pieces used by more than one view.
import { useEffect, useState } from 'preact/hooks';
import { html, KINDS, Icon, ICONS, gist, matches, RELS } from '../util.js';
import { fileURL, saveFile, useStore } from '../store.js';

export function KindDot({ kind, size = 8 }) {
  return html`<span class="kdot" style=${`width:${size}px;height:${size}px;background:${(KINDS[kind] || KINDS.spark).dot}`}></span>`;
}

export function KindChips({ value, onChange, optional = true }) {
  return html`<div class="chips" role="group" aria-label="Kind of thought">
    ${Object.entries(KINDS).map(([k, v]) => html`
      <button type="button" class=${'chip' + (value === k ? ' on' : '')} aria-pressed=${value === k}
        onClick=${() => onChange(optional && value === k ? null : k)}><${KindDot} kind=${k} size=${7} />${v.label}</button>`)}
  </div>`;
}

export function Img({ id, onRemove }) {
  const [src, set] = useState(null);
  useEffect(() => { fileURL(id).then(set); }, [id]);
  return html`<figure class="img">
    ${src ? html`<a href=${src} target="_blank" rel="noopener"><img src=${src} alt="Attached picture" /></a>` : html`<div class="img-ph"></div>`}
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
