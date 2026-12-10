// Pages are stored as a small, friendly subset of Markdown, one block per line:
//   # Heading   ## Smaller heading   > quote   - bullet   1. numbered
//   two spaces per indent level   **bold**   *italic*   <u>underline</u>   ~~strike~~
// md -> html is for showing and editing; html -> md reads the editor back.

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function inline(text) {
  let s = esc(text);
  s = s.replace(/\\\*/g, '\u0001').replace(/\\~/g, '\u0002');
  s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  s = s.replace(/\*(.+?)\*/g, '<i>$1</i>');
  s = s.replace(/~~(.+?)~~/g, '<s>$1</s>');
  s = s.replace(/&lt;u&gt;(.+?)&lt;\/u&gt;/g, '<u>$1</u>');
  return s.replace(/\u0001/g, '*').replace(/\u0002/g, '~');
}

const LIST = /^(\s*)([-*]|\d+[.)])\s+(.*)$/;

export function mdToHtml(md) {
  const lines = (md || '').replace(/\r\n?/g, '\n').split('\n');
  let out = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (LIST.test(line)) {
      // Gather consecutive list lines and nest them by indent.
      const items = [];
      while (i < lines.length && (m = LIST.exec(lines[i]))) {
        items.push({ depth: Math.floor(m[1].replace(/\t/g, '  ').length / 2), ordered: /\d/.test(m[2]), text: m[3] });
        i++;
      }
      i--;
      out += listHtml(items);
    } else if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) {
      const n = Math.min(m[1].length + 1, 3); // # -> h2, ## -> h3: headings stay modest on lined paper
      out += `<h${n}>${inline(m[2]) || '<br>'}</h${n}>`;
    } else if (/^>\s?/.test(line)) {
      let inner = '';
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        const t = lines[i].replace(/^>\s?/, '');
        inner += `<div>${inline(t) || '<br>'}</div>`;
        i++;
      }
      i--;
      out += `<blockquote>${inner}</blockquote>`;
    } else if ((m = /^( {2,}|\t+)(.*)$/.exec(line)) && m[2]) {
      const n = Math.min(4, Math.floor(m[1].replace(/\t/g, '  ').length / 2));
      out += `<div data-indent="${n}">${inline(m[2])}</div>`;
    } else {
      out += `<div>${inline(line) || '<br>'}</div>`;
    }
  }
  return out;
}

function listHtml(items) {
  let out = '', stack = [];
  for (const it of items) {
    const tag = it.ordered ? 'ol' : 'ul';
    const depth = Math.min(it.depth, stack.length); // never jump more than one level deeper
    while (stack.length > depth + 1) out += `</li></${stack.pop()}>`;
    if (stack.length === depth + 1) {
      if (stack[depth] !== tag) { out += `</li></${stack.pop()}><${tag}>`; stack.push(tag); }
      else out += '</li>';
    } else {
      out += `<${tag}>`; stack.push(tag);
    }
    out += `<li>${inline(it.text) || '<br>'}`;
  }
  while (stack.length) out += `</li></${stack.pop()}>`;
  return out;
}

// ---------- editor DOM -> md ----------

