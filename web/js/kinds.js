// Kinds of thought: a set of presets, plus any you add yourself.
import { useEffect, useRef, useState } from 'preact/hooks';
import { html, Icon, ICONS } from './util.js';
import { useSettings, setSetting, getSettings } from './settings.js';

export const PRESETS = [
  ['thought', 'Thought', '#8E8B7C'],
  ['spark', 'Spark', '#C9973F'],
  ['idea', 'Idea', '#D2A64A'],
  ['thread', 'Thread', '#7F9A78'],
  ['question', 'Question', '#6F8FB0'],
  ['belief', 'Belief', '#B9806A'],
  ['insight', 'Insight', '#5E9C8F'],
  ['observation', 'Observation', '#8A9A5B'],
  ['feeling', 'Feeling', '#C47D8E'],
  ['memory', 'Memory', '#9C8B74'],
  ['lesson', 'Lesson', '#6A8F6A'],
  ['plan', 'Plan', '#5F7FA8'],
  ['source', 'Source', '#9A82B0'],
  ['quote', 'Quote', '#8E7CA6'],
].map(([id, label, dot]) => ({ id, label, dot }));

export const COLORS = ['#C9973F', '#B9806A', '#C47D8E', '#9A82B0', '#6F8FB0', '#5E9C8F', '#7F9A78', '#8E8B7C'];

export const allKinds = (s = getSettings()) => [...PRESETS, ...(s.kinds || [])];

export function kindInfo(id) {
  const k = allKinds().find(x => x.id === id);
  if (k) return k;
  const label = id ? id[0].toUpperCase() + id.slice(1) : 'Thought';
  return { id, label, dot: '#9A978A' };
}

export function addKind(label, dot) {
  const name = label.trim();
  if (!name) return null;
  const existing = allKinds().find(k => k.label.toLowerCase() === name.toLowerCase());
  if (existing) return existing.id;
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kind-' + Date.now().toString(36);
  setSetting({ kinds: [...(getSettings().kinds || []), { id, label: name, dot }] });
  return id;
}

export function removeKind(id) {
  setSetting({ kinds: (getSettings().kinds || []).filter(k => k.id !== id) });
}

export function KindDot({ kind, size = 8 }) {
  useSettings(); // repaint when custom kinds change
  return html`<span class="kdot" style=${`width:${size}px;height:${size}px;background:${kindInfo(kind).dot}`}></span>`;
}

// A drop-down: presets, your own kinds, and a way to add one.
export function KindPicker({ value, onChange, optional = false, label = 'Kind', small }) {
  const s = useSettings();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[4]);
  const box = useRef();
  const nameRef = useRef();
  const [up, setUp] = useState(false);
  useEffect(() => { if (adding) nameRef.current?.focus(); }, [adding]);
  useEffect(() => {
    if (!open) return;
    const f = e => { if (!box.current?.contains(e.target)) { setOpen(false); setAdding(false); } };
    const k = e => { if (e.key === 'Escape') { setOpen(false); setAdding(false); } };
    document.addEventListener('pointerdown', f); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('pointerdown', f); document.removeEventListener('keydown', k); };
  }, [open]);
  const cur = value ? kindInfo(value) : null;
  const pick = id => { onChange(id); setOpen(false); setAdding(false); };
  const custom = s.kinds || [];
  return html`<div class=${'kind-picker' + (small ? ' small' : '')} ref=${box}>
    <button type="button" class=${'chip' + (cur ? ' on' : '')} aria-haspopup="listbox" aria-expanded=${open} onClick=${() => { if (!open) setUp(box.current.getBoundingClientRect().bottom + 420 > innerHeight); setOpen(!open); }}>
      ${cur ? html`<${KindDot} kind=${value} size=${7} />${cur.label}` : label}
      <${Icon} d=${ICONS.down} size=${13} />
    </button>
    ${open ? html`<div class=${'kind-menu rise' + (up ? ' up' : '')} role="listbox" aria-label="Kinds">
      ${optional && value ? html`<button class="kind-opt quiet" onClick=${() => pick(null)}>No kind</button>` : null}
      <div class="kind-grid">
        ${PRESETS.map(k => html`<button role="option" aria-selected=${value === k.id} class=${'kind-opt' + (value === k.id ? ' on' : '')} onClick=${() => pick(k.id)}>
          <${KindDot} kind=${k.id} size=${7} />${k.label}</button>`)}
      </div>
      ${custom.length ? html`<div class="kind-sep">Yours</div><div class="kind-grid">
        ${custom.map(k => html`<span class="kind-own"><button role="option" aria-selected=${value === k.id} class=${'kind-opt' + (value === k.id ? ' on' : '')} onClick=${() => pick(k.id)}>
          <${KindDot} kind=${k.id} size=${7} />${k.label}</button>
          <button class="kind-x" aria-label=${'Remove the kind ' + k.label} title="Remove this kind (pages keep their label)" onClick=${() => removeKind(k.id)}><${Icon} d=${ICONS.close} size=${12} /></button></span>`)}
      </div>` : null}
      ${adding ? html`<form class="kind-add" onSubmit=${e => { e.preventDefault(); const id = addKind(name, color); setName(''); if (id) pick(id); }}>
          <input class="field" ref=${nameRef} placeholder="Name your kind" value=${name} onInput=${e => setName(e.target.value)} maxlength="24" />
          <div class="kind-colors">${COLORS.map(c => html`<button type="button" class=${'swatch-dot' + (color === c ? ' on' : '')} style=${`background:${c}`} aria-label="Color" onClick=${() => setColor(c)}></button>`)}</div>
          <button class="primary small" type="submit" disabled=${!name.trim()}>Add</button>
        </form>`
        : html`<button class="kind-opt add" onClick=${() => setAdding(true)}><${Icon} d=${ICONS.plus} size=${14} />Add a kind…</button>`}
    </div>` : null}
  </div>`;
}
