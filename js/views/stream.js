// Stream: everything you've written, newest first, searchable.
import { useState } from 'preact/hooks';
import { html, gist, excerpt, when, bucket, matches, Icon, ICONS } from '../util.js';
import { useStore, deletePage, restorePage } from '../store.js';
import { toast } from '../toast.js';
import { KindDot } from './common.js';
import { allKinds, kindInfo } from '../kinds.js';
import { useSettings } from '../settings.js';

const ORDER = ['Today', 'This week', 'This month', 'Earlier'];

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
        const first = gist(p, 200);
        const rest = excerpt((p.body || '').slice(first.length), 200);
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
