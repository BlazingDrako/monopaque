// One page: read it, keep writing it, connect it, lift pieces out of it.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, KINDS, gist, when, longDate, autosize, debounce, navigate, URL_RE, inverseRel, Icon, ICONS, uid } from '../util.js';
import { useStore, pageById, updatePage, deletePage, createPage, addLink, deleteLink, createDesk, saveDesk, getState } from '../store.js';
import { onTypeKey } from '../sound.js';
import { toast } from '../toast.js';
import { KindDot, Img, picturesFrom, ConnectPicker } from './common.js';

// Place a card on a desk, in the next free slot.
export async function addCardToDesk(deskId, pageId, quote = null) {
  let desk = getState().desks.find(d => d.id === deskId);
  if (!desk) desk = await createDesk('');
  const n = desk.cards.length;
  const card = { id: uid(), pageId, quote, x: 60 + (n % 4) * 300, y: 60 + Math.floor(n / 4) * 260, lvl: null };
  await saveDesk({ ...desk, cards: [...desk.cards, card] });
  return desk;
}

function DeskMenu({ onPick, label }) {
  const { desks } = useStore();
  return html`<label class="desk-menu">
    <span class="sr">${label}</span>
    <select class="field select small-select" value="" onChange=${e => { const v = e.target.value; e.target.value = ''; if (v) onPick(v); }}>
      <option value="">${label}</option>
      ${desks.map(d => html`<option value=${d.id}>${d.name || 'Untitled desk'}</option>`)}
      <option value="__new">New desk…</option>
    </select></label>`;
}

