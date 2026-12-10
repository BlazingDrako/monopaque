// monopaque: a private, local-first notebook for thinking.
// Copyright (C) 2026 the monopaque authors. Licensed under the GNU GPL v3 or later; see LICENSE.
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { html, Icon, ICONS } from './util.js';
import { init, useStore } from './store.js';
import { isApp } from './backend.js';
import { applyTheme, useSettings, setSetting } from './settings.js';
import { Toast } from './toast.js';
import { DialogHost } from './dialog.js';
import { Write } from './views/write.js';
import { Stream } from './views/stream.js';
import { PageView } from './views/page.js';
import { MapView } from './views/map.js';
import { DeskView } from './views/desk.js';
import { SettingsPanel } from './views/settings.js';

function parseRoute() {
  const parts = (location.hash.replace(/^#\/?/, '') || 'write').split('/');
  return { view: parts[0] || 'write', id: parts[1] ? decodeURIComponent(parts[1]) : null };
}

function useRoute() {
  const [r, set] = useState(parseRoute());
  useEffect(() => {
    const on = () => { set(parseRoute()); window.scrollTo(0, 0); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return r;
}

const NAV = [['write', 'Write'], ['stream', 'Stream'], ['desk', 'Desk'], ['map', 'Map']];

function App() {
  const store = useStore();
  const s = useSettings();
  const route = useRoute();
  const [panel, setPanel] = useState(false);
  const active = route.view === 'page' ? 'stream' : route.view;

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') setPanel(false); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  if (!store.ready) return html`<div class="loading">monopaque</div>`;

  let view;
  if (route.view === 'stream') view = html`<${Stream} />`;
  else if (route.view === 'page') view = html`<${PageView} id=${route.id} />`;
  else if (route.view === 'map') view = html`<${MapView} />`;
  else if (route.view === 'desk') view = html`<${DeskView} id=${route.id} />`;
  else view = html`<${Write} />`;

  return html`
    <div class="app">
      <header class="top" data-tauri-drag-region>
        <a class="brand" href="#/write" aria-label="monopaque, go to Write"><span class="dot"></span>monopaque</a>
        <nav class="nav" aria-label="Views">
          ${NAV.map(([k, label]) => html`<a href=${'#/' + k} class=${active === k ? 'on' : ''} aria-current=${active === k ? 'page' : undefined}>${label}</a>`)}
        </nav>
        <div class="top-actions">
          ${route.view === 'write' ? html`
            <button class=${'pill-btn' + (s.lately ? ' on' : '')} aria-pressed=${s.lately} onClick=${() => setSetting({ lately: !s.lately })}>
              <${Icon} d=${ICONS.panel} />Lately</button>` : null}
          <button class="icon-btn" aria-label="Switch light or dark" onClick=${() => setSetting({ mode: s.mode === 'dark' ? 'light' : 'dark' })}><${Icon} d=${ICONS.moon} size=${20} /></button>
          <button class="icon-btn" aria-label="Settings" onClick=${() => setPanel(true)}><${Icon} d=${ICONS.sliders} size=${20} /></button>
        </div>
      </header>
      <div class="body">${view}</div>
      ${panel ? html`<${SettingsPanel} onClose=${() => setPanel(false)} />` : null}
      <${Toast} />
      <${DialogHost} />
    </div>`;
}

applyTheme();
init().then(() => render(html`<${App} />`, document.getElementById('app')));

// In the desktop app, web links open in your own browser instead of inside monopaque.
if (isApp) {
  document.documentElement.classList.add('app');
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (/^https?:/i.test(href)) { e.preventDefault(); window.__TAURI__.core.invoke('plugin:opener|open_url', { url: href }); }
    else if (/^blob:/i.test(href)) e.preventDefault();
  }, true);
}

if (!isApp && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
