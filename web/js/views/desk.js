// The Desk: lay out pages and passages from anywhere side by side, connect them, fold them, follow threads.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, KINDS, RELS, gist, when, matches, navigate, uid, debounce, excerpt, inverseRel, Icon, ICONS } from '../util.js';
import { mdToHtml, highlight, plain } from '../md.js';
import { Editor } from './editor.js';
import { useStore, pageById, createDesk, saveDesk, deleteDesk, createPage, updatePage, addLink, updateLink, deleteLink } from '../store.js';
import { KindDot } from './common.js';
import { ask } from '../dialog.js';

const WIDTH = { full: 288, compact: 256, gist: 208 };
const DENSITIES = [['full', 'Full'], ['compact', 'Short'], ['gist', 'Gist']];
const ZMIN = 0.15, ZMAX = 2.5;
const clampZ = z => Math.min(ZMAX, Math.max(ZMIN, z));
const VIEW_KEY = id => 'monopaque.view.' + id;

export function DeskView({ id }) {
  const { desks } = useStore();
  const desk = desks.find(d => d.id === id);

  useEffect(() => {
    if (!id && desks.length) navigate('desk/' + [...desks].sort((a, b) => b.updated - a.updated)[0].id);
  }, [id, desks.length]);

  if (!desk) {
    return html`<main class="scroll"><div class="page-col narrow-col desk-empty">
      <h1 class="h1">The Desk</h1>
      <p class="quiet lead">A table where you lay out pages and passages from anywhere in your notebook, side by side. Connect them, group them, fold them away, and follow a thought back to where it came from.</p>
      <button class="primary" onClick=${async () => { const d = await createDesk(''); navigate('desk/' + d.id); }}>New desk</button>
    </div></main>`;
  }
  return html`<${Desk} key=${desk.id} desk=${desk} />`;
}

