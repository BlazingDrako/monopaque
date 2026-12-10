// Everything you write lives in this browser's IndexedDB. Nothing is sent anywhere.
import { useEffect, useState } from 'preact/hooks';
import { uid } from './util.js';

const DB_NAME = 'monopaque';
const STORES = ['pages', 'links', 'desks', 'files'];
let db;
let state = { ready: false, pages: [], links: [], desks: [] };
const subs = new Set();

function req(r) {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}

function open() {
  const r = indexedDB.open(DB_NAME, 1);
  r.onupgradeneeded = () => {
    const d = r.result;
    for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
  };
  return req(r);
}

const tx = (store, mode = 'readonly') => db.transaction(store, mode).objectStore(store);
const put = (store, obj) => req(tx(store, 'readwrite').put(obj));
const del = (store, id) => req(tx(store, 'readwrite').delete(id));
const all = store => req(tx(store).getAll());

function emit(patch) {
  state = { ...state, ...patch };
  subs.forEach(fn => fn(state));
}

export async function init() {
  db = await open();
  const [pages, links, desks] = await Promise.all([all('pages'), all('links'), all('desks')]);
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
  await put('pages', page);
  return page;
}

export async function updatePage(id, patch) {
  let page;
  const pages = state.pages.map(p => (p.id === id ? (page = { ...p, ...patch, updated: Date.now() }) : p));
  if (!page) return;
  if (page.kind === 'belief' && page.conf == null) { page.conf = 50; page.history = [{ at: Date.now(), conf: 50, why: 'Marked as a belief.' }]; }
  emit({ pages });
  await put('pages', page);
  return page;
}

export async function deletePage(id) {
  const page = pageById(id);
  const links = state.links.filter(l => l.from === id || l.to === id);
  const desks = state.desks.map(d => {
    const cards = d.cards.filter(c => c.pageId === id).map(c => c.id);
    if (!cards.length) return d;
    return { ...d, cards: d.cards.filter(c => c.pageId !== id), groups: d.groups.map(g => ({ ...g, members: g.members.filter(m => !cards.includes(m)) })) };
  });
  emit({ pages: state.pages.filter(p => p.id !== id), links: state.links.filter(l => !links.includes(l)), desks });
  await del('pages', id);
  for (const l of links) await del('links', l.id);
  for (const d of desks) await put('desks', d);
  for (const f of page?.attachments || []) await del('files', f);
}

// ---- links ----
export async function addLink(from, to, rel = 'relates to', extra = {}) {
  if (from === to) return;
  const link = { id: uid(), from, to, rel, created: Date.now(), ...extra };
  emit({ links: [...state.links, link] });
  await put('links', link);
  return link;
}

export async function updateLink(id, patch) {
  let link;
  emit({ links: state.links.map(l => (l.id === id ? (link = { ...l, ...patch }) : l)) });
  if (link) await put('links', link);
}

export async function deleteLink(id) {
  emit({ links: state.links.filter(l => l.id !== id) });
  await del('links', id);
}

// ---- desks ----
export async function createDesk(name = '') {
  const desk = { id: uid(), name, cards: [], groups: [], density: 'full', created: Date.now(), updated: Date.now() };
  emit({ desks: [...state.desks, desk] });
  await put('desks', desk);
  return desk;
}

export async function saveDesk(desk) {
  const d = { ...desk, updated: Date.now() };
  emit({ desks: state.desks.map(x => (x.id === d.id ? d : x)) });
  await put('desks', d);
}

export async function deleteDesk(id) {
  emit({ desks: state.desks.filter(d => d.id !== id) });
  await del('desks', id);
}

// ---- files (pictures) ----
const urlCache = new Map();
export async function saveFile(blob) {
  const file = { id: uid(), type: blob.type, blob, created: Date.now() };
  await put('files', file);
  return file.id;
}
export async function fileURL(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const f = await req(tx('files').get(id));
  if (!f) return null;
  const u = URL.createObjectURL(f.blob);
  urlCache.set(id, u);
  return u;
}
export async function deleteFile(id) { await del('files', id); }

// ---- backup ----
const toDataURL = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });

export async function exportAll() {
  const files = await all('files');
  const out = { app: 'monopaque', version: 1, exported: new Date().toISOString(), pages: state.pages, links: state.links, desks: state.desks, files: [] };
  for (const f of files) out.files.push({ id: f.id, type: f.type, created: f.created, data: await toDataURL(f.blob) });
  return out;
}

export async function importAll(data) {
  if (!data || data.app !== 'monopaque') throw new Error('This is not a monopaque backup.');
  for (const p of data.pages || []) await put('pages', p);
  for (const l of data.links || []) await put('links', l);
  for (const d of data.desks || []) await put('desks', d);
  for (const f of data.files || []) {
    const blob = await (await fetch(f.data)).blob();
    await put('files', { id: f.id, type: f.type, created: f.created, blob });
  }
  await init();
}

export async function eraseAll() {
  for (const s of STORES) await req(tx(s, 'readwrite').clear());
  urlCache.clear();
  emit({ pages: [], links: [], desks: [] });
}
