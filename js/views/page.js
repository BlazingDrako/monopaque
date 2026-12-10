// One page: read it, keep writing it, connect it, lift pieces out of it.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, gist, when, longDate, debounce, navigate, URL_RE, inverseRel, Icon, ICONS, uid } from '../util.js';
import { useStore, pageById, updatePage, deletePage, createPage, addLink, deleteLink, createDesk, saveDesk, getState } from '../store.js';
import { useSettings, setSetting } from '../settings.js';
import { Editor, Toolbar } from './editor.js';
import { toast } from '../toast.js';
import { ask } from '../dialog.js';
import { Img, picturesFrom, ConnectPicker, LinkChips, LinkAdder } from './common.js';
import { KindPicker } from '../kinds.js';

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
  const [markAt, setMarkAt] = useState(null);
  const s = useSettings();
  const ed = useRef();
  const save = useMemo(() => debounce((pid, b) => updatePage(pid, { body: b }), 400), []);

  useEffect(() => { setBody(page?.body || ''); setConf(page?.conf ?? 50); setSel(null); setMarkAt(null); setConnecting(false); }, [id]);

  // Track selected text in the editor, for lifting and taking passages to a desk.
  useEffect(() => {
    const f = () => {
      const r = ed.current, sl = getSelection();
      if (!r || !sl.rangeCount || !r.contains(sl.anchorNode)) return;
      const t = sl.toString().trim();
      setSel(t.length > 1 ? { text: t } : null);
      if (t.length > 1) setMarkAt(null);
    };
    document.addEventListener('selectionchange', f);
    return () => document.removeEventListener('selectionchange', f);
  }, []);

  if (!page) return html`<main class="scroll"><div class="page-col narrow-col"><p class="empty">This page doesn't exist anymore. <a href="#/stream">Back to Stream</a></p></div></main>`;

  const mine = links.filter(l => l.from === id || l.to === id).map(l => {
    const out = l.from === id;
    return { l, other: pageById(out ? l.to : l.from), rel: out ? l.rel : inverseRel(l.rel), quote: out ? l.toQuote : l.fromQuote };
  }).filter(x => x.other);
  const onDesks = desks.filter(d => d.cards.some(c => c.pageId === id));
  const urls = [...new Set((body.match(URL_RE) || []))];
  // Passages of this page that other thoughts were lifted from or connected to.
  const quotes = mine.filter(x => (x.l.to === id ? x.l.toQuote : x.l.fromQuote)).map(x => ({
    text: x.l.to === id ? x.l.toQuote : x.l.fromQuote, id: x.other.id,
    title: (x.l.rel === 'grew from' && x.l.to === id ? 'Lifted into: ' : x.rel + ': ') + gist(x.other, 60),
  }));
  const marked = markAt ? mine.find(x => x.other.id === markAt) : null;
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
    if (!(await ask('Delete this page?', { detail: 'Its connections and desk cards go with it. This cannot be undone.', yes: 'Delete', danger: true }))) return;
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
      <${KindPicker} small value=${page.kind} onChange=${k => updatePage(id, { kind: k })} />
      <span>· ${longDate(page.created)}</span>
      ${page.updated - page.created > 60000 ? html`<span>· edited ${when(page.updated)}</span>` : null}
    </div>

    <div class="fmt-row">
      <button class=${'ghost-btn' + (s.toolbar ? ' on' : '')} aria-pressed=${s.toolbar} title="Show or hide formatting"
        onClick=${() => setSetting({ toolbar: !s.toolbar })}><span class="aa-ico">Aa</span>Format</button>
    </div>
    ${s.toolbar ? html`<${Toolbar} target=${ed} />` : null}
    <${Editor} id="body" className="page-body" docKey=${id} value=${page.body || ''} placeholder="Empty page" editorRef=${ed}
      quotes=${quotes} onMark=${m => { setSel(null); setMarkAt(m.id); }}
      onChange=${md => { setBody(md); save(id, md); }}
      onPictures=${async dt => addPics(await picturesFrom(dt))} />

    ${sel ? html`<div class="sel-bar rise" role="toolbar" aria-label="Selected text">
      <span class="quiet">“${sel.text.length > 48 ? sel.text.slice(0, 46) + '…' : sel.text}”</span>
      <button class="chip on" onMouseDown=${e => e.preventDefault()} onClick=${lift}>Lift into a new thought</button>
      <${DeskMenu} label="Take passage to a desk" onPick=${d => toDesk(d, sel.text)} />
    </div>` : marked ? html`<div class="sel-bar rise" role="status">
      <span class="quiet">${marked.l.rel === 'grew from' && marked.l.to === id ? 'Lifted into' : marked.rel}</span>
      <span class="writing small">${gist(marked.other, 70)}</span>
      <a class="chip on" href=${'#/page/' + marked.other.id}>Open</a>
      <button class="icon-btn small" aria-label="Close" onClick=${() => setMarkAt(null)}><${Icon} d=${ICONS.close} size=${14} /></button>
    </div>` : null}

    ${page.attachments?.length ? html`<div class="imgs">${page.attachments.map(f => html`<${Img} key=${f} id=${f}
      onRemove=${() => updatePage(id, { attachments: page.attachments.filter(x => x !== f) })} />`)}</div>` : null}
    ${page.conf == null ? html`<button class="ghost-btn add-pic" onClick=${() => { const c = page.history?.length ? page.history[page.history.length - 1].conf : 50; setConf(c); updatePage(id, { conf: c, history: page.history?.length ? page.history : [{ at: Date.now(), conf: c, why: 'Started tracking.' }] }); }}>
      <span class="aa-ico">%</span>Track how sure I am</button>` : null}
    <label class="ghost-btn file-btn add-pic"><input type="file" accept="image/*" multiple onChange=${async e => { await addPics(await picturesFrom(e.target)); e.target.value = ''; }} /><${Icon} d=${ICONS.image} />Add a picture</label>
    <${LinkAdder} cls="ghost-btn add-pic" label="Attach a link" onAdd=${u => updatePage(id, { refs: [...new Set([...(page.refs || []), u])] })} />

    ${page.refs?.length || urls.length ? html`<section class="block"><h2 class="eyebrow">Links</h2>
      <${LinkChips} urls=${page.refs || []} onRemove=${u => updatePage(id, { refs: page.refs.filter(x => x !== u) })} />
      ${urls.filter(u => !(page.refs || []).includes(u)).length ? html`<div class="quiet small-t links-in">In the text</div>
        <${LinkChips} urls=${urls.filter(u => !(page.refs || []).includes(u))} />` : null}</section>` : null}

    ${page.conf != null ? html`<section class="belief">
      <div class="belief-top"><span class="quiet">How sure I am</span><span class="big-num">${page.conf ?? 50}%</span>
        <button class="ghost-btn small-t" title="Stop tracking (the history is kept)" onClick=${() => updatePage(id, { conf: null })}>Stop tracking</button></div>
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