function Desk({ desk }) {
  const { pages, links, desks } = useStore();
  const [pos, setPos] = useState({});           // live positions while dragging
  const [sizes, setSizes] = useState({});       // measured card sizes
  const [tray, setTray] = useState(desk.cards.length === 0);
  const [q, setQ] = useState('');
  const [panel, setPanel] = useState(null);     // { type: 'page' | 'thread', cardId }
  const [depth, setDepth] = useState(1);
  const [connecting, setConnecting] = useState(null);
  const [edgeMenu, setEdgeMenu] = useState(null);
  const [selected, setSelected] = useState([]);
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState(desk.name);
  const [live, setLive] = useState({});         // live sizes while resizing
  const [view, setView] = useState(() => { try { return JSON.parse(localStorage.getItem(VIEW_KEY(desk.id))); } catch { return null; } });
  const [panning, setPanning] = useState(false);
  const canvas = useRef();
  const drag = useRef(null);
  const pan = useRef(null);
  const resize = useRef(null);
  const v = view || { x: 0, y: 0, z: 1 };
  const z = v.z;
  const saveView = useMemo(() => debounce(vw => localStorage.setItem(VIEW_KEY(desk.id), JSON.stringify(vw)), 300), [desk.id]);
  useEffect(() => { if (view) saveView(view); }, [view]);
  const ro = useRef(null);
  const els = useRef({});
  const saveName = useMemo(() => debounce(n => saveDesk({ ...desk, name: n }), 400), [desk.id]);

  // Measure cards so lines and group frames fit them.
  useEffect(() => {
    let raf;
    ro.current = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const next = {};
        for (const [cid, el] of Object.entries(els.current)) if (el) next[cid] = { w: el.offsetWidth, h: el.offsetHeight };
        setSizes(next);
      });
    });
    return () => ro.current.disconnect();
  }, []);
  const refFor = cid => el => {
    const prev = els.current[cid];
    if (prev && prev !== el) ro.current?.unobserve(prev);
    els.current[cid] = el;
    if (el && el !== prev) ro.current?.observe(el);
  };

  const update = patch => saveDesk({ ...desk, ...patch });
  const density = desk.density || 'full';
  const levelOf = c => c.lvl || density;
  const xy = c => pos[c.id] || { x: c.x, y: c.y };
  const size = c => sizes[c.id] || { w: live[c.id]?.w || c.w || WIDTH[levelOf(c)], h: live[c.id]?.h || c.h || (levelOf(c) === 'gist' ? 44 : 140) };
  const groupOf = cid => desk.groups.find(g => g.members.includes(cid));
  const hiddenBy = cid => { const g = groupOf(cid); return g && g.folded ? g : null; };

  // ---- group frames and folded stacks ----
  const boxes = {};
  for (const g of desk.groups) {
    const ms = desk.cards.filter(c => g.members.includes(c.id));
    if (!ms.length) continue;
    const xs = ms.map(c => xy(c).x), ys = ms.map(c => xy(c).y);
    const x2 = ms.map(c => xy(c).x + size(c).w), y2 = ms.map(c => xy(c).y + size(c).h);
    boxes[g.id] = { x: Math.min(...xs), y: Math.min(...ys), x2: Math.max(...x2), y2: Math.max(...y2), ms };
  }
  const stackH = g => 60 + boxes[g.id].ms.length * 26;

  // ---- which card stands for each end of a link ----
  const cardFor = (pageId, quote) =>
    desk.cards.find(c => c.pageId === pageId && (c.quote || null) === (quote || null)) ||
    desk.cards.find(c => c.pageId === pageId && !c.quote) ||
    desk.cards.find(c => c.pageId === pageId);
  const center = c => {
    const g = hiddenBy(c.id);
    if (g && boxes[g.id]) return [boxes[g.id].x + 140, boxes[g.id].y + stackH(g) / 2];
    const p = xy(c), s = size(c);
    return [p.x + s.w / 2, p.y + s.h / 2];
  };
  const edges = [];
  for (const l of links) {
    const a = cardFor(l.from, l.fromQuote), b = cardFor(l.to, l.toQuote);
    if (!a || !b || a.id === b.id) continue;
    const ga = hiddenBy(a.id), gb = hiddenBy(b.id);
    if (ga && ga === gb) continue;
    edges.push({ l, a, b, p: center(a), q: center(b) });
  }

  // ---- following a thread ----
  const focus = panel?.type === 'thread' ? desk.cards.find(c => c.id === panel.cardId) : null;
  let reach = null, threadPages = [];
  if (focus) {
    const seen = new Map([[focus.pageId, 0]]);
    let frontier = [focus.pageId];
    for (let d = 1; d <= depth; d++) {
      const next = [];
      for (const pid of frontier) for (const l of links) {
        const o = l.from === pid ? l.to : l.to === pid ? l.from : null;
        if (o && !seen.has(o) && pageById(o)) { seen.set(o, d); next.push(o); }
      }
      frontier = next;
    }
    reach = seen;
    threadPages = [...seen.keys()].map(pid => pageById(pid)).filter(Boolean).sort((a, b) => a.created - b.created);
  }
  const dimmed = c => reach && !reach.has(c.pageId);

  // ---- actions ----
  function viewCenter(w = 288) {
    const el = canvas.current;
    return { x: Math.round((el.clientWidth / 2 - v.x) / z - w / 2 + (Math.random() * 60 - 30)), y: Math.round((el.clientHeight / 3 - v.y) / z + (Math.random() * 60 - 30)) };
  }

  // ---- the view: pan and zoom ----
  function bounds() {
    const cs = desk.cards.filter(c => !hiddenBy(c.id));
    if (!cs.length) return null;
    const xs = cs.map(c => xy(c).x), ys = cs.map(c => xy(c).y);
    return { x: Math.min(...xs), y: Math.min(...ys), x2: Math.max(...cs.map(c => xy(c).x + size(c).w)), y2: Math.max(...cs.map(c => xy(c).y + size(c).h)) };
  }
  function fit() {
    const el = canvas.current, b = bounds();
    if (!el) return;
    if (!b) { setView({ x: 40, y: 40, z: 1 }); return; }
    const pad = 80, nz = clampZ(Math.min(1, (el.clientWidth - pad * 2) / (b.x2 - b.x), (el.clientHeight - pad * 2) / (b.y2 - b.y)));
    setView({ z: nz, x: (el.clientWidth - (b.x2 - b.x) * nz) / 2 - b.x * nz, y: Math.max(pad / 2, (el.clientHeight - (b.y2 - b.y) * nz) / 2) - b.y * nz });
  }
  function zoomAt(f, cx, cy) {
    setView(o => {
      const cur = o || { x: 0, y: 0, z: 1 }, nz = clampZ(cur.z * f), k = nz / cur.z;
      return { z: nz, x: cx - (cx - cur.x) * k, y: cy - (cy - cur.y) * k };
    });
  }
  function zoomCenter(f) { const el = canvas.current; zoomAt(f, el.clientWidth / 2, el.clientHeight / 2); }
  useEffect(() => { if (!view) requestAnimationFrame(fit); }, []);

  function onWheel(e) {
    const r = canvas.current.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top); return; }
    // Let scrollable card text scroll; otherwise move the desk.
    const sc = e.target.closest?.('.card-text, .tray, .panel, .edge-menu');
    if (sc && sc.scrollHeight > sc.clientHeight) return;
    e.preventDefault();
    setView(o => { const cur = o || { x: 0, y: 0, z: 1 }; return { ...cur, x: cur.x - e.deltaX, y: cur.y - e.deltaY }; });
  }
  // Safari / the Mac app: trackpad pinch arrives as gesture events.
  useEffect(() => {
    const el = canvas.current;
    let last = 1;
    const start = e => { e.preventDefault(); last = 1; };
    const change = e => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.scale / last, e.clientX - r.left, e.clientY - r.top); last = e.scale;
    };
    el.addEventListener('gesturestart', start); el.addEventListener('gesturechange', change);
    return () => { el.removeEventListener('gesturestart', start); el.removeEventListener('gesturechange', change); };
  }, []);

  function panStart(e) {
    if (e.button !== 0 || !(e.target === canvas.current || e.target.classList.contains('frame') || e.target.classList.contains('surface-empty'))) return;
    canvas.current.setPointerCapture(e.pointerId);
    pan.current = { sx: e.clientX, sy: e.clientY, ox: v.x, oy: v.y, moved: false };
  }
  function addCard(pageId, quote = null, extra = {}) {
    const c = { id: uid(), pageId, quote, lvl: null, ...viewCenter(), ...extra };
    update({ cards: [...desk.cards, c] });
    return c;
  }
  async function newNote() {
    const p = await createPage({ kind: 'spark', body: '' });
    const c = addCard(p.id);
    setEditing(c.id);
  }
  function removeCard(c) {
    update({ cards: desk.cards.filter(x => x.id !== c.id), groups: desk.groups.map(g => ({ ...g, members: g.members.filter(m => m !== c.id) })).filter(g => g.members.length) });
    if (panel?.cardId === c.id) setPanel(null);
  }
  function setLevel(c, lvl) { update({ cards: desk.cards.map(x => (x.id === c.id ? { ...x, lvl } : x)) }); }
  function groupSelected() {
    const members = selected.filter(cid => desk.cards.some(c => c.id === cid));
    const groups = desk.groups.map(g => ({ ...g, members: g.members.filter(m => !members.includes(m)) })).filter(g => g.members.length);
    update({ groups: [...groups, { id: uid(), name: '', members, folded: false }] });
    setSelected([]);
  }
  const setGroup = (g, patch) => update({ groups: desk.groups.map(x => (x.id === g.id ? { ...x, ...patch } : x)) });
  async function connectTo(c) {
    const a = desk.cards.find(x => x.id === connecting);
    setConnecting(null);
    if (!a || a.pageId === c.pageId) return;
    const l = await addLink(a.pageId, c.pageId, 'relates to', { fromQuote: a.quote || undefined, toQuote: c.quote || undefined });
    const [x1, y1] = center(a), [x2, y2] = center(c);
    setEdgeMenu({ id: l.id, x: (x1 + x2) / 2, y: (y1 + y2) / 2 });
  }

  // ---- dragging ----
  function grab(e, c) {
    if (e.button !== 0) return;
    if (e.shiftKey) { setSelected(s => (s.includes(c.id) ? s.filter(x => x !== c.id) : [...s, c.id])); return; }
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: c.id, sx: e.clientX, sy: e.clientY, ox: xy(c).x, oy: xy(c).y };
  }
  function move(e) {
    const p = pan.current;
    if (p) {
      const dx = e.clientX - p.sx, dy = e.clientY - p.sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) { p.moved = true; setPanning(true); }
      if (p.moved) setView(o => ({ ...(o || { z: 1 }), x: p.ox + dx, y: p.oy + dy }));
      return;
    }
    const rs = resize.current;
    if (rs) {
      setLive(l => ({ ...l, [rs.id]: { w: Math.max(160, Math.round(rs.w + (e.clientX - rs.sx) / z)), h: rs.gist ? null : Math.max(70, Math.round(rs.h + (e.clientY - rs.sy) / z)) } }));
      return;
    }
    const d = drag.current; if (!d) return;
    setPos(q => ({ ...q, [d.id]: { x: d.ox + (e.clientX - d.sx) / z, y: d.oy + (e.clientY - d.sy) / z } }));
  }
  function resizeStart(e, c) {
    e.stopPropagation(); e.preventDefault();
    canvas.current.setPointerCapture(e.pointerId);
    const s = size(c);
    resize.current = { id: c.id, sx: e.clientX, sy: e.clientY, w: s.w, h: s.h, gist: levelOf(c) === 'gist' };
  }
  function resetSize(c) { update({ cards: desk.cards.map(x => (x.id === c.id ? { ...x, w: null, h: null } : x)) }); }
  function drop() {
    const p = pan.current;
    if (p) { pan.current = null; setPanning(false); if (!p.moved) { setSelected([]); setEdgeMenu(null); } return; }
    const rs = resize.current;
    if (rs) {
      resize.current = null;
      const s = live[rs.id];
      if (s) saveDesk({ ...desk, cards: desk.cards.map(c => (c.id === rs.id ? { ...c, w: s.w, h: rs.gist ? c.h : s.h } : c)) })
        .then(() => setLive(l => { const n = { ...l }; delete n[rs.id]; return n; }));
      return;
    }
    const d = drag.current; drag.current = null;
    if (!d || !pos[d.id]) return;
    const at = pos[d.id];
    saveDesk({ ...desk, cards: desk.cards.map(c => (c.id === d.id ? { ...c, x: Math.round(at.x), y: Math.round(at.y) } : c)) })
      .then(() => setPos(x => { const n = { ...x }; delete n[d.id]; return n; }));
  }

  const results = pages.filter(p => matches(p, q.trim())).slice(0, 60);
  const onDesk = new Set(desk.cards.map(c => c.pageId));
  const panelCard = panel ? desk.cards.find(c => c.id === panel.cardId) : null;
  const anyOpen = desk.groups.some(g => !g.folded);
  let grid = 24 * z;
  while (grid < 16) grid *= 2;

  return html`<div class="desk">
    <div class="desk-bar">
      <div class="desk-bar-left">
        <button class=${'pill-btn' + (tray ? ' on' : '')} aria-pressed=${tray} onClick=${() => setTray(!tray)}><${Icon} d=${ICONS.search} size=${16} />Gather</button>
        <label class="sr" for="deskname">Desk name</label>
        <input id="deskname" class="desk-name" placeholder="Untitled desk" value=${name} onInput=${e => { setName(e.target.value); saveName(e.target.value); }} />
        <label class="sr" for="deskpick">Switch desk</label>
        <select id="deskpick" class="field select small-select" value=${desk.id} onChange=${async e => {
          if (e.target.value === '__new') { const d = await createDesk(''); navigate('desk/' + d.id); } else navigate('desk/' + e.target.value); }}>
          ${[...desks].sort((a, b) => b.updated - a.updated).map(d => html`<option value=${d.id}>${d.name || 'Untitled desk'}</option>`)}
          <option value="__new">New desk…</option>
        </select>
      </div>
      ${connecting ? html`<div class="connect-hint">Pick a card to connect to <button class="chip" onClick=${() => setConnecting(null)}>Cancel</button></div>` : null}
      <div class="desk-bar-right">
        ${selected.length > 1 ? html`<button class="chip on" onClick=${groupSelected}>Group ${selected.length} cards</button>` : html`<span class="hint">Shift-click cards to group them</span>`}
        <div class="seg" role="group" aria-label="How much each card shows">
          ${DENSITIES.map(([k, label]) => html`<button class=${density === k ? 'on' : ''} aria-pressed=${density === k}
            onClick=${() => update({ density: k, cards: desk.cards.map(c => ({ ...c, lvl: null })) })}>${label}</button>`)}
        </div>
        ${desk.groups.length ? html`<button class="ghost-btn" onClick=${() => update({ groups: desk.groups.map(g => ({ ...g, folded: anyOpen })) })}>${anyOpen ? 'Fold groups' : 'Unfold groups'}</button>` : null}
        <button class="primary small" onClick=${newNote}><${Icon} d=${ICONS.plus} size=${16} />Write</button>
        <button class="icon-btn" aria-label="Delete this desk" onClick=${async () => {
          if (!(await ask('Delete this desk?', { detail: 'The pages on it stay in your notebook.', yes: 'Delete', danger: true }))) return;
          await deleteDesk(desk.id); navigate('desk'); }}><${Icon} d=${ICONS.trash} /></button>
      </div>
    </div>

    <div class="desk-main">
      ${tray ? html`<aside class="tray slide-l" aria-label="Gather">
        <div class="search small-search"><${Icon} d=${ICONS.search} size=${16} />
          <label class="sr" for="gq">Search everything</label>
          <input id="gq" placeholder="Search everything you've written" value=${q} onInput=${e => setQ(e.target.value)} autofocus /></div>
        <div class="quiet small-t">${results.length} ${results.length === 1 ? 'page' : 'pages'}</div>
        ${results.map(p => html`<div class="tray-item">
          <span class="meta"><${KindDot} kind=${p.kind} size=${7} />${(KINDS[p.kind] || KINDS.spark).label} · ${when(p.created)}</span>
          <span class="writing small clamp3">${gist(p, 300)}</span>
          ${onDesk.has(p.id) ? html`<span class="quiet small-t italic">On this desk</span>` : html`<button class="chip" onClick=${() => addCard(p.id)}>Add to desk</button>`}
        </div>`)}
        ${!pages.length ? html`<p class="quiet">Nothing written yet. Keep a few thoughts in Write, then gather them here.</p>` : null}
      </aside>` : null}

      <div class=${'canvas' + (panning ? ' panning' : '')} ref=${canvas} onPointerDown=${panStart} onPointerMove=${move} onPointerUp=${drop} onPointerCancel=${drop} onWheel=${onWheel}
        style=${`background-size:${grid}px ${grid}px;background-position:${v.x}px ${v.y}px`}>
        <div class="surface" style=${`transform:translate(${v.x}px,${v.y}px) scale(${z})`}>
          ${desk.groups.filter(g => !g.folded && boxes[g.id]).map(g => { const b = boxes[g.id]; return html`
            <div class="frame" style=${`left:${b.x - 18}px;top:${b.y - 46}px;width:${b.x2 - b.x + 36}px;height:${b.y2 - b.y + 64}px;opacity:${reach ? 0.4 : 1}`}>
              <div class="frame-head">
                <label class="sr" for=${'g' + g.id}>Group name</label>
                <input id=${'g' + g.id} class="frame-name" placeholder="Name this group" value=${g.name} onChange=${e => setGroup(g, { name: e.target.value })} />
                <button class="icon-btn small" aria-label="Fold group" onClick=${() => setGroup(g, { folded: true })}><${Icon} d=${ICONS.up} size=${14} /></button>
                <button class="icon-btn small" aria-label="Ungroup" onClick=${() => update({ groups: desk.groups.filter(x => x.id !== g.id) })}><${Icon} d=${ICONS.close} size=${14} /></button>
              </div>
            </div>`; })}

          <svg class="edges" width="1" height="1" aria-hidden="true">
            ${edges.map(({ l, a, b, p, q }) => html`<line x1=${p[0]} y1=${p[1]} x2=${q[0]} y2=${q[1]}
              class=${'edge' + (l.rel === 'contradicts' ? ' tense' : '')} opacity=${reach && !(reach.has(a.pageId) && reach.has(b.pageId)) ? 0.1 : 1} />`)}
          </svg>
          ${edges.map(({ l, a, b, p, q }) => html`<button class=${'edge-label' + (l.rel === 'contradicts' ? ' tense' : '')}
            style=${`left:${(p[0] + q[0]) / 2}px;top:${(p[1] + q[1]) / 2}px;opacity:${reach && !(reach.has(a.pageId) && reach.has(b.pageId)) ? 0.1 : 1}`}
            aria-label=${'Change link: ' + l.rel} onClick=${() => setEdgeMenu({ id: l.id, x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 })}>${l.rel}</button>`)}

          ${edgeMenu ? (() => { const l = links.find(x => x.id === edgeMenu.id); if (!l) return null; return html`
            <div class="edge-menu rise" style=${`left:${edgeMenu.x}px;top:${edgeMenu.y + 18}px`} role="menu">
              ${RELS.map(r => html`<button role="menuitem" class=${l.rel === r ? 'on' : ''} onClick=${() => { updateLink(l.id, { rel: r }); setEdgeMenu(null); }}>${r}</button>`)}
              <button role="menuitem" class="danger" onClick=${() => { deleteLink(l.id); setEdgeMenu(null); }}>Remove link</button>
            </div>`; })() : null}

          ${desk.groups.filter(g => g.folded && boxes[g.id]).map(g => { const b = boxes[g.id]; return html`
            <div class="stack" style=${`left:${b.x}px;top:${b.y}px`}>
              <div class="stack-head"><span>${g.name || 'Untitled group'} <span class="quiet">· ${b.ms.length}</span></span>
                <button class="icon-btn small" aria-label="Unfold group" onClick=${() => setGroup(g, { folded: false })}><${Icon} d=${ICONS.down} size=${14} /></button></div>
              ${b.ms.map(c => html`<div class="stack-row"><${KindDot} kind=${pageById(c.pageId)?.kind} size=${6} />${c.quote ? gist({ body: c.quote }, 34) : gist(pageById(c.pageId), 34)}</div>`)}
            </div>`; })}

          ${desk.cards.filter(c => !hiddenBy(c.id)).map(c => html`<${Card} key=${c.id} c=${c} page=${pageById(c.pageId)}
            level=${levelOf(c)} at=${xy(c)} refFn=${refFor(c.id)} dim=${dimmed(c)} selected=${selected.includes(c.id)}
            focused=${panel?.cardId === c.id} connecting=${connecting} editing=${editing === c.id}
            onGrab=${e => grab(e, c)} onLevel=${lvl => setLevel(c, lvl)} onRemove=${() => removeCard(c)}
            onPage=${() => setPanel({ type: 'page', cardId: c.id })} onFollow=${() => { setDepth(1); setPanel({ type: 'thread', cardId: c.id }); setTray(false); }}
            onConnect=${() => setConnecting(c.id)} onConnectHere=${() => connectTo(c)}
            onEdit=${on => setEditing(on ? c.id : null)} density=${density}
            w=${live[c.id]?.w || c.w} h=${live[c.id]?.h || c.h} onResize=${e => resizeStart(e, c)} onResetSize=${() => resetSize(c)} />`)}

          ${!desk.cards.length ? html`<div class="surface-empty"><p class="writing">An empty desk.</p>
            <p class="quiet">Use Gather to search your notebook and bring pages here, or Write to start a note right on the desk. On any page, select some text and choose “Take passage to a desk”.</p></div>` : null}
        </div>
        <div class="zoom-ctl" role="group" aria-label="Zoom" onPointerDown=${e => e.stopPropagation()}>
          <button class="icon-btn small" aria-label="Zoom out" onClick=${() => zoomCenter(1 / 1.25)}><${Icon} d="M6 12h12" size=${16} /></button>
          <button class="zoom-pct" title="Back to 100%" onClick=${() => { const el = canvas.current; zoomAt(1 / z, el.clientWidth / 2, el.clientHeight / 2); }}>${Math.round(z * 100)}%</button>
          <button class="icon-btn small" aria-label="Zoom in" onClick=${() => zoomCenter(1.25)}><${Icon} d=${ICONS.plus} size=${16} /></button>
          <button class="ghost-btn small-t" title="Fit everything in view" onClick=${fit}>Fit</button>
        </div>
      </div>

      ${panel && panelCard ? html`<aside class="side panel slide" aria-label=${panel.type === 'page' ? 'Original page' : 'Following a thread'}>
        <div class="panel-head">
          <span class="quiet">${panel.type === 'page' ? 'Where this lives' : 'Following the thread of'}</span>
          <button class="icon-btn" aria-label="Close" onClick=${() => setPanel(null)}><${Icon} d=${ICONS.close} /></button>
        </div>
        ${panel.type === 'page' ? html`<${SourcePanel} c=${panelCard} />` : html`
          <div class="panel-title writing">${gist(pageById(focus.pageId), 90)}</div>
          <p class="quiet small-t">Everything ${depth === 1 ? 'directly connected to this' : `within ${depth} steps of this`}, oldest first. The rest of the desk fades back.</p>
          <div class="chips"><button class="chip" disabled=${depth <= 1} onClick=${() => setDepth(depth - 1)}>Closer</button>
            <button class="chip" disabled=${threadPages.length >= pages.length} onClick=${() => setDepth(depth + 1)}>One step further</button></div>
          <ol class="thread">${threadPages.map(p => html`<li>
            <span class="meta"><${KindDot} kind=${p.kind} size=${8} />${when(p.created)}${reach.get(p.id) ? ` · ${reach.get(p.id)} step${reach.get(p.id) > 1 ? 's' : ''} away` : ' · this thought'}</span>
            <a class="writing small" href=${'#/page/' + p.id}>${gist(p, 220)}</a>
            ${onDesk.has(p.id) ? null : html`<button class="chip" onClick=${() => addCard(p.id)}>Add to desk</button>`}
          </li>`)}</ol>`}
      </aside>` : null}
    </div>
  </div>`;
}

