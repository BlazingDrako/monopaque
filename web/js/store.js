// Everything you write stays on this device: plain files in the desktop app, IndexedDB on the website.
// Nothing is sent anywhere.
import { useEffect, useState } from 'preact/hooks';
import { uid } from './util.js';
import { backend } from './backend.js';
export { backend };

let state = { ready: false, pages: [], links: [], desks: [] };
const subs = new Set();

function emit(patch) {
  state = { ...state, ...patch };
  subs.forEach(fn => fn(state));
}

export async function init() {
  const { pages, links, desks } = await backend.load();
  pages.sort((a, b) => b.created - a.created);
  emit({ ready: true, pages, links, desks });
}

export const getState = () => state;

export function useStore() {
  const [s, set] = useState(state);
  useEffect(() => { subs.add(set); set(state); return () => subs.delete(set); }, []);
  return s;
}

export const pageById = id => state.pages.find(p => p.id === id);

// ---- pages ----
export async function createPage(fields) {
  const now = Date.now();
  const page = { id: uid(), kind: 'spark', body: '', attachments: [], created: now, updated: now, ...fields };
  if (page.kind === 'belief' && page.conf == null) { page.conf = 50; page.history = [{ at: now, conf: 50, why: 'First written down.' }]; }
  emit({ pages: [page, ...state.pages].sort((a, b) => b.created - a.created) });
  await backend.putPage(page);
  return page;
}

export async function updatePage(id, patch) {
  let page;
  const pages = state.pages.map(p => (p.id === id ? (page = { ...p, ...patch, updated: Date.now() }) : p));
  if (!page) return;
  if (page.kind === 'belief' && page.conf == null) { page.conf = 50; page.history = [{ at: Date.now(), conf: 50, why: 'Marked as a belief.' }]; }
  emit({ pages });
  await backend.putPage(page);
  return page;
}

// With { undoable: true } the pictures are kept a little longer, so restorePage can bring it all back.
const pendingFiles = new Map();
export async function deletePage(id, { undoable = false } = {}) {
  const page = pageById(id);
  const links = state.links.filter(l => l.from === id || l.to === id);
  const changed = [], removed = [];
  const desks = state.desks.map(d => {
    const cards = d.cards.filter(c => c.pageId === id).map(c => c.id);
    if (!cards.length) return d;
    removed.push({ deskId: d.id, cards: d.cards.filter(c => c.pageId === id), groups: d.groups.map(g => ({ id: g.id, members: g.members.filter(m => cards.includes(m)) })) });
    const nd = { ...d, cards: d.cards.filter(c => c.pageId !== id), groups: d.groups.map(g => ({ ...g, members: g.members.filter(m => !cards.includes(m)) })) };
    changed.push(nd);
    return nd;
  });
  emit({ pages: state.pages.filter(p => p.id !== id), links: state.links.filter(l => !links.includes(l)), desks });
  if (page) await backend.delPage(page);
  for (const l of links) await backend.delLink(l.id);
  for (const d of changed) await backend.putDesk(d);
  const files = page?.attachments || [];
  const purge = async () => { pendingFiles.delete(id); for (const f of files) await backend.delFile(f); };
  if (undoable && files.length) pendingFiles.set(id, setTimeout(purge, 15000));
  else await purge();
  return page && { page, links, removed };
}

export async function restorePage(snap) {
  if (!snap || pageById(snap.page.id)) return;
  clearTimeout(pendingFiles.get(snap.page.id));
  pendingFiles.delete(snap.page.id);
  const alive = new Set([snap.page.id, ...state.pages.map(p => p.id)]);
  const links = snap.links.filter(l => alive.has(l.from) && alive.has(l.to) && !state.links.some(x => x.id === l.id));
  const changed = [];
  const desks = state.desks.map(d => {
    const r = snap.removed.find(x => x.deskId === d.id);
    if (!r) return d;
    const nd = { ...d, cards: [...d.cards, ...r.cards.filter(c => !d.cards.some(x => x.id === c.id))],
      groups: d.groups.map(g => { const back = r.groups.find(x => x.id === g.id)?.members || []; return back.length ? { ...g, members: [...g.members, ...back] } : g; }) };
    changed.push(nd);
    return nd;
  });
  emit({ pages: [snap.page, ...state.pages].sort((a, b) => b.created - a.created), links: [...state.links, ...links], desks });
  await backend.putPage(snap.page);
  for (const l of links) await backend.putLink(l);
  for (const d of changed) await backend.putDesk(d);
}

// ---- links ----
export async function addLink(from, to, rel = 'relates to', extra = {}) {
  if (from === to) return;
  const link = { id: uid(), from, to, rel, created: Date.now(), ...extra };
  emit({ links: [...state.links, link] });
  await backend.putLink(link);
  return link;
}

export async function updateLink(id, patch) {
  let link;
  emit({ links: state.links.map(l => (l.id === id ? (link = { ...l, ...patch }) : l)) });
  if (link) await backend.putLink(link);
}

export async function deleteLink(id) {
  emit({ links: state.links.filter(l => l.id !== id) });
  await backend.delLink(id);
}

// ---- desks ----
export async function createDesk(name = '') {
  const desk = { id: uid(), name, cards: [], groups: [], density: 'full', created: Date.now(), updated: Date.now() };
  emit({ desks: [...state.desks, desk] });
  await backend.putDesk(desk);
  return desk;
}

export async function saveDesk(desk) {
  const d = { ...desk, updated: Date.now() };
  emit({ desks: state.desks.map(x => (x.id === d.id ? d : x)) });
  await backend.putDesk(d);
}

export async function deleteDesk(id) {
  emit({ desks: state.desks.filter(d => d.id !== id) });
  await backend.delDesk(id);
}

// ---- files (pictures) ----
const urlCache = new Map();
export async function saveFile(blob) {
  const id = uid();
  await backend.putFile(id, blob);
  return id;
}
export async function fileURL(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const blob = await backend.getFile(id);
  if (!blob) return null;
  const u = URL.createObjectURL(blob);
  urlCache.set(id, u);
  return u;
}
export async function deleteFile(id) { await backend.delFile(id); }

// ---- backup ----
const toDataURL = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });

export async function exportAll() {
  const files = await backend.allFiles();
  const out = { app: 'monopaque', version: 1, exported: new Date().toISOString(), pages: state.pages, links: state.links, desks: state.desks, files: [] };
  for (const f of files) out.files.push({ id: f.id, type: f.type, created: f.created, data: await toDataURL(f.blob) });
  return out;
}

export async function importAll(data) {
  if (!data || data.app !== 'monopaque') throw new Error('This is not a monopaque backup.');
  for (const p of data.pages || []) await backend.putPage(p);
  for (const l of data.links || []) await backend.putLink(l);
  for (const d of data.desks || []) await backend.putDesk(d);
  for (const f of data.files || []) {
    const bin = atob(f.data.slice(f.data.indexOf(',') + 1));
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    await backend.putFile(f.id, new Blob([bytes], { type: f.type }));
  }
  await init();
}

export async function eraseAll() {
  await backend.clear();
  urlCache.clear();
  emit({ pages: [], links: [], desks: [] });
}
