// The writing surface: looks like formatted text, saves as plain Markdown.
import { useEffect, useRef, useState } from 'preact/hooks';
import { html } from '../util.js';
import { mdToHtml, htmlToMd, highlight } from '../md.js';
import { onTypeKey } from '../sound.js';

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const mod = isMac ? '⌘' : 'Ctrl+';
const exec = (cmd, arg = null) => document.execCommand(cmd, false, arg);

// The block element the caret is in (a direct child of the editor, or a list item).
function blockAt(root) {
  const sel = getSelection();
  if (!sel.rangeCount) return null;
  let n = sel.anchorNode;
  while (n && n !== root) {
    if (n.nodeType === 1 && (n.parentNode === root || n.tagName === 'LI' || n.parentNode?.tagName === 'BLOCKQUOTE')) return n;
    n = n.parentNode;
  }
  return null;
}
function blocksInSelection(root) {
  const sel = getSelection();
  if (!sel.rangeCount) return [];
  const r = sel.getRangeAt(0);
  const all = [...root.children].filter(b => r.intersectsNode(b));
  return all.length ? all : [blockAt(root)].filter(Boolean);
}
const inList = root => !!blockAt(root)?.closest?.('li');

function indent(root, dir) {
  if (inList(root)) { exec(dir > 0 ? 'indent' : 'outdent'); return; }
  if (!blockAt(root)) exec('formatBlock', 'div');
  for (const b of blocksInSelection(root)) {
    if (b.tagName === 'BLOCKQUOTE' || /^H\d$/.test(b.tagName)) continue;
    const n = Math.max(0, Math.min(4, (+b.dataset.indent || 0) + dir));
    if (n) b.dataset.indent = n; else delete b.dataset.indent;
  }
}

function toggleBlock(root, tag) {
  const b = blockAt(root);
  const cur = b?.closest?.('h2,h3,blockquote');
  exec('formatBlock', cur && cur.tagName.toLowerCase() === tag ? 'div' : tag);
}

const TOOLS = [
  { k: 'bold', label: 'B', title: `Bold (${mod}B)`, cls: 'tb-b', run: () => exec('bold'), state: () => document.queryCommandState('bold') },
  { k: 'italic', label: 'I', title: `Italic (${mod}I)`, cls: 'tb-i', run: () => exec('italic'), state: () => document.queryCommandState('italic') },
  { k: 'underline', label: 'U', title: `Underline (${mod}U)`, cls: 'tb-u', run: () => exec('underline'), state: () => document.queryCommandState('underline') },
  { k: 'strike', label: 'S', title: 'Strikethrough', cls: 'tb-s', run: () => exec('strikeThrough'), state: () => document.queryCommandState('strikeThrough') },
  { sep: true },
  { k: 'h2', label: 'H', title: 'Heading', cls: 'tb-h', run: r => toggleBlock(r, 'h2'), state: r => !!blockAt(r)?.closest?.('h2') },
  { k: 'h3', label: 'h', title: 'Small heading', cls: 'tb-h small', run: r => toggleBlock(r, 'h3'), state: r => !!blockAt(r)?.closest?.('h3') },
  { k: 'quote', icon: 'M7 7h4v4c0 3-1.5 5-4 6M14 7h4v4c0 3-1.5 5-4 6', title: 'Quote', run: r => toggleBlock(r, 'blockquote'), state: r => !!blockAt(r)?.closest?.('blockquote') },
  { sep: true },
  { k: 'ul', icon: ['M10 7h10M10 12h10M10 17h10', 'M5 7h.01M5 12h.01M5 17h.01'], title: 'Bullet list (type "- ")', run: () => exec('insertUnorderedList'), state: () => document.queryCommandState('insertUnorderedList') },
  { k: 'ol', icon: ['M11 7h9M11 12h9M11 17h9', 'M5 5.5l1-.5v4M4.5 14.5c.5-.8 2.5-.8 2.5.5 0 1-2.5 1.5-2.5 3h2.5'], title: 'Numbered list (type "1. ")', run: () => exec('insertOrderedList'), state: () => document.queryCommandState('insertOrderedList') },
  { k: 'out', icon: ['M20 6H10M20 12h-8M20 18H10', 'M7 9l-3 3 3 3'], title: 'Indent less (Shift+Tab)', run: r => indent(r, -1) },
  { k: 'in', icon: ['M20 6H10M20 12h-8M20 18H10', 'M4 9l3 3-3 3'], title: 'Indent more (Tab)', run: r => indent(r, 1) },
  { sep: true },
  { k: 'clear', icon: ['M6 6h10l-4 12', 'M4 20L20 4'], title: 'Clear formatting', run: () => { exec('removeFormat'); exec('formatBlock', 'div'); } },
];