const BLOCK = new Set(['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'PRE']);
const escMd = s => s.replace(/\*/g, '\\*').replace(/~~/g, '\\~\\~').replace(/<u>/g, '&lt;u>').replace(/\u00a0/g, ' ');

// Wrap inner text with markers, keeping surrounding spaces outside them.
function wrap(inner, a, b = a) {
  if (!inner.trim()) return inner;
  const lead = inner.match(/^\s*/)[0], trail = inner.match(/\s*$/)[0];
  return lead + a + inner.trim() + b + trail;
}

function inlineMd(node) {
  let s = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { s += escMd(n.nodeValue.replace(/\n/g, ' ')); continue; }
    if (n.nodeType !== 1) continue;
    const t = n.tagName;
    if (t === 'BR') { s += '\n'; continue; }
    if (BLOCK.has(t)) { s += '\n' + inlineMd(n) + '\n'; continue; }
    let inner = inlineMd(n);
    const st = n.style || {};
    const bold = t === 'B' || t === 'STRONG' || +st.fontWeight >= 600 || st.fontWeight === 'bold';
    const ital = t === 'I' || t === 'EM' || st.fontStyle === 'italic';
    const und = t === 'U' || /underline/.test(st.textDecoration || st.textDecorationLine || '');
    const strike = t === 'S' || t === 'STRIKE' || t === 'DEL' || /line-through/.test(st.textDecoration || st.textDecorationLine || '');
    if (strike) inner = wrap(inner, '~~');
    if (und) inner = wrap(inner, '<u>', '</u>');
    if (ital) inner = wrap(inner, '*');
    if (bold) inner = wrap(inner, '**');
    s += inner;
  }
  return s;
}

const lineOf = (prefix, text) => text.split('\n').map((t, i) => (i === 0 ? prefix : ' '.repeat(prefix.length)) + t);

function blockMd(el, out, listDepth = 0) {
  const t = el.tagName;
  if (t === 'UL' || t === 'OL') {
    let n = 1;
    for (const li of el.children) {
      if (li.tagName === 'UL' || li.tagName === 'OL') { blockMd(li, out, listDepth + 1); continue; }
      const nested = [...li.children].filter(c => c.tagName === 'UL' || c.tagName === 'OL');
      const clone = li.cloneNode(true);
      clone.querySelectorAll(':scope > ul, :scope > ol').forEach(x => x.remove());
      const text = inlineMd(clone).replace(/^\n+|\n+$/g, '');
      const marker = t === 'OL' ? `${n++}. ` : '- ';
      out.push(...lineOf('  '.repeat(listDepth) + marker, text || ''));
      for (const sub of nested) blockMd(sub, out, listDepth + 1);
    }
    return;
  }
  if (t === 'BLOCKQUOTE') {
    const inner = [];
    children(el, inner);
    for (const l of inner) out.push('> ' + l);
    return;
  }
  const text = inlineMd(el).replace(/^\n+|\n+$/g, '');
  if (/^H[1-6]$/.test(t)) { out.push((+t[1] <= 2 ? '# ' : '## ') + text.replace(/\n/g, ' ')); return; }
  const ind = Math.max(0, Math.min(4, +(el.dataset?.indent || 0)));
  if (el.querySelector && [...el.children].some(c => BLOCK.has(c.tagName))) { children(el, out); return; }
  for (const l of text.split('\n')) out.push(l ? '  '.repeat(ind) + l : '');
}

// Walk a container: block children become lines; runs of loose inline nodes form a line.
function children(root, out) {
  let run = null;
  const flush = () => { if (run) { const t = inlineMd(run).replace(/^\n+|\n+$/g, ''); out.push(...t.split('\n')); run = null; } };
  for (const n of [...root.childNodes]) {
    if (n.nodeType === 1 && BLOCK.has(n.tagName)) { flush(); blockMd(n, out); }
    else { (run ||= document.createElement('span')).appendChild(n.cloneNode(true)); }
  }
  flush();
}

export function htmlToMd(root) {
  const out = [];
  children(root, out);
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out.join('\n');
}

// ---------- plain text, for gists, search and labels ----------

export function plain(md) {
  return (md || '').split('\n').map(l => l
    .replace(/^\s*(#{1,6}\s+|>\s?|[-*]\s+|\d+[.)]\s+)/, '')
    .replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1').replace(/~~(.+?)~~/g, '$1')
    .replace(/<\/?u>/g, '').replace(/\\([*~])/g, '$1')).join('\n');
}

// ---------- highlight passages inside rendered text ----------

// Wrap each quote's first occurrence in <mark>, ignoring whitespace and line breaks when matching.
export function highlight(root, quotes) {
  root.querySelectorAll('mark.hl').forEach(m => m.replaceWith(...m.childNodes));
  root.normalize();
  const marks = [];
  for (const q of quotes) {
    const want = (q.text || '').replace(/\s+/g, '');
    if (want.length < 2) continue;
    const chars = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const v = n.nodeValue;
      for (let i = 0; i < v.length; i++) if (!/\s/.test(v[i])) chars.push([n, i, v[i]]);
    }
    const hay = chars.map(c => c[2]).join('');
    const at = hay.indexOf(want);
    if (at < 0) continue;
    // Collect the text nodes between start and end, then wrap each piece.
    const pieces = [];
    for (let k = at; k < at + want.length; k++) {
      const [node, i] = chars[k];
      const last = pieces[pieces.length - 1];
      if (last && last.node === node) last.to = i + 1; else pieces.push({ node, from: i, to: i + 1 });
    }
    for (const p of pieces.reverse()) {
      const r = document.createRange();
      r.setStart(p.node, p.from); r.setEnd(p.node, p.to);
      const m = document.createElement('mark');
      m.className = 'hl' + (q.cls ? ' ' + q.cls : '');
      if (q.id) m.dataset.page = q.id;
      if (q.key) m.dataset.q = q.key;
      if (q.title) m.title = q.title;
      r.surroundContents(m);
      marks.push(m);
    }
  }
  return marks;
}

// A short, whitespace-free key for a passage, used to match highlights to links.
export const quoteKey = t => (t || '').replace(/\s+/g, '').slice(0, 80);
