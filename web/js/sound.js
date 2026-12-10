// Typing sounds. Recordings come from Monkeytype (GPL-3.0); see CREDITS.md.
import { getSettings } from './settings.js';

const COUNTS = { nkcreams: 6, lavender: 10, tealios: 10 };
let ctx;
const packs = {};

function context() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = ctx || new AC();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function load(name) {
  if (!packs[name]) {
    const ac = context();
    packs[name] = Promise.all(
      Array.from({ length: COUNTS[name] }, (_, i) =>
        fetch(`sounds/${name}/${i + 1}.wav`).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b)))
    );
  }
  return packs[name];
}

export function click() {
  const { sound, volume } = getSettings();
  if (sound === 'off' || !COUNTS[sound]) return;
  const ac = context();
  if (!ac) return;
  load(sound).then(bufs => {
    const src = ac.createBufferSource();
    src.buffer = bufs[Math.floor(Math.random() * bufs.length)];
    const g = ac.createGain();
    g.gain.value = volume;
    src.connect(g); g.connect(ac.destination); src.start();
  }).catch(() => {});
}

// Key handler for any writing surface.
export function onTypeKey(e) {
  if (e.repeat || e.metaKey || e.ctrlKey) return;
  if (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace' || e.key === 'Tab') click();
}

export function preview() {
  for (let i = 0; i < 6; i++) setTimeout(click, i * 115);
}
