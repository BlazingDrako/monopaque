// The Desk: lay out pages and passages from anywhere, then take them apart.
// Passages that connect somewhere are highlighted on their cards; click one to lay out what it breaks into.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, RELS, gist, when, matches, navigate, uid, debounce, excerpt, inverseRel, Icon, ICONS } from '../util.js';
import { mdToHtml, highlight, plain, quoteKey } from '../md.js';
import { Editor } from './editor.js';
import { useStore, pageById, createDesk, saveDesk, deleteDesk, createPage, updatePage, addLink, updateLink, deleteLink } from '../store.js';
import { KindDot, Img, picturesFrom, LinkChips } from './common.js';
import { kindInfo } from '../kinds.js';
import { ask } from '../dialog.js';
import { toast } from '../toast.js';

const WIDTH = { full: 340, compact: 280, gist: 208 };
const DENSITIES = [['full', 'Full'], ['compact', 'Short'], ['gist', 'Gist']];
const ZMIN = 0.04, ZMAX = 3;
const clampZ = z => Math.min(ZMAX, Math.max(ZMIN, z));
const VIEW_KEY = id => 'monopaque.view.' + id;
const typingIn = el => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

export function DeskView({ id }) {
  const { desks } = useStore();
  const desk = desks.find(d => d.id === id);

  useEffect(() => {
    if (!id && desks.length) navigate('desk/' + [...desks].sort((a, b) => b.updated - a.updated)[0].id);
  }, [id, desks.length]);

  if (!desk) {
    return html`<main class="scroll"><div class="page-col narrow-col desk-empty">
      <h1 class="h1">The Desk</h1>
      <p class="quiet lead">A table where you lay out pages and passages from anywhere in your notebook, side by side. Pull passages out, connect them, group them, and follow a thought back to where it came from.</p>
      <button class="primary" onClick=${async () => { const d = await createDesk(''); navigate('desk/' + d.id); }}>New desk</button>
    </div></main>`;
  }
  return html`<${Desk} key=${desk.id} desk=${desk} />`;
}

// The passages of a page that links point at, grouped by passage.
function passagesOf(pageId, links) {
  const out = new Map();
  for (const l of links) {
    const q = l.from === pageId ? l.fromQuote : l.to === pageId ? l.toQuote : null;
    if (!q) continue;
    const other = l.from === pageId ? l.to : l.from;
    const k = quoteKey(q);
    if (!out.has(k)) out.set(k, { key: k, text: q, others: [] });
    out.get(k).others.push({ link: l, pageId: other });
  }
  return [...out.values()];
}

// Where a line from rect r toward point t leaves r.
function borderPoint(r, t) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = t[0] - cx, dy = t[1] - cy;
  if (!dx && !dy) return [cx, cy];
  const s = Math.min(dx ? r.w / 2 / Math.abs(dx) : Infinity, dy ? r.h / 2 / Math.abs(dy) : Infinity);
  return [cx + dx * Math.min(1, s), cy + dy * Math.min(1, s)];
}