export function Toolbar({ target }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => { const el = target.current; if (el && el.contains(getSelection().anchorNode)) tick(n => n + 1); };
    document.addEventListener('selectionchange', f);
    return () => document.removeEventListener('selectionchange', f);
  }, []);
  const el = target.current;
  const active = t => { try { return el && el.contains(getSelection().anchorNode) && t.state?.(el); } catch { return false; } };
  return html`<div class="toolbar rise" role="toolbar" aria-label="Formatting">
    ${TOOLS.map(t => t.sep ? html`<span class="tb-sep"></span>` : html`<button type="button" class=${'tb ' + (t.cls || '') + (active(t) ? ' on' : '')}
      title=${t.title} aria-label=${t.title} aria-pressed=${!!active(t)}
      onMouseDown=${e => e.preventDefault()}
      onClick=${() => { const r = target.current; if (!r) return; if (!r.contains(getSelection().anchorNode)) r.focus(); t.run(r); r.dispatchEvent(new Event('input', { bubbles: true })); tick(n => n + 1); }}>
      ${t.icon ? html`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${[].concat(t.icon).map(d => html`<path d=${d} />`)}</svg>` : t.label}
    </button>`)}
  </div>`;
}

// Markdown shortcuts typed at the start of a line, completed by a space.
const SHORTCUTS = [
  ['-', () => exec('insertUnorderedList')], ['*', () => exec('insertUnorderedList')],
  ['1.', () => exec('insertOrderedList')], ['1)', () => exec('insertOrderedList')],
  ['#', () => exec('formatBlock', 'h2')], ['##', () => exec('formatBlock', 'h3')],
  ['>', () => exec('formatBlock', 'blockquote')],
];

/**
 * value:      Markdown, read when `docKey` changes (the editor is otherwise uncontrolled).
 * onChange:   called with Markdown as you type.
 * quotes:     [{ text, id, title }] passages to highlight.
 * onMark:     called with { id, el } when a highlight is clicked.
 */
export function Editor({ value, docKey, onChange, onKeyDown, onPictures, onBlur, placeholder, quotes, onMark, editorRef, className = '', autofocus, id }) {
  const el = useRef();
  const [empty, setEmpty] = useState(!value);
  const qKey = JSON.stringify(quotes || []);

  useEffect(() => {
    const r = el.current;
    r.innerHTML = value ? mdToHtml(value) : '';
    setEmpty(!value);
    if (quotes?.length) highlight(r, quotes);
    if (autofocus) { r.focus(); placeCaretAtEnd(r); }
  }, [docKey]);

  useEffect(() => { if (el.current && document.activeElement !== el.current) highlight(el.current, quotes || []); }, [qKey]);

  useEffect(() => { if (editorRef) editorRef.current = el.current; });

  function changed() {
    const r = el.current;
    // A lone <br> or empty block means the editor is empty.
    const md = htmlToMd(r);
    setEmpty(!md.trim() && !r.querySelector('li,img'));
    onChange?.(md);
  }

  function beforeInput(e) {
    if (e.inputType !== 'insertText' || e.data !== ' ') return;
    const r = el.current, sel = getSelection();
    if (!sel.isCollapsed) return;
    let b = blockAt(r);
    if (!b) {
      // A loose first line: only wrap it in a block when it really is a shortcut,
      // since changing the page here would swallow the space being typed.
      if (!r.contains(sel.anchorNode)) return;
      const pre = document.createRange();
      pre.selectNodeContents(r); pre.setEnd(sel.anchorNode, sel.anchorOffset);
      if (!SHORTCUTS.some(([k]) => k === pre.toString())) return;
      exec('formatBlock', 'div'); b = blockAt(r);
    }
    if (!b || b.closest('li') || /^H\d$/.test(b.tagName) || b.closest('blockquote')) return;
    // Text between the start of the block and the caret.
    const range = document.createRange();
    range.selectNodeContents(b); range.setEnd(sel.anchorNode, sel.anchorOffset);
    const before = range.toString();
    const hit = SHORTCUTS.find(([k]) => k === before);
    if (!hit) return;
    e.preventDefault();
    for (let i = 0; i < before.length; i++) exec('delete');
    hit[1]();
    changed();
  }

  function keyDown(e) {
    onTypeKey(e);
    if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); indent(el.current, e.shiftKey ? -1 : 1); changed(); return; }
    onKeyDown?.(e);
  }

  function paste(e) {
    const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
    if (files.length && onPictures) { e.preventDefault(); onPictures({ files }); return; }
    // Paste as plain text so outside styles don't come along.
    const text = e.clipboardData?.getData('text/plain');
    if (text == null) return;
    e.preventDefault();
    exec('insertText', text);
  }

  function click(e) {
    const m = e.target.closest?.('mark.hl');
    if (m && onMark && getSelection().isCollapsed) onMark({ id: m.dataset.page, el: m });
  }

  return html`<div id=${id} ref=${el} class=${'paper editor ' + className + (empty ? ' is-empty' : '')} contenteditable="true"
    role="textbox" aria-multiline="true" aria-label=${placeholder} data-placeholder=${placeholder} spellcheck="true"
    onBeforeInput=${beforeInput} onInput=${changed} onKeyDown=${keyDown} onPaste=${paste} onBlur=${onBlur} onClick=${click}
    onFocus=${() => { exec('styleWithCSS', false); exec('defaultParagraphSeparator', 'div'); }}></div>`;
}

export function placeCaretAtEnd(r) {
  const range = document.createRange();
  range.selectNodeContents(r);
  range.collapse(false);
  const sel = getSelection();
  sel.removeAllRanges(); sel.addRange(range);
}
