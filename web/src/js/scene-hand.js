// The first thing a visitor does in India: day 1, scene 2, the officer asks for the passport and you hand it over.
// Shown once, on the first visit. The passport can be thrown at the officer; the button beside it does the same.
import { h, store } from './util.js';
import { buzz, clamp, drag, reduced, spring } from './physics.js';

/** The passport itself, the same object at the desk (js/start.js) and in the scene */
export const passportBook = () => h('div.passport', { 'aria-hidden': 'true' }, h('div.pass-front', {}, h('span', { lang: 'hi' }, 'पासपोर्ट'), h('i'), h('span', {}, 'Passport')));

/** How many lines of the scene were already heard at the desk; the scene takes the number once and goes on from there */
let atDesk = null;
export const leaveDesk = (scene, lines) => { atDesk = { scene, lines }; };
export const heardAtDesk = (scene) => { const n = atDesk?.scene === scene ? atDesk.lines : 0; atDesk = null; return n; };

/** The line after which the passport is wanted, or -1: only in d01s2, only while it has not been handed over yet */
export function handLine(scene) {
  if (scene.id !== 'd01s2' || store.get('handed', false)) return -1;
  const i = scene.lines.findIndex((l, k) => /पासपोर्ट/.test(l.hi) && scene.lines[k + 1] && scene.lines[k + 1].role !== l.role);
  return i;
}

/**
 * o: { host (the passport lies on it), target() -> element of the officer, onDone() }.
 * Returns { panel (message and button for the dock), destroy }.
 */
export function handOver({ host, target, onDone }) {
  let done = false, timer = 0;
  const book = passportBook();
  let size = 1, x = 0, y = 0;
  const scale = spring(1, (s) => { size = s; paint(); }, { eps: 0.002 });
  const paint = () => { book.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${(-7 + clamp(x * 0.05, -14, 14)).toFixed(2)}deg) scale(${size.toFixed(3)})`; };
  const give = (v = { x: 0, y: -500 }) => {
    if (done) return;
    done = true;
    store.set('handed', true);
    buzz(10);
    if (reduced()) { finish(); return; }
    const a = book.getBoundingClientRect(), b = target().getBoundingClientRect();
    scale.to(0.3, { z: 1, r: 0.45 });
    d.to({ x: x + b.left + b.width / 2 - a.left - a.width / 2, y: y + b.top + b.height / 2 - a.top - a.height / 2 }, v, { z: 0.86, r: 0.5 });
    timer = setTimeout(finish, 620);
  };
  const finish = () => { destroy(); onDone(); };
  const d = drag(book, { axis: 'xy', decel: 0.99, spring: { z: 0.8, r: 0.4 }, render: (a, b) => { x = a; y = b; paint(); },
    snap: () => ({ x: 0, y: 0 }), onEnd: (_, v) => { if (v.y < -260 || y < -110) give(v); } });
  const btn = h('button.btn.hot.large', { type: 'button', onclick: () => give() }, 'Hand it over');
  const panel = h('div.panel-in.hand-panel', { role: 'group', 'aria-label': 'Hand over your passport' }, h('p.msg', {}, 'The officer wants your passport. Throw it over, or press the button.'), h('div.turn-acts', {}, btn));
  host.append(book);
  paint();
  if (!reduced()) { y = 260; paint(); d.set({ x: 0, y: 260 }); d.to({ x: 0, y: 0 }, {}, { z: 0.7, r: 0.5 }); }
  const destroy = () => { clearTimeout(timer); d.destroy(); scale.stop(); book.remove(); panel.remove(); };
  return { panel, focus: () => btn.focus({ preventScroll: true }), destroy };
}
