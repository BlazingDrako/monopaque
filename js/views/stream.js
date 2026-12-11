// Stream: everything you've written, newest first, searchable.
import { useState } from 'preact/hooks';
import { html, gist, when, bucket, matches, Icon, ICONS } from '../util.js';
import { plain } from '../md.js';
import { useStore, deletePage, restorePage } from '../store.js';
import { toast } from '../toast.js';
import { KindDot } from './common.js';
import { allKinds, kindInfo } from '../kinds.js';
import { useSettings } from '../settings.js';

const ORDER = ['Today', 'This week', 'This month', 'Earlier'];

// Cut text at a word boundary, never mid-word.
function clip(t, max) {
  if (t.length <= max) return t;
  const cut = t.slice(0, max), sp = cut.lastIndexOf(' ');
  return cut.slice(0, sp > max * 0.6 ? sp : max).replace(/[\s,;:–—-]+$/, '') + '…';
}

// A clean headline and the text that follows it, with no overlap between them.
function preview(p) {
  const lines = t => plain(t || '').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (p.title) return { head: clip(lines(p.title).join(' ') || 'Untitled', 120), rest: clip(lines(p.body).join(' '), 200) };
  const ls = lines(p.body);
  if (!ls.length) return { head: 'Untitled', rest: '' };
  let head = ls[0], more = ls.slice(1).join(' ');
  if (head.length > 120) {
    // A long first paragraph: headline is its first sentence if that's short enough, else a clean cut.
    const m = head.match(/^.{20,120}?[.!?…](?=\s)/);
    if (m) { more = (head.slice(m[0].length).trim() + ' ' + more).trim(); head = m[0]; }
    else { head = clip(head, 120); more = ''; }
  }
  return { head, rest: clip(more, 200) };
}

export function Stream() {
  const { pages, links } = useStore();
  const [q, setQ] = useState(sessionStorage.getItem('mp.q') || '');
  const [filter, setFilter] = useState('all');
  useSettings();
  const used = new Set(pages.map(p => p.kind));
  const FILTERS = [['all', 'Everything'], ...allKinds().filter(k => used.has(k.id)).map(k => [k.id, k.label]),
    ...[...used].filter(id => id && !allKinds().some(k => k.id === id)).map(id => [id, kindInfo(id).label])];
  const shown = pages.filter(p => (filter === 'all' || p.kind === filter) && matches(p, q.trim()));
  const count = id => links.filter(l => l.from === id || l.to === id).length;
  async function remove(p) {
    const snap = await deletePage(p.id, { undoable: true });
    toast('Page deleted', { action: 'Undo', onAction: () => restorePage(snap) });
  }
  const groups = ORDER.map(g => ({ g, items: shown.filter(p => bucket(p.created) === g) })).filter(x => x.items.length);

  return html`<main class="scroll"><div class="page-col narrow-col">
    <div class="search">
      <${Icon} d=${ICONS.search} />
      <label class="sr" for="sq">Search</label>
      <input id="sq" placeholder="Search everything you've written" value=${q}
        onInput=${e => { setQ(e.target.value); sessionStorage.setItem('mp.q', e.target.value); }} />
    </div>
    <div class="chips filters">
      ${FILTERS.map(([k, label]) => html`<button class=${'chip' + (filter === k ? ' on' : '')} aria-pressed=${filter === k} onClick=${() => setFilter(k)}>${label}</button>`)}
    </div>
    ${groups.map(({ g, items }) => html`
      <h2 class="eyebrow group-h">${g}</h2>
      ${items.map(p => {
        const n = count(p.id);
        const { head: first, rest } = preview(p);
        return html`<div class="entry-wrap" key=${p.id}><a class="row entry" href=${'#/page/' + p.id}>
          <${KindDot} kind=${p.kind} />
          <span class="entry-main">
            <span class="writing">${first}</span>
            ${rest ? html`<span class="entry-more">${rest}</span>` : null}
            <span class="meta">${kindInfo(p.kind).label} · ${when(p.created)}${n ? ` · ${n} connection${n === 1 ? '' : 's'}` : ''}${p.attachments?.length ? ` · ${p.attachments.length} picture${p.attachments.length === 1 ? '' : 's'}` : ''}</span>
          </span></a>
          <button class="icon-btn small entry-del" aria-label=${'Delete ' + gist(p, 40)} title="Delete"
            onClick=${() => remove(p)}><${Icon} d=${ICONS.trash} size=${16} /></button></div>`;
      })}`)}
    ${!groups.length ? html`<p class="empty">${pages.length ? 'Nothing found.' : 'Nothing here yet. Everything you keep in Write shows up here.'}</p>` : null}
  </div></main>`;
}