function Desk({ desk }) {
  const { pages, links, desks } = useStore();
  const [pos, setPos] = useState({});           // live positions while dragging
  const [sizes, setSizes] = useState({});       // measured card sizes
  const [anchors, setAnchors] = useState({});   // measured passage positions: { cardId: { key: y } }
  const [tray, setTray] = useState(desk.cards.length === 0);
  const [q, setQ] = useState('');
  const [panel, setPanel] = useState(null);     // { type: 'page' | 'thread', cardId }
  const [depth, setDepth] = useState(1);
  const [connecting, setConnecting] = useState(null); // { cardId, quote }
  const [edgeMenu, setEdgeMenu] = useState(null);
  const [selected, setSelected] = useState([]);
  const [editing, setEditing] = useState(null);
  const [textSel, setTextSel] = useState(null); // { cardId, text, x, y } (x, y on screen, inside the canvas)
  const [marquee, setMarquee] = useState(null);
  const [keysOpen, setKeysOpen] = useState(false);
  const [name, setName] = useState(desk.name);
  const [live, setLive] = useState({});         // live sizes while resizing
  const [view, setView] = useState(() => { try { return JSON.parse(localStorage.getItem(VIEW_KEY(desk.id))); } catch { return null; } });
  const [panning, setPanning] = useState(false);
  const canvas = useRef();
  const drag = useRef(null);
  const pan = useRef(null);
  const resize = useRef(null);
  const past = useRef([]);
  const future = useRef([]);
  const deskRef = useRef(desk);
  deskRef.current = desk;
  const v = view || { x: 0, y: 0, z: 1 };
  const z = v.z;
  const saveView = useMemo(() => debounce(vw => localStorage.setItem(VIEW_KEY(desk.id), JSON.stringify(vw)), 300), [desk.id]);
  useEffect(() => { if (view) saveView(view); }, [view]);
  const ro = useRef(null);
  const els = useRef({});
  const saveName = useMemo(() => debounce(n => saveDesk({ ...deskRef.current, name: n }), 400), [desk.id]);

  // ---- measuring: card sizes, and where each highlighted passage sits on its card ----
  const measure = () => {
    const nextS = {}, nextA = {};
    const zz = deskRef.z || 1;
    for (const [cid, el] of Object.entries(els.current)) {
      if (!el) continue;
      nextS[cid] = { w: el.offsetWidth, h: el.offsetHeight };
      const top = el.getBoundingClientRect().top;
      for (const m of el.querySelectorAll('mark.hl[data-q]')) {
        const r = m.getBoundingClientRect();
        const y = Math.max(28, Math.min(el.offsetHeight - 14, (r.top + r.height / 2 - top) / zz));
        (nextA[cid] ||= {})[m.dataset.q] ??= Math.round(y);
      }
    }
    setSizes(s => (JSON.stringify(s) === JSON.stringify(nextS) ? s : nextS));
    setAnchors(a => (JSON.stringify(a) === JSON.stringify(nextA) ? a : nextA));
  };
  deskRef.z = z;
  useEffect(() => {
    let raf;
    ro.current = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); });
    return () => ro.current.disconnect();
  }, []);
  useEffect(() => { const r = requestAnimationFrame(measure); return () => cancelAnimationFrame(r); });
  const refFor = cid => el => {
    const prev = els.current[cid];
    if (prev && prev !== el) ro.current?.unobserve(prev);
    els.current[cid] = el;
    if (el && el !== prev) ro.current?.observe(el);
  };

  // ---- every change to the desk goes through commit, so it can be undone ----
  function commit(patch) {
    const d = deskRef.current;
    past.current.push({ cards: d.cards, groups: d.groups });
    if (past.current.length > 60) past.current.shift();
    future.current = [];
    return saveDesk({ ...d, ...patch });
  }
  function undo() {
    const s = past.current.pop(); if (!s) return;
    const d = deskRef.current;
    future.current.push({ cards: d.cards, groups: d.groups });
    saveDesk({ ...d, ...s });
  }
  function redo() {
    const s = future.current.pop(); if (!s) return;
    const d = deskRef.current;
    past.current.push({ cards: d.cards, groups: d.groups });
    saveDesk({ ...d, ...s });
  }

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

  // ---- lines: from card edges, or from the passage itself ----
  const cardFor = (pageId, quote) =>
    desk.cards.find(c => c.pageId === pageId && (c.quote || null) === (quote || null)) ||
    desk.cards.find(c => c.pageId === pageId && !c.quote) ||
    desk.cards.find(c => c.pageId === pageId);
  const rectOf = c => {
    const g = hiddenBy(c.id);
    if (g && boxes[g.id]) return { x: boxes[g.id].x, y: boxes[g.id].y, w: 280, h: stackH(g) };
    const p = xy(c), s = size(c);
    return { x: p.x, y: p.y, w: s.w, h: s.h };
  };
  const mid = r => [r.x + r.w / 2, r.y + r.h / 2];
  function endPoint(c, quote, toward) {
    const r = rectOf(c);
    const y = quote && !hiddenBy(c.id) ? anchors[c.id]?.[quoteKey(quote)] : null;
    if (y != null) return { pt: [toward[0] >= r.x + r.w / 2 ? r.x + r.w : r.x, r.y + y], passage: true };
    return { pt: borderPoint(r, toward), passage: false };
  }
  const edges = [];
  for (const l of links) {
    const a = cardFor(l.from, l.fromQuote), b = cardFor(l.to, l.toQuote);
    if (!a || !b || a.id === b.id) continue;
    const ga = hiddenBy(a.id), gb = hiddenBy(b.id);
    if (ga && ga === gb) continue;
    const ea = endPoint(a, l.fromQuote, mid(rectOf(b))), eb = endPoint(b, l.toQuote, mid(rectOf(a)));
    edges.push({ l, a, b, p: ea.pt, q: eb.pt, pa: ea.passage, pb: eb.passage });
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

  // ---- the view: pan and zoom ----
  const toWorld = (sx, sy) => ({ x: (sx - v.x) / z, y: (sy - v.y) / z });
  function viewCenter(w = 300) {
    const el = canvas.current;
    const p = toWorld(el.clientWidth / 2, el.clientHeight / 3);
    return { x: Math.round(p.x - w / 2 + (Math.random() * 60 - 30)), y: Math.round(p.y + (Math.random() * 60 - 30)) };
  }
  function bounds() {
    const cs = desk.cards.filter(c => !hiddenBy(c.id));
    if (!cs.length) return null;
    return { x: Math.min(...cs.map(c => xy(c).x)), y: Math.min(...cs.map(c => xy(c).y)), x2: Math.max(...cs.map(c => xy(c).x + size(c).w)), y2: Math.max(...cs.map(c => xy(c).y + size(c).h)) };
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
    const sc = e.target.closest?.('.card-text, .card-edit, .tray, .panel, .edge-menu, .keys');
    if (sc && sc.scrollHeight > sc.clientHeight) return;
    e.preventDefault();
    setTextSel(null);
    setView(o => { const cur = o || { x: 0, y: 0, z: 1 }; return { ...cur, x: cur.x - e.deltaX, y: cur.y - e.deltaY }; });
  }
  // Safari and the Mac app: trackpad pinch arrives as gesture events.
  useEffect(() => {
    const el = canvas.current;
    let last = 1;
    const start = e => { e.preventDefault(); last = 1; };
    const change = e => { e.preventDefault(); const r = el.getBoundingClientRect(); zoomAt(e.scale / last, e.clientX - r.left, e.clientY - r.top); last = e.scale; };
    el.addEventListener('gesturestart', start); el.addEventListener('gesturechange', change);
    return () => { el.removeEventListener('gesturestart', start); el.removeEventListener('gesturechange', change); };
  }, []);

  const onBackground = t => t === canvas.current || t.classList?.contains('surface-empty');
  function panStart(e) {
    if (e.button !== 0 || !onBackground(e.target)) return;
    canvas.current.setPointerCapture(e.pointerId);
    const r = canvas.current.getBoundingClientRect();
    if (e.shiftKey) { pan.current = { box: true, sx: e.clientX - r.left, sy: e.clientY - r.top }; return; }
    pan.current = { sx: e.clientX, sy: e.clientY, ox: v.x, oy: v.y, moved: false };
  }

  // ---- actions ----
  // Nudge a new card down (then right) until it doesn't sit on another card or group.
  function freeSpot(x, y, taken, w = WIDTH.full, h = 180) {
    const rects = [...desk.cards.filter(c => !hiddenBy(c.id)).map(rectOf), ...Object.values(boxes).map(b => ({ x: b.x - 18, y: b.y - 46, w: b.x2 - b.x + 36, h: b.y2 - b.y + 64 })), ...taken];
    const hits = (px, py) => rects.some(r => px < r.x + r.w + 24 && px + w + 24 > r.x && py < r.y + r.h + 24 && py + h + 24 > r.y);
    for (let col = 0; col < 6; col++) for (let row = 0; row < 12; row++) {
      const px = x + col * (w + 60), py = y + row * 60;
      if (!hits(px, py)) return { x: Math.round(px), y: Math.round(py) };
    }
    return { x: Math.round(x), y: Math.round(y) };
  }
  function addCards(list, place = false) {
    const d = deskRef.current;
    const taken = [];
    const cards = list.map(x => {
      const at = place ? freeSpot(x.x, x.y, taken) : { x: x.x, y: x.y };
      taken.push({ ...at, w: WIDTH.full, h: 180 });
      return { id: uid(), lvl: null, quote: null, ...x, ...at };
    });
    commit({ cards: [...d.cards, ...cards] });
    return cards;
  }
  const addCard = (pageId, quote = null, at = null) => addCards([{ pageId, quote, ...(at || viewCenter()) }])[0];
  async function addPictures(ids, at = null) {
    if (!ids.length) return;
    const base = at || viewCenter(260);
    const made = addCards(ids.map(img => ({ img, pageId: null, x: base.x, y: base.y })), true);
    setSelected(made.map(m => m.id));
  }
  async function onDropFiles(e) {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    const r = canvas.current.getBoundingClientRect();
    const at = toWorld(e.clientX - r.left, e.clientY - r.top);
    addPictures(await picturesFrom(e.dataTransfer), { x: Math.round(at.x - 120), y: Math.round(at.y - 80) });
  }
  useEffect(() => {
    const onPaste = async e => {
      if (typingIn(document.activeElement)) return;
      const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      addPictures(await picturesFrom({ files }));
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  });
  async function newNote(at = null) {
    const p = await createPage({ kind: 'thought', body: '' });
    const c = addCard(p.id, null, at);
    setSelected([c.id]);
    setEditing(c.id);
  }
  function removeCards(ids) {
    if (!ids.length) return;
    const d = deskRef.current;
    commit({ cards: d.cards.filter(x => !ids.includes(x.id)), groups: d.groups.map(g => ({ ...g, members: g.members.filter(m => !ids.includes(m)) })).filter(g => g.members.length) });
    if (panel && ids.includes(panel.cardId)) setPanel(null);
    setSelected([]);
    toast(`Removed ${ids.length === 1 ? 'a card' : ids.length + ' cards'} from the desk · ${MOD}Z brings ${ids.length === 1 ? 'it' : 'them'} back`);
  }
  const patchCard = (c, patch) => commit({ cards: deskRef.current.cards.map(x => (x.id === c.id ? { ...x, ...patch } : x)) });
  function groupSelected() {
    const d = deskRef.current;
    const members = selected.filter(cid => d.cards.some(c => c.id === cid));
    if (members.length < 2) return;
    const groups = d.groups.map(g => ({ ...g, members: g.members.filter(m => !members.includes(m)) })).filter(g => g.members.length);
    commit({ groups: [...groups, { id: uid(), name: '', members, folded: false }] });
    setSelected([]);
  }
  const setGroup = (g, patch) => commit({ groups: deskRef.current.groups.map(x => (x.id === g.id ? { ...x, ...patch } : x)) });

  async function connectTo(c, quote = null) {
    const from = connecting;
    setConnecting(null);
    const a = desk.cards.find(x => x.id === from?.cardId);
    if (!a || !a.pageId || !c.pageId || (a.pageId === c.pageId && !quote)) return;
    const l = await addLink(a.pageId, c.pageId, 'relates to', { fromQuote: from.quote || a.quote || undefined, toQuote: quote || c.quote || undefined });
    const ra = rectOf(a), rc = rectOf(c);
    setEdgeMenu({ id: l.id, x: (mid(ra)[0] + mid(rc)[0]) / 2, y: (mid(ra)[1] + mid(rc)[1]) / 2 });
  }

  // Lay out what a passage breaks into: the pages connected to it, beside its card.
  function expand(c, key) {
    const page = pageById(c.pageId);
    const pass = passagesOf(c.pageId, links).find(p => p.key === key);
    if (!page || !pass) return;
    const r = rectOf(c), y0 = r.y + (anchors[c.id]?.[key] ?? 60) - 30;
    const present = [], add = [];
    pass.others.forEach(({ pageId }) => {
      if (!pageById(pageId)) return;
      const ex = desk.cards.find(x => x.pageId === pageId);
      if (ex) present.push(ex.id); else if (!add.some(a => a.pageId === pageId)) add.push({ pageId });
    });
    const made = add.length ? addCards(add.map(a => ({ pageId: a.pageId, x: r.x + r.w + 90, y: y0 })), true) : [];
    setSelected([...present, ...made.map(m => m.id)]);
    if (!made.length && present.length) toast('Already on the desk, selected');
  }

  // Pull a selected passage out into its own thought, right next to its card.
  async function liftText(s) {
    const c = desk.cards.find(x => x.id === s.cardId);
    if (!c) return;
    setTextSel(null);
    getSelection().removeAllRanges();
    const p = await createPage({ kind: 'thought', body: s.text });
    await addLink(p.id, c.pageId, 'grew from', { toQuote: s.text });
    const r = rectOf(c), at = toWorld(s.x, s.y);
    const [n] = addCards([{ pageId: p.id, x: r.x + r.w + 90, y: at.y - 30 }], true);
    setSelected([n.id]);
  }
  function passageCard(s) {
    const c = desk.cards.find(x => x.id === s.cardId);
    if (!c) return;
    setTextSel(null);
    getSelection().removeAllRanges();
    const r = rectOf(c), at = toWorld(s.x, s.y);
    const [n] = addCards([{ pageId: c.pageId, quote: s.text, x: r.x + r.w + 90, y: at.y - 30 }], true);
    setSelected([n.id]);
  }

  // Text selected inside a card: offer to lift, connect or pull it out.
  function onTextUp(e, c) {
    const s = getSelection(), text = s.toString().trim();
    const r = canvas.current.getBoundingClientRect();
    if (connecting) {
      if (connecting.cardId !== c.id || text) { connectTo(c, text.length > 1 ? text : null); s.removeAllRanges(); }
      return;
    }
    if (text.length > 1) setTextSel({ cardId: c.id, text, x: e.clientX - r.left, y: e.clientY - r.top });
    else setTextSel(null);
  }

  // ---- dragging cards (selected cards move together) ----
  function grab(e, c) {
    if (e.button !== 0) return;
    setTextSel(null);
    if (connecting) { e.preventDefault(); connectTo(c); return; }
    if (e.shiftKey || e.metaKey) { setSelected(s => (s.includes(c.id) ? s.filter(x => x !== c.id) : [...s, c.id])); return; }
    e.preventDefault();
    getSelection().removeAllRanges();
    const ids = selected.includes(c.id) ? selected : [c.id];
    if (!selected.includes(c.id)) setSelected([c.id]);
    e.currentTarget.setPointerCapture(e.pointerId);
    setPanning('drag');
    const orig = {};
    for (const id of ids) { const k = desk.cards.find(x => x.id === id); if (k) orig[id] = xy(k); }
    drag.current = { ids, sx: e.clientX, sy: e.clientY, orig, moved: false };
  }
  // Drag a group by its frame or its folded stack: every card in it moves.
  function grabGroup(e, g) {
    if (e.button !== 0 || e.target.closest('input, button')) return;
    e.preventDefault(); e.stopPropagation();
    getSelection().removeAllRanges();
    setTextSel(null);
    canvas.current.setPointerCapture(e.pointerId);
    setPanning('drag');
    const orig = {};
    for (const c of desk.cards) if (g.members.includes(c.id)) orig[c.id] = xy(c);
    drag.current = { ids: Object.keys(orig), sx: e.clientX, sy: e.clientY, orig, moved: false };
  }
  function move(e) {
    const p = pan.current;
    if (p?.box) {
      const r = canvas.current.getBoundingClientRect();
      setMarquee({ x0: p.sx, y0: p.sy, x1: e.clientX - r.left, y1: e.clientY - r.top });
      return;
    }
    if (p) {
      const dx = e.clientX - p.sx, dy = e.clientY - p.sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) { p.moved = true; setPanning(true); }
      if (p.moved) setView(o => ({ ...(o || { z: 1 }), x: p.ox + dx, y: p.oy + dy }));
      return;
    }
    const rs = resize.current;
    if (rs) {
      setLive(l => ({ ...l, [rs.id]: { w: Math.max(170, Math.round(rs.w + (e.clientX - rs.sx) / z)), h: rs.gist ? null : Math.max(90, Math.round(rs.h + (e.clientY - rs.sy) / z)) } }));
      return;
    }
    const d = drag.current; if (!d) return;
    const dx = (e.clientX - d.sx) / z, dy = (e.clientY - d.sy) / z;
    if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
    setPos(() => { const n = {}; for (const id of d.ids) n[id] = { x: d.orig[id].x + dx, y: d.orig[id].y + dy }; return n; });
  }
  function resizeStart(e, c) {
    e.stopPropagation(); e.preventDefault();
    canvas.current.setPointerCapture(e.pointerId);
    const s = size(c);
    resize.current = { id: c.id, sx: e.clientX, sy: e.clientY, w: s.w, h: s.h, gist: levelOf(c) === 'gist' || !!c.img };
  }
  function drop() {
    const p = pan.current;
    if (p?.box) {
      pan.current = null;
      if (marquee) {
        const a = toWorld(Math.min(marquee.x0, marquee.x1), Math.min(marquee.y0, marquee.y1));
        const b = toWorld(Math.max(marquee.x0, marquee.x1), Math.max(marquee.y0, marquee.y1));
        const hit = desk.cards.filter(c => { if (hiddenBy(c.id)) return false; const r = rectOf(c); return r.x < b.x && r.x + r.w > a.x && r.y < b.y && r.y + r.h > a.y; }).map(c => c.id);
        setSelected(s => [...new Set([...s, ...hit])]);
      }
      setMarquee(null);
      return;
    }
    if (p) { pan.current = null; setPanning(false); if (!p.moved) { setSelected([]); setEdgeMenu(null); setTextSel(null); setConnecting(null); } return; }
    const rs = resize.current;
    if (rs) {
      resize.current = null;
      const s = live[rs.id];
      if (s) commit({ cards: desk.cards.map(c => (c.id === rs.id ? { ...c, w: s.w, h: rs.gist ? c.h : s.h } : c)) })
        .then(() => setLive(l => { const n = { ...l }; delete n[rs.id]; return n; }));
      return;
    }
    const d = drag.current; drag.current = null;
    setPanning(false);
    if (!d || !d.moved) { setPos({}); return; }
    const moved = { ...pos };
    commit({ cards: desk.cards.map(c => (moved[c.id] ? { ...c, x: Math.round(moved[c.id].x), y: Math.round(moved[c.id].y) } : c)) })
      .then(() => setPos({}));
  }
  function onDblBackground(e) {
    if (!onBackground(e.target)) return;
    const r = canvas.current.getBoundingClientRect();
    const at = toWorld(e.clientX - r.left, e.clientY - r.top);
    newNote({ x: Math.round(at.x - 40), y: Math.round(at.y - 20) });
  }

  // ---- Tidy: lay the desk out by groups and connections ----
  // Each group (or loose card) is a block. Blocks that connect are laid out left to right,
  // one column per step along the connections; unconnected cards line up underneath.
  const needFit = useRef(false);
  useEffect(() => { if (needFit.current) { needFit.current = false; requestAnimationFrame(fit); } });
  function tidy() {
    const d = deskRef.current, cards = d.cards;
    if (!cards.length) return;
    const H_GAP = 120, V_GAP = 60, IN_GAP = 36, PAD = { l: 18, t: 46, r: 18, b: 18 };
    const blocks = [], blockOf = new Map();
    for (const g of d.groups) {
      const ms = cards.filter(c => g.members.includes(c.id));
      if (!ms.length) continue;
      const b = { key: 'g' + g.id, g, ms };
      blocks.push(b); ms.forEach(c => blockOf.set(c.id, b));
    }
    for (const c of cards) if (!blockOf.has(c.id)) { const b = { key: c.id, ms: [c] }; blocks.push(b); blockOf.set(c.id, b); }

    // Which cards connect, as the desk draws them.
    const adj = new Map(cards.map(c => [c.id, new Set()]));
    for (const l of links) {
      const a = cardFor(l.from, l.fromQuote), b = cardFor(l.to, l.toQuote);
      if (a && b && a.id !== b.id) { adj.get(a.id).add(b.id); adj.get(b.id).add(a.id); }
    }
    const age = c => pageById(c.pageId)?.created || 0;

    // Inside each block: connected cards next to each other, oldest first, in a small grid.
    for (const b of blocks) {
      if (b.g?.folded) {
        const x0 = Math.min(...b.ms.map(c => c.x)), y0 = Math.min(...b.ms.map(c => c.y));
        b.w = 280; b.h = stackH(b.g); b.pad = { l: 0, t: 0, r: 0, b: 0 };
        b.place = new Map(b.ms.map(c => [c.id, { x: c.x - x0, y: c.y - y0 }]));
        continue;
      }
      const ids = new Set(b.ms.map(c => c.id)), order = [], seen = new Set();
      for (const start of [...b.ms].sort((x, y) => age(x) - age(y))) {
        if (seen.has(start.id)) continue;
        const q = [start]; seen.add(start.id);
        while (q.length) {
          const c = q.shift(); order.push(c);
          for (const n of [...adj.get(c.id)].filter(id => ids.has(id) && !seen.has(id)).map(id => b.ms.find(m => m.id === id)).sort((x, y) => age(x) - age(y))) { seen.add(n.id); q.push(n); }
        }
      }
      const n = order.length, cols = n <= 3 ? n : n <= 4 ? 2 : 3;
      const colW = Array(cols).fill(0), rowH = [];
      order.forEach((c, i) => { const s = size(c), col = i % cols, row = Math.floor(i / cols); colW[col] = Math.max(colW[col], s.w); rowH[row] = Math.max(rowH[row] || 0, s.h); });
      const cx = colW.map((_, i) => colW.slice(0, i).reduce((a, w) => a + w + IN_GAP, 0));
      const ry = rowH.map((_, i) => rowH.slice(0, i).reduce((a, h) => a + h + IN_GAP, 0));
      b.pad = b.g ? PAD : { l: 0, t: 0, r: 0, b: 0 };
      b.place = new Map(order.map((c, i) => [c.id, { x: b.pad.l + cx[i % cols], y: b.pad.t + ry[Math.floor(i / cols)] }]));
      b.w = b.pad.l + colW.reduce((a, w) => a + w, 0) + IN_GAP * (cols - 1) + b.pad.r;
      b.h = b.pad.t + rowH.reduce((a, h) => a + h, 0) + IN_GAP * (rowH.length - 1) + b.pad.b;
    }

    // How blocks connect to each other.
    const badj = new Map(blocks.map(b => [b, new Map()]));
    for (const [cid, ns] of adj) for (const nid of ns) {
      const a = blockOf.get(cid), b = blockOf.get(nid);
      if (a !== b) badj.get(a).set(b, (badj.get(a).get(b) || 0) + 1);
    }
    const bAge = b => Math.min(...b.ms.map(age));
    const done = new Set(), comps = [], loose = [];
    for (const b of [...blocks].sort((x, y) => badj.get(y).size - badj.get(x).size || bAge(x) - bAge(y))) {
      if (done.has(b)) continue;
      if (!badj.get(b).size) { done.add(b); loose.push(b); continue; }
      // Columns by steps from the most connected block.
      const layer = new Map([[b, 0]]), q = [b]; done.add(b);
      while (q.length) {
        const x = q.shift();
        for (const y of [...badj.get(x).keys()].sort((p, r) => bAge(p) - bAge(r))) if (!layer.has(y)) { layer.set(y, layer.get(x) + 1); done.add(y); q.push(y); }
      }
      const cols = [];
      for (const [x, l] of layer) (cols[l] ||= []).push(x);
      // Order each column by where its neighbours sit in the column before (fewer crossings).
      for (let i = 1; i < cols.length; i++) {
        const prev = new Map(cols[i - 1].map((x, k) => [x, k]));
        const bary = x => { const ks = [...badj.get(x).keys()].filter(y => prev.has(y)).map(y => prev.get(y)); return ks.length ? ks.reduce((a, k) => a + k, 0) / ks.length : 0; };
        cols[i].sort((p, r) => bary(p) - bary(r));
      }
      comps.push(cols);
    }

    // Place everything, starting where the desk's cards start now.
    const x0 = Math.min(...cards.map(c => c.x)), y0 = Math.min(...cards.map(c => c.y));
    const origin = new Map();
    let y = y0, widest = 0;
    for (const cols of comps) {
      const colH = cols.map(col => col.reduce((a, b) => a + b.h, 0) + V_GAP * (col.length - 1));
      const H = Math.max(...colH);
      let x = x0;
      cols.forEach((col, i) => {
        const w = Math.max(...col.map(b => b.w));
        let cy = y + (H - colH[i]) / 2;
        for (const b of col) { origin.set(b, { x: x + (w - b.w) / 2, y: cy }); cy += b.h + V_GAP; }
        x += w + H_GAP;
      });
      widest = Math.max(widest, x - H_GAP - x0);
      y += H + V_GAP * 2;
    }
    // Unconnected blocks: rows underneath, oldest first.
    const rowMax = Math.max(widest, 1500);
    let lx = x0, rowH = 0;
    for (const b of loose.sort((p, r) => bAge(p) - bAge(r))) {
      if (lx > x0 && lx + b.w - x0 > rowMax) { lx = x0; y += rowH + V_GAP; rowH = 0; }
      origin.set(b, { x: lx, y });
      lx += b.w + V_GAP; rowH = Math.max(rowH, b.h);
    }

    const pos = new Map();
    for (const b of blocks) { const o = origin.get(b); for (const c of b.ms) { const p = b.place.get(c.id); pos.set(c.id, { x: Math.round(o.x + p.x), y: Math.round(o.y + p.y) }); } }
    needFit.current = true;
    commit({ cards: cards.map(c => ({ ...c, ...pos.get(c.id) })) });
    toast(`Tidied · ${MOD}Z puts it back`);
  }

  // ---- keys ----
  useEffect(() => {
    const onKey = e => {
      if (typingIn(document.activeElement) || document.querySelector('.dialog')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); setSelected(deskRef.current.cards.map(c => c.id)); return; }
      if (mod) return;
      if (e.key === 'Backspace' || e.key === 'Delete') { if (selected.length) { e.preventDefault(); removeCards(selected); } return; }
      if (e.key === 'Escape') { setSelected([]); setConnecting(null); setTextSel(null); setEdgeMenu(null); setKeysOpen(false); return; }
      if (e.key === 'Enter' && selected.length === 1) {
        const c = deskRef.current.cards.find(x => x.id === selected[0]);
        if (c && !c.quote && !c.img) { e.preventDefault(); setEditing(c.id); }
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'n') { e.preventDefault(); newNote(); }
      else if (k === 'g' && selected.length > 1) groupSelected();
      else if (k === 'c' && selected.length === 1 && !deskRef.current.cards.find(x => x.id === selected[0])?.img) setConnecting({ cardId: selected[0], quote: null });
      else if (k === 'f') fit();
      else if (k === 't') tidy();
      else if (k === '1') { const el = canvas.current; zoomAt(1 / z, el.clientWidth / 2, el.clientHeight / 2); }
      else if (k === '=' || k === '+') zoomCenter(1.25);
      else if (k === '-') zoomCenter(1 / 1.25);
      else if (k === '?') setKeysOpen(o => !o);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const results = pages.filter(p => matches(p, q.trim())).slice(0, 60);
  const onDesk = new Set(desk.cards.map(c => c.pageId));
  const panelCard = panel ? desk.cards.find(c => c.id === panel.cardId) : null;
  const anyOpen = desk.groups.some(g => !g.folded);
  let grid = 24 * z;
  while (grid < 16) grid *= 2;
  const faded = (a, b) => reach && !(reach.has(a.pageId) && reach.has(b.pageId));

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
      <div class="desk-bar-right">
        ${selected.length > 1 ? html`<span class="quiet small-t">${selected.length} selected</span>
          <button class="chip on" onClick=${groupSelected}>Group</button>
          <button class="chip" onClick=${() => removeCards(selected)}>Remove</button>` : null}
        <div class="seg" role="group" aria-label="How much each card shows">
          ${DENSITIES.map(([k, label]) => html`<button class=${density === k ? 'on' : ''} aria-pressed=${density === k}
            onClick=${() => commit({ density: k, cards: desk.cards.map(c => ({ ...c, lvl: null })) })}>${label}</button>`)}
        </div>
        <button class="ghost-btn" title="Lay out cards by group and connection (T)" onClick=${tidy}><${Icon} d=${['M4 5h7v6H4z', 'M14 5h6v4h-6z', 'M14 13h6v6h-6z', 'M4 15h7v4H4z']} size=${16} />Tidy</button>
        ${desk.groups.length ? html`<button class="ghost-btn" onClick=${() => commit({ groups: desk.groups.map(g => ({ ...g, folded: anyOpen })) })}>${anyOpen ? 'Fold groups' : 'Unfold groups'}</button>` : null}
        <label class="ghost-btn file-btn" title="Put pictures on the desk (or paste or drop them)"><input type="file" accept="image/*" multiple
          onChange=${async e => { await addPictures(await picturesFrom(e.target)); e.target.value = ''; }} /><${Icon} d=${ICONS.image} size=${16} />Picture</label>
        <button class="primary small" onClick=${() => newNote()} title="New note (N)"><${Icon} d=${ICONS.plus} size=${16} />Write</button>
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
          <span class="meta"><${KindDot} kind=${p.kind} size=${7} />${kindInfo(p.kind).label} · ${when(p.created)}</span>
          <span class="writing small clamp3">${gist(p, 300)}</span>
          ${onDesk.has(p.id) ? html`<span class="quiet small-t italic">On this desk</span>` : html`<button class="chip" onClick=${() => { const c = addCard(p.id); setSelected([c.id]); }}>Add to desk</button>`}
        </div>`)}
        ${!pages.length ? html`<p class="quiet">Nothing written yet. Keep a few thoughts in Write, then gather them here.</p>` : null}
      </aside>` : null}

      <div class=${'canvas' + (panning ? ' panning' : '') + (panning === 'drag' ? ' dragging' : '') + (connecting ? ' connecting' : '')} ref=${canvas}
        onPointerDown=${panStart} onPointerMove=${move} onPointerUp=${drop} onPointerCancel=${drop} onWheel=${onWheel} onDblClick=${onDblBackground} onDragOver=${e => e.preventDefault()} onDrop=${onDropFiles}
        style=${`background-size:${grid}px ${grid}px;background-position:${v.x}px ${v.y}px`}>
        <div class="surface" style=${`transform:translate(${v.x}px,${v.y}px) scale(${z})`}>
          ${desk.groups.filter(g => !g.folded && boxes[g.id]).map(g => { const b = boxes[g.id]; return html`
            <div class="frame" onPointerDown=${e => grabGroup(e, g)} title="Drag to move the whole group" style=${`left:${b.x - 18}px;top:${b.y - 46}px;width:${b.x2 - b.x + 36}px;height:${b.y2 - b.y + 64}px;opacity:${reach ? 0.4 : 1}`}>
              <div class="frame-head">
                <label class="sr" for=${'g' + g.id}>Group name</label>
                <input id=${'g' + g.id} class="frame-name" placeholder="Name this group" value=${g.name} onChange=${e => setGroup(g, { name: e.target.value })} />
                <button class="icon-btn small" aria-label="Fold group" onClick=${() => setGroup(g, { folded: true })}><${Icon} d=${ICONS.up} size=${14} /></button>
                <button class="icon-btn small" aria-label="Ungroup" onClick=${() => commit({ groups: desk.groups.filter(x => x.id !== g.id) })}><${Icon} d=${ICONS.close} size=${14} /></button>
              </div>
            </div>`; })}

          <svg class="edges" width="1" height="1" aria-hidden="true">
            ${edges.map(({ l, a, b, p, q: qq, pa, pb }) => html`<g opacity=${faded(a, b) ? 0.1 : 1}>
              <line x1=${p[0]} y1=${p[1]} x2=${qq[0]} y2=${qq[1]} class=${'edge' + (l.rel === 'contradicts' ? ' tense' : '')} />
              ${pa ? html`<circle cx=${p[0]} cy=${p[1]} r="4" class="edge-end" />` : null}
              ${pb ? html`<circle cx=${qq[0]} cy=${qq[1]} r="4" class="edge-end" />` : null}
            </g>`)}
          </svg>
          ${edges.map(({ l, a, b, p, q: qq }) => html`<button class=${'edge-label' + (l.rel === 'contradicts' ? ' tense' : '')}
            style=${`left:${(p[0] + qq[0]) / 2}px;top:${(p[1] + qq[1]) / 2}px;opacity:${faded(a, b) ? 0.1 : 1}`}
            aria-label=${'Change link: ' + l.rel} onPointerDown=${e => e.stopPropagation()} onClick=${() => setEdgeMenu({ id: l.id, x: (p[0] + qq[0]) / 2, y: (p[1] + qq[1]) / 2 })}>${l.rel}</button>`)}

          ${edgeMenu ? (() => { const l = links.find(x => x.id === edgeMenu.id); if (!l) return null; return html`
            <div class="edge-menu rise" style=${`left:${edgeMenu.x}px;top:${edgeMenu.y + 18}px`} role="menu" onPointerDown=${e => e.stopPropagation()}>
              ${RELS.map(r => html`<button role="menuitem" class=${l.rel === r ? 'on' : ''} onClick=${() => { updateLink(l.id, { rel: r }); setEdgeMenu(null); }}>${r}</button>`)}
              <button role="menuitem" class="danger" onClick=${() => { deleteLink(l.id); setEdgeMenu(null); }}>Remove link</button>
            </div>`; })() : null}

          ${desk.groups.filter(g => g.folded && boxes[g.id]).map(g => { const b = boxes[g.id]; return html`
            <div class="stack" onPointerDown=${e => grabGroup(e, g)} style=${`left:${b.x}px;top:${b.y}px`}>
              <div class="stack-head"><span>${g.name || 'Untitled group'} <span class="quiet">· ${b.ms.length}</span></span>
                <button class="icon-btn small" aria-label="Unfold group" onClick=${() => setGroup(g, { folded: false })}><${Icon} d=${ICONS.down} size=${14} /></button></div>
              ${b.ms.map(c => html`<div class="stack-row">${c.img ? html`<${Icon} d=${ICONS.image} size=${12} />Picture` : html`<${KindDot} kind=${pageById(c.pageId)?.kind} size=${6} />${c.quote ? gist({ body: c.quote }, 34) : gist(pageById(c.pageId), 34)}`}</div>`)}
            </div>`; })}

          ${desk.cards.filter(c => !hiddenBy(c.id) && c.img).map(c => html`<div key=${c.id} ref=${refFor(c.id)}
            class=${'card pic-card' + (selected.includes(c.id) ? ' selected' : '') + (connecting && connecting.cardId !== c.id ? ' target' : '')}
            style=${`left:${xy(c).x}px;top:${xy(c).y}px;width:${live[c.id]?.w || c.w || 260}px`} onPointerDown=${e => grab(e, c)}>
            <${Img} id=${c.img} cls="pic" plain />
            <div class="card-resize" title="Drag to resize. Double-click to reset." onPointerDown=${e => resizeStart(e, c)} onDblClick=${e => { e.stopPropagation(); patchCard(c, { w: null, h: null }); }} aria-hidden="true"></div>
          </div>`)}
          ${desk.cards.filter(c => !hiddenBy(c.id) && !c.img).map(c => html`<${Card} key=${c.id} c=${c} page=${pageById(c.pageId)} links=${links}
            level=${levelOf(c)} at=${xy(c)} refFn=${refFor(c.id)} dim=${dimmed(c)} selected=${selected.includes(c.id)}
            focused=${panel?.cardId === c.id} target=${connecting && connecting.cardId !== c.id} editing=${editing === c.id}
            density=${density} w=${live[c.id]?.w || c.w} h=${live[c.id]?.h || c.h}
            onGrab=${e => grab(e, c)} onLevel=${lvl => patchCard(c, { lvl })} onRemove=${() => removeCards([c.id])}
            onPage=${() => setPanel({ type: 'page', cardId: c.id })} onFollow=${() => { setDepth(1); setPanel({ type: 'thread', cardId: c.id }); setTray(false); }}
            onConnect=${() => setConnecting({ cardId: c.id, quote: null })} onWhole=${() => patchCard(c, { whole: !(c.whole ?? true) })}
            onEdit=${on => setEditing(on ? c.id : null)} onTextUp=${e => onTextUp(e, c)} onMark=${key => expand(c, key)}
            onResize=${e => resizeStart(e, c)} onResetSize=${() => patchCard(c, { w: null, h: null })} />`)}

          ${!desk.cards.length ? html`<div class="surface-empty"><p class="writing">An empty desk.</p>
            <p class="quiet">Double-click anywhere to write a note here, or use Gather to bring pages in. On any page, select some text and choose “Take passage to a desk”.</p></div>` : null}
        </div>

        ${marquee ? html`<div class="marquee" style=${`left:${Math.min(marquee.x0, marquee.x1)}px;top:${Math.min(marquee.y0, marquee.y1)}px;width:${Math.abs(marquee.x1 - marquee.x0)}px;height:${Math.abs(marquee.y1 - marquee.y0)}px`}></div>` : null}

        ${connecting ? html`<div class="desk-float connect-hint rise" onPointerDown=${e => e.stopPropagation()}>
          ${connecting.quote ? html`Connecting “${connecting.quote.length > 40 ? connecting.quote.slice(0, 38) + '…' : connecting.quote}”.` : 'Connecting.'}
          Click a card, or select a passage in one.
          <button class="chip" onClick=${() => setConnecting(null)}>Cancel</button></div>` : null}

        ${textSel && !connecting ? html`<div class="desk-float sel-pop rise" style=${`left:${textSel.x}px;top:${textSel.y + 14}px`} onPointerDown=${e => e.stopPropagation()} onMouseDown=${e => e.preventDefault()}>
          <button class="chip on" onClick=${() => liftText(textSel)} title="Make this passage its own thought, connected back to here">Lift out</button>
          <button class="chip" onClick=${() => { setConnecting({ cardId: textSel.cardId, quote: textSel.text }); setTextSel(null); }}>Connect…</button>
          <button class="chip" onClick=${() => passageCard(textSel)} title="Place this passage on the desk as its own card">Passage card</button>
        </div>` : null}

        <div class="zoom-ctl" role="group" aria-label="Zoom" onPointerDown=${e => e.stopPropagation()} onDblClick=${e => e.stopPropagation()}>
          <button class="icon-btn small" aria-label="Undo" title=${`Undo (${MOD}Z)`} disabled=${!past.current.length} onClick=${undo}><${Icon} d=${['M9 14L4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3']} size=${16} /></button>
          <span class="tb-sep"></span>
          <button class="icon-btn small" aria-label="Zoom out" onClick=${() => zoomCenter(1 / 1.25)}><${Icon} d="M6 12h12" size=${16} /></button>
          <button class="zoom-pct" title="Back to 100% (1)" onClick=${() => { const el = canvas.current; zoomAt(1 / z, el.clientWidth / 2, el.clientHeight / 2); }}>${Math.round(z * 100)}%</button>
          <button class="icon-btn small" aria-label="Zoom in" onClick=${() => zoomCenter(1.25)}><${Icon} d=${ICONS.plus} size=${16} /></button>
          <button class="ghost-btn small-t" title="Fit everything in view (F)" onClick=${fit}>Fit</button>
          <button class="icon-btn small" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" onClick=${() => setKeysOpen(!keysOpen)}>?</button>
        </div>
        ${keysOpen ? html`<div class="keys rise" onPointerDown=${e => e.stopPropagation()}>
          <div class="eyebrow">On the desk</div>
          <dl>
            <dt>Double-click the desk</dt><dd>New note there</dd>
            <dt>N</dt><dd>New note</dd>
            <dt>Click · Shift-click</dt><dd>Select · add to selection</dd>
            <dt>Shift-drag the desk</dt><dd>Select an area</dd>
            <dt>${MOD}A</dt><dd>Select everything</dd>
            <dt>Backspace</dt><dd>Remove selected cards from the desk</dd>
            <dt>${MOD}Z · ${MOD}⇧Z</dt><dd>Undo · redo</dd>
            <dt>Enter</dt><dd>Write in the selected note</dd>
            <dt>C</dt><dd>Connect the selected card</dd>
            <dt>G</dt><dd>Group the selected cards</dd>
            <dt>Select text in a card</dt><dd>Lift it out, connect it, or make it a card</dd>
            <dt>Click a highlighted passage</dt><dd>Lay out what it breaks into</dd>
            <dt>T</dt><dd>Tidy the layout</dd>
            <dt>F · 1 · + · −</dt><dd>Fit · 100% · zoom in · out</dd>
            <dt>Esc</dt><dd>Clear selection, cancel</dd>
          </dl>
        </div>` : null}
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

// Formatted page text with its connected passages highlighted.
function MdView({ md, quotes, cls, onMark, onDblClick, onMouseUp, reveal }) {
  const el = useRef();
  const key = md + '|' + JSON.stringify(quotes);
  useLayoutEffect(() => {
    el.current.innerHTML = mdToHtml(md); highlight(el.current, quotes);
    const m = reveal && el.current.querySelector('mark.self');
    if (m && el.current.scrollHeight > el.current.clientHeight) el.current.scrollTop = Math.max(0, m.offsetTop - el.current.offsetTop - 40);
  }, [key]);
  return html`<div ref=${el} class=${cls} onDblClick=${onDblClick} onMouseUp=${onMouseUp}
    onClick=${e => { const m = e.target.closest?.('mark.hl[data-q]'); if (m && getSelection().isCollapsed) { e.stopPropagation(); onMark(m.dataset.q); } }}></div>`;
}

function Card({ c, page, links, level, at, refFn, dim, selected, focused, target, editing, density, w, h, onGrab, onLevel, onRemove, onPage, onFollow, onConnect, onWhole, onEdit, onTextUp, onMark, onResize, onResetSize }) {
  const save = useMemo(() => debounce((pid, b) => updatePage(pid, { body: b }), 400), []);
  if (!page) return null;
  const sized = h && level !== 'gist';
  const passages = passagesOf(page.id, links);
  const label = c.quote ? 'Passage · ' + gist(page, 28) : kindInfo(page.kind).label + ' · ' + when(page.created);
  const cls = 'card' + (dim ? ' dim' : '') + (selected ? ' selected' : '') + (focused ? ' focused' : '') + (level === 'gist' ? ' gist' : '') + (sized ? ' sized' : '') + (target ? ' target' : '');
  const style = `left:${at.x}px;top:${at.y}px;width:${w || WIDTH[level]}px` + (sized ? `;height:${h}px` : '');
  const toggle = () => onLevel(level === 'full' ? (density === 'full' ? 'gist' : density) : 'full');
  const quotes = passages.map(p => ({ text: p.text, key: p.key, title: 'Breaks into ' + p.others.length + (p.others.length === 1 ? ' thought' : ' thoughts') + ' · click to lay out' }));
  const n = passages.reduce((s, p) => s + p.others.length, 0);
  const whole = c.whole ?? true; // the whole page is the default, like a live snapshot

  let body;
  const textCls = 'card-text writing md' + (whole ? ' whole' : ' short');
  if (editing && !c.quote) {
    body = html`<${Editor} className="card-edit writing" docKey=${c.id} value=${page.body || ''} placeholder="Write what you see…" autofocus
      onChange=${md => save(page.id, md)} onBlur=${() => onEdit(false)}
      onKeyDown=${e => { if (e.key === 'Escape') { e.preventDefault(); e.currentTarget.blur(); } }} />`;
  } else if (c.quote && !whole) {
    body = html`<div class=${'card-text writing quote' + (level === 'compact' ? ' clamp3' : '')} onMouseUp=${onTextUp}>${c.quote}</div>`;
  } else if (c.quote && whole) {
    body = html`<${MdView} md=${page.body || ''} cls=${textCls} onMark=${onMark} onMouseUp=${onTextUp} reveal
      quotes=${[{ text: c.quote, cls: 'self' }, ...quotes.filter(x => x.key !== quoteKeyOf(c.quote))]} />`;
  } else if (!page.body) {
    body = html`<div class="card-text writing" onDblClick=${() => onEdit(true)}><span class="quiet">Empty. Double-click to write.</span></div>`;
  } else if (level === 'compact' && !whole) {
    body = html`<div class="card-text writing clamp3" onDblClick=${() => onEdit(true)} onMouseUp=${onTextUp}>${excerpt(page.body, 400)}</div>`;
  } else {
    body = html`<${MdView} md=${page.body} cls=${textCls} quotes=${quotes} onMark=${onMark} onDblClick=${() => onEdit(true)} onMouseUp=${onTextUp} />`;
  }

  return html`<div class=${cls} style=${style} ref=${refFn}>
    ${level === 'gist' ? html`<div class="card-handle" onPointerDown=${onGrab}>
        <${KindDot} kind=${page.kind} size=${7} />
        <span class="card-gist writing">${c.quote ? gist({ body: c.quote }, 40) : gist(page, 40)}</span>
        <button class="icon-btn small" aria-label="Open card" onPointerDown=${e => e.stopPropagation()} onClick=${toggle}><${Icon} d=${ICONS.down} size=${14} /></button>
      </div>` : html`
      <div class="card-handle" onPointerDown=${onGrab} title="Drag to move. Click to select, Shift-click to add.">
        <${KindDot} kind=${page.kind} size=${7} /><span class="card-src">${label}</span>
        ${n ? html`<span class="card-n" title=${n + ' connected passage' + (n === 1 ? '' : 's')}>${n}</span>` : null}
        <button class="icon-btn small" aria-label=${level === 'full' ? 'Fold card' : 'Open card'} onPointerDown=${e => e.stopPropagation()} onClick=${toggle}>
          <${Icon} d=${level === 'full' ? ICONS.up : ICONS.down} size=${14} /></button>
      </div>
      ${body}
      ${level === 'full' && !editing && page.attachments?.length ? html`<div class="card-pics">${page.attachments.map(f => html`<${Img} key=${f} id=${f} cls="pic small" plain />`)}</div>` : null}
      ${level === 'full' && page.refs?.length ? html`<${LinkChips} urls=${page.refs} small />` : null}
      ${level === 'full' ? html`<div class="card-foot" onPointerDown=${e => e.stopPropagation()}>
        <button onClick=${onPage} title="See where this lives">Page</button>
        <button onClick=${onFollow}>Follow</button>
        <button onClick=${onConnect} title="Connect (C)">Connect</button>
        <button onClick=${onWhole} title=${whole ? (c.quote ? 'Show only the passage' : 'Show the start only') : 'Show the whole page'}>${whole ? (c.quote ? 'Passage only' : 'Shorter') : 'Whole page'}</button>
        <button onClick=${onRemove} aria-label="Remove from desk" title="Remove from desk (Backspace)"><${Icon} d=${ICONS.close} size=${14} /></button>
      </div>` : null}`}
    <div class="card-resize" title="Drag to resize. Double-click to reset." onPointerDown=${onResize} onDblClick=${e => { e.stopPropagation(); onResetSize(); }} aria-hidden="true"></div>
  </div>`;
}
const quoteKeyOf = quoteKey;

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
    <div class="panel-title writing">${kindInfo(page.kind).label} · ${when(page.created)}</div>
    <div class="source">
      <div class="source-text writing md" ref=${el => { if (el) { el.innerHTML = mdToHtml(body); if (c.quote) highlight(el, [{ text: c.quote, cls: 'self' }]); } }}></div>
      ${notes.length ? html`<div class="margin"><div class="eyebrow">Margin</div>
        ${notes.map(n => html`<a href=${'#/page/' + n.other.id}><span class="accent italic">${n.rel}</span><br /><span class="writing">${gist(n.other, 40)}</span></a>`)}</div>` : null}
    </div>
    ${c.quote && !found ? html`<p class="quiet small-t">The passage was edited on its page since it was placed here.</p>` : null}
    <a class="ghost-btn" href=${'#/page/' + page.id}>Open the page</a>`;
}