function Card({ c, page, level, at, refFn, dim, selected, focused, connecting, editing, density, w, h, onGrab, onLevel, onRemove, onPage, onFollow, onConnect, onConnectHere, onEdit, onResize, onResetSize }) {
  const save = useMemo(() => debounce((pid, b) => updatePage(pid, { body: b }), 400), []);
  if (!page) return null;
  const sized = h && level !== 'gist';
  const label = c.quote ? 'Passage · ' + gist(page, 28) : (KINDS[page.kind] || KINDS.spark).label + ' · ' + when(page.created);
  const cls = 'card' + (dim ? ' dim' : '') + (selected ? ' selected' : '') + (focused ? ' focused' : '') + (level === 'gist' ? ' gist' : '') + (sized ? ' sized' : '');
  const style = `left:${at.x}px;top:${at.y}px;width:${w || WIDTH[level]}px` + (sized ? `;height:${h}px` : '');
  const toggle = () => onLevel(level === 'full' ? (density === 'full' ? 'gist' : density) : 'full');
  const target = connecting && connecting !== c.id;
  const grip = html`<div class="card-resize" title="Drag to resize. Double-click to reset." onPointerDown=${onResize} onDblClick=${onResetSize} aria-hidden="true"></div>`;

  let body;
  if (editing && !c.quote) {
    body = html`<${Editor} className="card-edit writing" docKey=${c.id} value=${page.body || ''} placeholder="Write what you see…" autofocus
      onChange=${md => save(page.id, md)} onBlur=${() => { onEdit(false); }}
      onKeyDown=${e => { if (e.key === 'Escape') e.currentTarget.blur(); }} />`;
  } else if (c.quote) {
    body = html`<div class=${'card-text writing quote' + (level === 'compact' ? ' clamp3' : '')}>${c.quote}</div>`;
  } else if (!page.body) {
    body = html`<div class="card-text writing" onDblClick=${() => onEdit(true)}><span class="quiet">Empty. Double-click to write.</span></div>`;
  } else if (level === 'compact') {
    body = html`<div class="card-text writing clamp3" onDblClick=${() => onEdit(true)}>${excerpt(page.body, 400)}</div>`;
  } else {
    body = html`<div class="card-text writing md" onDblClick=${() => onEdit(true)} dangerouslySetInnerHTML=${{ __html: mdToHtml(page.body) }}></div>`;
  }

  return html`<div class=${cls} style=${style} ref=${refFn}>
    ${level === 'gist' ? html`<div class="card-handle" onPointerDown=${onGrab}>
        <${KindDot} kind=${page.kind} size=${7} />
        <span class="card-gist writing">${c.quote ? gist({ body: c.quote }, 40) : gist(page, 40)}</span>
        <button class="icon-btn small" aria-label="Open card" onPointerDown=${e => e.stopPropagation()} onClick=${toggle}><${Icon} d=${ICONS.down} size=${14} /></button>
      </div>` : html`
      <div class="card-handle" onPointerDown=${onGrab} title="Drag to move. Shift-click to select.">
        <${KindDot} kind=${page.kind} size=${7} /><span class="card-src">${label}</span>
        <button class="icon-btn small" aria-label=${level === 'full' ? 'Fold card' : 'Open card'} onPointerDown=${e => e.stopPropagation()} onClick=${toggle}>
          <${Icon} d=${level === 'full' ? ICONS.up : ICONS.down} size=${14} /></button>
      </div>
      ${body}
      ${level === 'full' ? html`<div class="card-foot">
        <button onClick=${onPage}>Page</button><button onClick=${onFollow}>Follow thread</button>
        <button onClick=${onConnect}>Connect</button><button onClick=${onRemove} aria-label="Remove from desk">Remove</button>
      </div>` : null}`}
    ${grip}
    ${target ? html`<button class="connect-here" onClick=${onConnectHere}>Connect here</button>` : null}
  </div>`;
}

