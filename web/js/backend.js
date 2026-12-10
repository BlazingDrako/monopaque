// Where the notebook is kept.
// - In the desktop app: a folder of plain files ("monopaque notebook" in Documents), via the Rust shell.
// - On the website: IndexedDB in this browser.
// Both offer the same small interface, so the rest of the app doesn't care which it runs on.

export const isApp = !!(window.__TAURI__ && window.__TAURI__.core);

// ---------------- desktop: files on disk ----------------

const invoke = (cmd, args) => window.__TAURI__.core.invoke(cmd, args);

const pad = n => String(n).padStart(2, '0');
function pagePath(p) {
  const d = new Date(p.created);
  return `pages/${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${p.id}.md`;
}

// A page file: a small header of `key: JSON value` lines (valid YAML), then the text.
const META = ['id', 'kind', 'title', 'created', 'updated', 'conf', 'history', 'attachments', 'refs'];
function toMarkdown(p) {
  const head = META.filter(k => p[k] != null && !(Array.isArray(p[k]) && !p[k].length)).map(k => {
    const v = k === 'created' || k === 'updated' ? new Date(p[k]).toISOString() : p[k];
    return `${k}: ${JSON.stringify(v)}`;
  });
  return `---\n${head.join('\n')}\n---\n${p.body || ''}`;
}
function fromMarkdown(text) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const p = { body: m[2], attachments: [] };
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    const k = line.slice(0, i).trim(), raw = line.slice(i + 1).trim();
    let v; try { v = JSON.parse(raw); } catch { v = raw.replace(/^["']|["']$/g, ''); }
    p[k] = v;
  }
  for (const k of ['created', 'updated']) p[k] = typeof p[k] === 'number' ? p[k] : Date.parse(p[k]) || Date.now();
  if (!p.id) return null;
  return p;
}

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/heic': 'heic', 'image/svg+xml': 'svg' };
const TYPE = Object.fromEntries(Object.entries(EXT).map(([t, e]) => [e, t]));

function fsBackend() {
  const files = new Map(); // attachment id -> file name
  let links = [];
  let root = '';
  const writeLinks = () => invoke('nb_write_text', { rel: 'links.json', text: JSON.stringify(links, null, 1) });
  return {
    kind: 'files',
    get root() { return root; },
    async load() {
      const r = await invoke('nb_load');
      root = r.root;
      for (const name of r.attachments) files.set(name.replace(/\.[^.]+$/, ''), name);
      links = r.links ? JSON.parse(r.links) : [];
      return {
        pages: r.pages.map(fromMarkdown).filter(Boolean),
        links,
        desks: r.desks.map(t => { try { return JSON.parse(t); } catch { return null; } }).filter(Boolean),
      };
    },
    putPage: p => invoke('nb_write_text', { rel: pagePath(p), text: toMarkdown(p) }),
    delPage: p => invoke('nb_delete', { rel: pagePath(p) }),
    putLink: l => { links = links.filter(x => x.id !== l.id).concat(l); return writeLinks(); },
    delLink: id => { links = links.filter(x => x.id !== id); return writeLinks(); },
    putDesk: d => invoke('nb_write_text', { rel: `desks/${d.id}.json`, text: JSON.stringify(d, null, 1) }),
    delDesk: id => invoke('nb_delete', { rel: `desks/${id}.json` }),
    async putFile(id, blob) {
      const name = `${id}.${EXT[blob.type] || 'bin'}`;
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      await invoke('nb_write_bytes', { rel: `attachments/${name}`, base64: btoa(bin) });
      files.set(id, name);
    },
    async getFile(id) {
      const name = files.get(id);
      if (!name) return null;
      const bytes = await invoke('nb_read_bytes', { rel: `attachments/${name}` });
      return new Blob([bytes], { type: TYPE[name.split('.').pop()] || 'application/octet-stream' });
    },
    async allFiles() {
      const out = [];
      for (const id of files.keys()) { const blob = await this.getFile(id); if (blob) out.push({ id, type: blob.type, blob }); }
      return out;
    },
    async delFile(id) { const name = files.get(id); if (name) { await invoke('nb_delete', { rel: `attachments/${name}` }); files.delete(id); } },
    async clear() { await invoke('nb_erase'); files.clear(); links = []; },
    reveal: () => invoke('nb_reveal'),
  };
}

// ---------------- website: IndexedDB ----------------

function idbBackend() {
  const STORES = ['pages', 'links', 'desks', 'files'];
  let db;
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = (s, mode = 'readonly') => db.transaction(s, mode).objectStore(s);
  const put = (s, o) => req(tx(s, 'readwrite').put(o));
  const del = (s, id) => req(tx(s, 'readwrite').delete(id));
  const all = s => req(tx(s).getAll());
  return {
    kind: 'browser',
    root: '',
    async load() {
      const r = indexedDB.open('monopaque', 1);
      r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
      db = await req(r);
      const [pages, links, desks] = await Promise.all([all('pages'), all('links'), all('desks')]);
      return { pages, links, desks };
    },
    putPage: p => put('pages', p),
    delPage: p => del('pages', p.id),
    putLink: l => put('links', l),
    delLink: id => del('links', id),
    putDesk: d => put('desks', d),
    delDesk: id => del('desks', id),
    putFile: (id, blob) => put('files', { id, type: blob.type, blob, created: Date.now() }),
    getFile: async id => (await req(tx('files').get(id)))?.blob || null,
    allFiles: () => all('files'),
    delFile: id => del('files', id),
    async clear() { for (const s of STORES) await req(tx(s, 'readwrite').clear()); },
    reveal: null,
  };
}

export const backend = isApp ? fsBackend() : idbBackend();

// The app's web view can't open new windows: send web links to the user's browser instead.
export function openLink(url) {
  if (isApp) return invoke('open_url', { url });
  window.open(url, '_blank', 'noopener,noreferrer');
}
if (isApp) {
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (/^(https?:|mailto:)/i.test(href)) { e.preventDefault(); openLink(href); }
  }, true);
}
