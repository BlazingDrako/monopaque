// Write: open the notebook and write. Nothing else is asked of you.
import { useEffect, useRef, useState } from 'preact/hooks';
import { html, autosize, gist, when, navigate, longDate } from '../util.js';
import { createPage, useStore, deleteFile } from '../store.js';
import { useSettings } from '../settings.js';
import { onTypeKey } from '../sound.js';
import { toast } from '../toast.js';
import { KindChips, KindDot, Img, picturesFrom } from './common.js';

const DRAFT = 'monopaque.draft';
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

export function Write() {
  const { pages } = useStore();
  const s = useSettings();
  const saved = JSON.parse(localStorage.getItem(DRAFT) || '{}');
  const [body, setBody] = useState(saved.body || '');
  const [kind, setKind] = useState(saved.kind || null);
  const [pics, setPics] = useState(saved.pics || []);
  const ta = useRef();

  useEffect(() => { localStorage.setItem(DRAFT, JSON.stringify({ body, kind, pics })); autosize(ta.current); }, [body, kind, pics]);
  useEffect(() => { ta.current?.focus(); }, []);

  async function keep() {
    const text = body.trim();
    if (!text && !pics.length) return;
    const k = kind || (text.length > 400 || text.includes('\n\n') ? 'thread' : 'spark');
    await createPage({ kind: k, body: text, attachments: pics });
    setBody(''); setKind(null); setPics([]);
    toast('Kept');
    ta.current?.focus();
  }

  function onKey(e) {
    onTypeKey(e);
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); keep(); }
  }

  async function onPaste(e) {
    const ids = await picturesFrom(e.clipboardData);
    if (ids.length) { e.preventDefault(); setPics(p => [...p, ...ids]); }
  }
  async function onDrop(e) {
    e.preventDefault();
    const ids = await picturesFrom(e.dataTransfer);
    if (ids.length) setPics(p => [...p, ...ids]);
  }
  async function pick(e) {
    const ids = await picturesFrom(e.target);
    setPics(p => [...p, ...ids]);
    e.target.value = '';
  }

  const recent = pages.slice(0, 14);

  return html`<div class="split">
    <main class="scroll">
      <div class="page-col write" onDragOver=${e => e.preventDefault()} onDrop=${onDrop}>
        <div class="dateline">${longDate(Date.now())}</div>
        <label class="sr" for="jot">Write</label>
        <textarea id="jot" ref=${ta} class="paper" placeholder="Start writing" value=${body}
          onInput=${e => { setBody(e.target.value); autosize(e.target); }} onKeyDown=${onKey} onPaste=${onPaste}></textarea>
        ${pics.length ? html`<div class="imgs">${pics.map(id => html`<${Img} key=${id} id=${id} onRemove=${() => { setPics(pics.filter(x => x !== id)); deleteFile(id); }} />`)}</div>` : null}
        <div class="write-foot">
          <${KindChips} value=${kind} onChange=${setKind} />
          <div class="write-actions">
            <label class="ghost-btn file-btn" title="Add a picture">
              <input type="file" accept="image/*" multiple onChange=${pick} />Picture</label>
            <span class="hint">${isMac ? '⌘' : 'Ctrl'} + Enter to keep</span>
            <button class="primary" onClick=${keep}>Keep</button>
          </div>
        </div>
      </div>
    </main>
    ${s.lately ? html`<aside class="side slide" aria-label="Lately">
      <div class="eyebrow">Lately</div>
      ${recent.length ? recent.map(p => html`<a class="row stack" href=${'#/page/' + p.id}>
        <span class="meta"><${KindDot} kind=${p.kind} size=${7} />${when(p.created)}</span>
        <span class="writing small">${gist(p, 140)}</span></a>`)
        : html`<p class="quiet">What you keep shows up here.</p>`}
    </aside>` : null}
  </div>`;
}