function SourcePanel({ c }) {
  const { links } = useStore();
  const page = pageById(c.pageId);
  if (!page) return null;
  const body = page.body || '';
  const squash = t => (t || '').replace(/\s+/g, '');
  const found = !c.quote || squash(plain(body)).includes(squash(c.quote));
  const notes = links.filter(l => l.from === page.id || l.to === page.id).map(l => {
    const out = l.from === page.id;
    return { rel: out ? l.rel : inverseRel(l.rel), other: pageById(out ? l.to : l.from) };
  }).filter(x => x.other);
  return html`
    <div class="panel-title writing">${(KINDS[page.kind] || KINDS.spark).label} · ${when(page.created)}</div>
    <div class="source">
      <div class="source-text writing md" ref=${el => { if (el) { el.innerHTML = mdToHtml(body); if (c.quote) highlight(el, [{ text: c.quote }]); } }}></div>
      ${notes.length ? html`<div class="margin"><div class="eyebrow">Margin</div>
        ${notes.map(n => html`<a href=${'#/page/' + n.other.id}><span class="accent italic">${n.rel}</span><br /><span class="writing">${gist(n.other, 40)}</span></a>`)}</div>` : null}
    </div>
    ${c.quote && !found ? html`<p class="quiet small-t">The passage was edited on its page since it was placed here.</p>` : null}
    <a class="ghost-btn" href=${'#/page/' + page.id}>Open the page</a>`;
}
