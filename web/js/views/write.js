// Write: open the notebook and write. Nothing else is asked of you.
import { useEffect, useRef, useState } from 'preact/hooks';
import { html, gist, when, longDate } from '../util.js';
import { createPage, useStore, deleteFile } from '../store.js';
import { useSettings, setSetting } from '../settings.js';
import { Editor, Toolbar } from './editor.js';
import { toast } from '../toast.js';
import { KindDot, Img, picturesFrom, LinkChips, LinkAdder } from './common.js';
import { KindPicker } from '../kinds.js';

const DRAFT = 'monopaque.draft';
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

export function Write() {
  const { pages } = useStore();
  const s = useSettings();
  const saved = JSON.parse(localStorage.getItem(DRAFT) || '{}');
  const [body, setBody] = useState(saved.body || '');
  const [kind, setKind] = useState(saved.kind || null);
  const [pics, setPics] = useState(saved.pics || []);
  const [refs, setRefs] = useState(saved.refs || []);
  const [doc, setDoc] = useState(1);
  const ed = useRef();

  useEffect(() => { localStorage.setItem(DRAFT, JSON.stringify({ body, kind, pics, refs })); }, [body, kind, pics, refs]);

  async function keep() {
    const text = body.trim();
    if (!text && !pics.length && !refs.length) return;
    const k = kind || (text.length > 400 || text.includes('\n\n') ? 'thread' : 'spark');
    await createPage({ kind: k, body: text, attachments: pics, refs });
    setBody(''); setKind(null); setPics([]); setRefs([]); setDoc(d => d + 1);
    toast('Kept');
  }

  function onKey(e) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); keep(); }
  }

  async function onPictures(dt) {
    const ids = await picturesFrom(dt);
    if (ids.length) setPics(p => [...p, ...ids]);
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
        ${s.toolbar ? html`<${Toolbar} target=${ed} />` : null}
        <${Editor} id="jot" docKey=${doc} value=${body} placeholder="Start writing" autofocus editorRef=${ed}
          onChange=${setBody} onKeyDown=${onKey} onPictures=${onPictures} />
        ${pics.length ? html`<div class="imgs">${pics.map(id => html`<${Img} key=${id} id=${id} onRemove=${() => { setPics(pics.filter(x => x !== id)); deleteFile(id); }} />`)}</div>` : null}
        <${LinkChips} urls=${refs} onRemove=${u => setRefs(refs.filter(x => x !== u))} />
        <div class="write-foot">
          <${KindPicker} value=${kind} onChange=${setKind} optional label="Kind" />
          <div class="write-actions">
            <button class=${'ghost-btn' + (s.toolbar ? ' on' : '')} aria-pressed=${s.toolbar} title="Show or hide formatting"
              onClick=${() => setSetting({ toolbar: !s.toolbar })}><span class="aa-ico">Aa</span>Format</button>
            <label class="ghost-btn file-btn" title="Add a picture">
              <input type="file" accept="image/*" multiple onChange=${pick} />Picture</label>
            <${LinkAdder} onAdd=${u => setRefs(r => (r.includes(u) ? r : [...r, u]))} />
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
