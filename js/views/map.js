// Map: your whole notebook as a constellation. Connected thoughts pull together.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, gist, navigate } from '../util.js';
import { kindInfo } from '../kinds.js';
import { useStore } from '../store.js';

const W = 1600, H = 1000;

function layout(pages, links) {
  const ids = pages.map(p => p.id);
  const idx = Object.fromEntries(ids.map((id, i) => [id, i]));
  // Stable start positions on a spiral, so the map doesn't jump around between visits.
  const n = pages.length;
  const pos = pages.map((p, i) => {
    const a = i * 2.39996, r = 60 + 28 * Math.sqrt(i);
    return { x: W / 2 + Math.cos(a) * r, y: H / 2 + Math.sin(a) * r, vx: 0, vy: 0 };
  });
  const edges = links.map(l => [idx[l.from], idx[l.to]]).filter(([a, b]) => a != null && b != null);
  const k = Math.sqrt((W * H) / Math.max(n, 1)) * 0.5;
  for (let it = 0; it < 260; it++) {
    const t = 1 - it / 260;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = pos[i].x - pos[j].x, dy = pos[i].y - pos[j].y;
        const d2 = dx * dx + dy * dy + 0.01, f = (k * k) / d2;
        pos[i].vx += dx * f * 0.02; pos[i].vy += dy * f * 0.02; pos[j].vx -= dx * f * 0.02; pos[j].vy -= dy * f * 0.02;
      }
    }
    for (const [a, b] of edges) {
      const dx = pos[b].x - pos[a].x, dy = pos[b].y - pos[a].y, d = Math.sqrt(dx * dx + dy * dy) + 0.01;
      const f = (d - k * 0.9) * 0.02;
      pos[a].vx += (dx / d) * f * d * 0.05; pos[a].vy += (dy / d) * f * d * 0.05;
      pos[b].vx -= (dx / d) * f * d * 0.05; pos[b].vy -= (dy / d) * f * d * 0.05;
    }
    for (const p of pos) {
      p.vx += (W / 2 - p.x) * 0.02; p.vy += (H / 2 - p.y) * 0.02;
      const sp = Math.min(30 * t + 1, Math.sqrt(p.vx * p.vx + p.vy * p.vy));
      const m = Math.sqrt(p.vx * p.vx + p.vy * p.vy) || 1;
      p.x += (p.vx / m) * sp; p.y += (p.vy / m) * sp;
      p.x = Math.max(80, Math.min(W - 80, p.x)); p.y = Math.max(50, Math.min(H - 50, p.y));
      p.vx *= 0.5; p.vy *= 0.5;
    }
  }
  return Object.fromEntries(ids.map((id, i) => [id, pos[i]]));
}

export function MapView() {
  const { pages, links } = useStore();
  const key = pages.map(p => p.id).join() + '|' + links.map(l => l.from + l.to).join();
  const pos = useMemo(() => layout(pages, links), [key]);
  const fit = useMemo(() => {
    const ps = Object.values(pos);
    if (!ps.length) return { x: 0, y: 0, w: W, h: H };
    const xs = ps.map(p => p.x), ys = ps.map(p => p.y);
    const x = Math.min(...xs) - 140, y = Math.min(...ys) - 80;
    return { x, y, w: Math.max(700, Math.max(...xs) + 140 - x), h: Math.max(440, Math.max(...ys) + 100 - y) };
  }, [pos]);
  const [view, setView] = useState(fit);
  useEffect(() => setView(fit), [fit]);
  const [hover, setHover] = useState(null);
  const drag = useRef(null);
  const svg = useRef();
  const degree = id => links.filter(l => l.from === id || l.to === id).length;
  const near = hover ? new Set(links.flatMap(l => (l.from === hover ? [l.to] : l.to === hover ? [l.from] : [])).concat(hover)) : null;

  function onWheel(e) {
    e.preventDefault();
    const r = svg.current.getBoundingClientRect();
    const mx = view.x + ((e.clientX - r.left) / r.width) * view.w, my = view.y + ((e.clientY - r.top) / r.height) * view.h;
    const f = Math.exp(e.deltaY * 0.0015), w = Math.max(300, Math.min(W * 2, view.w * f)), h = (w / view.w) * view.h;
    setView({ x: mx - ((mx - view.x) / view.w) * w, y: my - ((my - view.y) / view.h) * h, w, h });
  }
  function down(e) { drag.current = { sx: e.clientX, sy: e.clientY, v: view, moved: false }; }
  function move(e) {
    const d = drag.current; if (!d) return;
    const r = svg.current.getBoundingClientRect();
    const dx = ((e.clientX - d.sx) / r.width) * d.v.w, dy = ((e.clientY - d.sy) / r.height) * d.v.h;
    if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 3) d.moved = true;
    setView({ ...d.v, x: d.v.x - dx, y: d.v.y - dy });
  }
  function up() { setTimeout(() => { drag.current = null; }, 0); }
  const open = id => { if (!drag.current?.moved) navigate('page/' + id); };

  if (!pages.length) return html`<main class="scroll"><div class="page-col narrow-col"><p class="empty">The map draws itself as you write and connect thoughts.</p></div></main>`;

  return html`<main class="map-wrap">
    <div class="map-bar">
      <span class="quiet">${pages.length} thoughts · ${links.length} connections · scroll to zoom, drag to move</span>
      <span class="legend"><span class="lg-line"></span>connected <span class="lg-line dashed"></span>in tension</span>
    </div>
    <svg ref=${svg} class="map" viewBox=${`${view.x} ${view.y} ${view.w} ${view.h}`} onWheel=${onWheel}
      onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerLeave=${up} role="img" aria-label="Map of your thoughts">
      ${links.map(l => {
        const a = pos[l.from], b = pos[l.to]; if (!a || !b) return null;
        const lit = !near || (near.has(l.from) && near.has(l.to));
        return html`<line x1=${a.x} y1=${a.y} x2=${b.x} y2=${b.y} class=${'edge' + (l.rel === 'contradicts' ? ' tense' : '')} opacity=${lit ? 1 : 0.12} />`;
      })}
      ${pages.map(p => {
        const q = pos[p.id], r = 6 + Math.min(degree(p.id), 8) * 2.2, lit = !near || near.has(p.id);
        return html`<g class="node" transform=${`translate(${q.x},${q.y})`} opacity=${lit ? 1 : 0.2}
          onPointerEnter=${() => setHover(p.id)} onPointerLeave=${() => setHover(null)} onClick=${() => open(p.id)}
          tabindex="0" role="link" aria-label=${gist(p, 80)} onKeyDown=${e => e.key === 'Enter' && navigate('page/' + p.id)}>
          <circle r=${r + 6} class="halo" />
          <circle r=${r} fill=${kindInfo(p.kind).dot} />
          <text y=${r + 18} text-anchor="middle">${gist(p, 30)}</text>
        </g>`;
      })}
    </svg>
  </main>`;
}
