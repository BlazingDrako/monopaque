// Settings: appearance, sound, and your data.
import { useRef } from 'preact/hooks';
import { html, Icon, ICONS } from '../util.js';
import { useSettings, setSetting, PALETTES, FACES, SIZES, WIDTHS, PAPERS, SOUNDS } from '../settings.js';
import { exportAll, importAll, eraseAll, useStore, backend } from '../store.js';
import { isApp } from '../backend.js';
import { preview } from '../sound.js';
import { toast } from '../toast.js';
import { ask, tell } from '../dialog.js';
import { loadExamples } from '../examples.js';

function Options({ label, value, options, onPick, cols = 3, render }) {
  return html`<div class="set">
    <div class="set-label">${label}</div>
    <div class="opts" style=${`grid-template-columns:repeat(${cols},minmax(0,1fr))`} role="group" aria-label=${label}>
      ${Object.entries(options).map(([k, v]) => html`<button class=${'opt' + (value === k ? ' on' : '')} aria-pressed=${value === k} onClick=${() => onPick(k)}>
        ${render ? render(k, v) : null}<span>${typeof v === 'string' ? v : v.label}</span></button>`)}
    </div></div>`;
}

export function SettingsPanel({ onClose }) {
  const s = useSettings();
  const { pages } = useStore();
  const file = useRef();

  async function doExport() {
    const data = await exportAll();
    const name = `monopaque-backup-${new Date().toISOString().slice(0, 10)}.json`;
    if (isApp) {
      try { await window.__TAURI__.core.invoke('save_backup', { name, text: JSON.stringify(data) }); toast('Backup saved to Downloads'); }
      catch (err) { tell('The backup could not be saved.', String(err)); }
      return;
    }
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function doImport(e) {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { await importAll(JSON.parse(await f.text())); toast('Backup restored'); }
    catch (err) { tell('That backup could not be restored.', err.message || 'The file could not be read.'); }
  }
  async function doErase() {
    const msg = isApp
      ? 'Everything moves into a hidden ".erased" folder inside your notebook folder, so you can still recover it by hand.'
      : 'Everything you have written in this browser will be gone. This cannot be undone, so export a backup first if you want to keep it.';
    if (!(await ask('Erase everything?', { detail: msg, yes: 'Erase', danger: true }))) return;
    await eraseAll();
    toast('Everything erased');
  }

  return html`<div class="overlay">
    <button class="scrim" aria-label="Close settings" onClick=${onClose}></button>
    <aside class="settings slide" aria-label="Settings">
      <div class="settings-head"><h2>Settings</h2>
        <button class="icon-btn" aria-label="Close" onClick=${onClose}><${Icon} d=${ICONS.close} /></button></div>

      <${Options} label="Palette" value=${s.palette} options=${PALETTES} onPick=${k => setSetting({ palette: k })}
        render=${k => { const c = PALETTES[k][s.mode]; return html`<span class="swatch" style=${`background:${c.paper};border-color:${c.strong}`}><span style=${`background:${c.accent}`}></span></span>`; }} />
      <${Options} label="Mode" value=${s.mode} options=${{ light: 'Light', dark: 'Dark' }} cols=${2} onPick=${k => setSetting({ mode: k })} />
      <${Options} label="Page width" value=${s.width} options=${WIDTHS} onPick=${k => setSetting({ width: k })} />
      <${Options} label="Paper" value=${s.paper} options=${PAPERS} onPick=${k => setSetting({ paper: k })}
        render=${k => html`<span class=${'paper-sw ' + k}></span>`} />
      <${Options} label="Writing font" value=${s.face} options=${FACES} onPick=${k => setSetting({ face: k })}
        render=${k => html`<span class="aa" style=${`font-family:${FACES[k].css}`}>Aa</span>`} />
      <${Options} label="Text size" value=${s.size} options=${SIZES} onPick=${k => setSetting({ size: k })} />
      <${Options} label="Typing sound" value=${s.sound} options=${SOUNDS} cols=${2} onPick=${k => { setSetting({ sound: k }); preview(); }} />
      ${s.sound !== 'off' ? html`<div class="set vol"><label for="vol" class="set-label">Volume</label>
        <input id="vol" type="range" min="0.05" max="1" step="0.05" value=${s.volume} onInput=${e => setSetting({ volume: +e.target.value })} onChange=${preview} /></div>` : null}

      <div class="set">
        <div class="set-label">Your data</div>
        <div class="data-btns">
          ${isApp ? html`<button class="ghost-btn boxed" onClick=${() => backend.reveal()}>Show notebook folder</button>` : null}
          <button class="ghost-btn boxed" onClick=${doExport}>Export a backup</button>
          <button class="ghost-btn boxed" onClick=${() => file.current.click()}>Restore a backup</button>
          <input ref=${file} type="file" accept="application/json,.json" class="sr" onChange=${doImport} />
          ${!pages.length ? html`<button class="ghost-btn boxed" onClick=${async () => { await loadExamples(); toast('Example thoughts added'); }}>Add example thoughts</button>` : null}
          <button class="ghost-btn boxed danger" onClick=${doErase}>Erase everything</button>
        </div>
      </div>

      <div class="privacy"><${Icon} d=${ICONS.lock} /><span>${isApp
        ? html`Your notebook is a folder of plain files on this computer${backend.root ? html`: <span class="path">${backend.root}</span>` : null}. No account, no cloud, no tracking, no reminders.`
        : 'Everything stays in this browser on this device. No account, no cloud, no tracking, no reminders. Export a backup now and then.'}</span></div>
      <p class="credits">monopaque is free software under the GNU GPL v3. Typing sounds from <a href="https://github.com/monkeytypegame/monkeytype" target="_blank" rel="noopener">Monkeytype</a>. <a href="https://github.com/BlazingDrako/monopaque" target="_blank" rel="noopener">Source code</a>.</p>
    </aside>
  </div>`;
}
