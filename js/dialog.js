// monopaque's own confirm and notice boxes.
// The desktop app's web view has no window.confirm/alert, so everything asks through here.
import { useEffect, useRef, useState } from 'preact/hooks';
import { html } from './util.js';

let show = null;
const queue = [];

function open(d) {
  return new Promise(resolve => {
    queue.push({ ...d, resolve });
    if (show) show(queue[0]);
  });
}

// ask('Delete this page?', { yes: 'Delete', danger: true }) -> Promise<boolean>
export const ask = (text, { yes = 'OK', no = 'Cancel', danger = false, detail = '' } = {}) =>
  open({ text, detail, yes, no, danger });

// tell('That file could not be read.') -> Promise<void>
export const tell = (text, detail = '') => open({ text, detail, yes: 'OK', no: null });

export function DialogHost() {
  const [d, setD] = useState(null);
  const yesBtn = useRef();
  useEffect(() => { show = setD; if (queue.length) setD(queue[0]); return () => { show = null; }; }, []);
  useEffect(() => { if (d) yesBtn.current?.focus(); }, [d]);
  if (!d) return null;
  const done = v => {
    queue.shift();
    d.resolve(d.no === null ? undefined : v);
    setD(queue[0] || null);
  };
  return html`<div class="overlay dialog-wrap" onKeyDown=${e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } }}>
    <div class="scrim" onClick=${() => done(false)}></div>
    <div class="dialog rise" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t">
      <p id="dlg-t" class="dialog-text">${d.text}</p>
      ${d.detail ? html`<p class="quiet dialog-detail">${d.detail}</p>` : null}
      <div class="dialog-btns">
        ${d.no !== null ? html`<button class="ghost-btn boxed" onClick=${() => done(false)}>${d.no}</button>` : null}
        <button ref=${yesBtn} class=${'primary' + (d.danger ? ' danger-fill' : '')} onClick=${() => done(true)}>${d.yes}</button>
      </div>
    </div>
  </div>`;
}