export function PageView({ id }) {
  const { links, desks } = useStore();
  const page = pageById(id);
  const [body, setBody] = useState(page?.body || '');
  const [sel, setSel] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [conf, setConf] = useState(page?.conf ?? 50);
  const [why, setWhy] = useState('');
  const ta = useRef();
  const save = useMemo(() => debounce((pid, b) => updatePage(pid, { body: b }), 400), []);

  useEffect(() => { setBody(page?.body || ''); setConf(page?.conf ?? 50); setSel(null); setConnecting(false); }, [id]);
  useEffect(() => { autosize(ta.current); }, [body, id]);

  if (!page) return html`<main class="scroll"><div class="page-col narrow-col"><p class="empty">This page doesn't exist anymore. <a href="#/stream">Back to Stream</a></p></div></main>`;

  const mine = links.filter(l => l.from === id || l.to === id).map(l => {
    const out = l.from === id;
    return { l, other: pageById(out ? l.to : l.from), rel: out ? l.rel : inverseRel(l.rel), quote: out ? l.toQuote : l.fromQuote };
  }).filter(x => x.other);
  const onDesks = desks.filter(d => d.cards.some(c => c.pageId === id));
  const urls = [...new Set((body.match(URL_RE) || []))];

  function track(e) {
    const t = e.target, a = t.selectionStart, b = t.selectionEnd;
    setSel(b - a > 1 ? { text: t.value.slice(a, b).trim() } : null);
  }
  async function lift() {
    const p = await createPage({ kind: 'spark', body: sel.text });
    await addLink(p.id, id, 'grew from', { toQuote: sel.text });
    toast('Lifted into a new thought');
    navigate('page/' + p.id);
  }
  async function toDesk(deskId, quote) {
    const d = await addCardToDesk(deskId === '__new' ? null : deskId, id, quote);
    toast(quote ? 'Passage placed on ' + (d.name || 'the desk') : 'Placed on ' + (d.name || 'the desk'));
  }
  async function addPics(ids) { if (ids.length) await updatePage(id, { attachments: [...(page.attachments || []), ...ids] }); }
  async function updateConf() {
    const history = [...(page.history || []), { at: Date.now(), conf, why: why.trim() }];
    await updatePage(id, { conf, history });
    setWhy('');
    toast('Updated');
  }
  async function remove() {
    if (!confirm('Delete this page? Its connections and desk cards go with it. This cannot be undone.')) return;
    await deletePage(id);
    navigate('stream');
  }

  return html`<main class="scroll"><article class="page-col narrow-col page-view">
    <div class="page-bar">
      <button class="ghost-btn" onClick=${() => (history.length > 1 ? history.back() : navigate('stream'))}><${Icon} d=${ICONS.back} />Back</button>
      <div class="page-bar-right">
        <${DeskMenu} label="Place on a desk" onPick=${d => toDesk(d, null)} />
        <button class="icon-btn" aria-label="Delete page" onClick=${remove}><${Icon} d=${ICONS.trash} /></button>
      </div>
    </div>
    <div class="page-meta">
      <${KindDot} kind=${page.kind} />
      <label class="sr" for="kind">Kind</label>
      <select id="kind" class="bare-select" value=${page.kind} onChange=${e => updatePage(id, { kind: e.target.value })}>
        ${Object.entries(KINDS).map(([k, v]) => html`<option value=${k}>${v.label}</option>`)}
      </select>
      <span>· ${longDate(page.created)}</span>
      ${page.updated - page.created > 60000 ? html`<span>· edited ${when(page.updated)}</span>` : null}
    </div>

    <label class="sr" for="body">Page text</label>
    <textarea id="body" ref=${ta} class="paper page-body" value=${body} placeholder="Empty page"
      onInput=${e => { setBody(e.target.value); autosize(e.target); save(id, e.target.value); }}
      onKeyDown=${onTypeKey} onSelect=${track} onMouseUp=${track} onKeyUp=${track}
      onPaste=${async e => { const ids = await picturesFrom(e.clipboardData); if (ids.length) { e.preventDefault(); addPics(ids); } }}></textarea>

    ${sel ? html`<div class="sel-bar rise" role="toolbar" aria-label="Selected text">
      <span class="quiet">“${sel.text.length > 48 ? sel.text.slice(0, 46) + '…' : sel.text}”</span>
      <button class="chip on" onMouseDown=${e => e.preventDefault()} onClick=${lift}>Lift into a new thought</button>
      <${DeskMenu} label="Take passage to a desk" onPick=${d => toDesk(d, sel.text)} />
    </div>` : null}

    ${page.attachments?.length ? html`<div class="imgs">${page.attachments.map(f => html`<${Img} key=${f} id=${f}
      onRemove=${() => updatePage(id, { attachments: page.attachments.filter(x => x !== f) })} />`)}</div>` : null}
    <label class="ghost-btn file-btn add-pic"><input type="file" accept="image/*" multiple onChange=${async e => { await addPics(await picturesFrom(e.target)); e.target.value = ''; }} /><${Icon} d=${ICONS.image} />Add a picture</label>

    ${urls.length ? html`<section class="block"><h2 class="eyebrow">Links in this page</h2>
      ${urls.map(u => html`<a class="url" href=${u} target="_blank" rel="noopener noreferrer"><${Icon} d=${ICONS.link} size=${15} />${u.replace(/^https?:\/\//, '')}</a>`)}</section>` : null}

    ${page.kind === 'belief' ? html`<section class="belief">
      <div class="belief-top"><span class="quiet">How sure I am</span><span class="big-num">${page.conf ?? 50}%</span></div>
      <div class="bar"><div style=${`width:${page.conf ?? 50}%`}></div></div>
      <h2 class="eyebrow">How this changed</h2>
      <ol class="history">
        ${(page.history || []).map(h => html`<li><span class="quiet">${when(h.at)}</span><span class="num">${h.conf}%</span><span class="writing small italic">${h.why || '—'}</span></li>`)}
      </ol>
      <div class="belief-update">
        <label for="conf" class="quiet">Today: <strong>${conf}%</strong></label>
        <input id="conf" type="range" min="0" max="100" step="5" value=${conf} onInput=${e => setConf(+e.target.value)} />
        <label class="sr" for="why">Why</label>
        <input id="why" class="field" placeholder="What changed, and why?" value=${why} onInput=${e => setWhy(e.target.value)} />
        <button class="primary" disabled=${conf === page.conf && !why.trim()} onClick=${updateConf}>Save</button>
      </div>
    </section>` : null}

    <section class="block">
      <div class="block-head"><h2 class="eyebrow">Connected</h2>
        <button class="ghost-btn" onClick=${() => setConnecting(true)}><${Icon} d=${ICONS.plus} />Connect</button></div>
      ${connecting ? html`<${ConnectPicker} fromId=${id} onClose=${() => setConnecting(false)}
        onPick=${async (to, rel) => { await addLink(id, to, rel); setConnecting(false); }} />` : null}
      ${mine.length ? mine.map(({ l, other, rel, quote }) => html`<div class="conn">
        <span class="conn-rel">${rel}</span>
        <a class="conn-text" href=${'#/page/' + other.id}><span class="writing small">${gist(other, 110)}</span>
          ${quote ? html`<span class="quiet small-q">on “${quote.length > 70 ? quote.slice(0, 68) + '…' : quote}”</span>` : null}</a>
        <button class="icon-btn small" aria-label=${'Remove connection to ' + gist(other, 30)} onClick=${() => deleteLink(l.id)}><${Icon} d=${ICONS.close} size=${14} /></button>
      </div>`) : html`<p class="quiet">Not connected to anything yet. Select some text above to lift it out, or use Connect.</p>`}
    </section>

    ${onDesks.length ? html`<section class="block"><h2 class="eyebrow">On desks</h2>
      <div class="chips">${onDesks.map(d => html`<a class="chip" href=${'#/desk/' + d.id}>${d.name || 'Untitled desk'}</a>`)}</div></section>` : null}
  </article></main>`;
}
