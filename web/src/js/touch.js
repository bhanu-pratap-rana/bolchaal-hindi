// Deck and rail: a pile of sheets to turn, and a strip to throw. Both always have plain equivalents:
// the caller draws previous/next buttons and wires them to .next(), .prev() or .step().
import { clamp, follow, hand, project, reduced, rubber, spring, tracker } from './physics.js';

// The browser's own picture drag would steal the gesture
addEventListener('dragstart', (e) => { if (e.target.closest?.('.deck, .rail, [data-nodragstart]')) e.preventDefault(); });
/** A drag that ends on a link or a button must not also press it */
const muteClick = (el, dragged) => el.addEventListener('click', (e) => { if (dragged()) { e.preventDefault(); e.stopPropagation(); } }, true);
const capture = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } };

/**
 * A pile of sheets. One number (pos) places them all, so any moment of any throw can be caught.
 * el gets class .deck; pages are its .page children (each takes --lift and --under for its light and shade).
 * Off-screen sheets are made inert. opt: { loop, start, peek (px a lower sheet shows), onChange(i, by) } where by is 'hand' or 'code'.
 */
export function deck(el, pages, { loop = false, onChange, start = 0, peek = 12 } = {}) {
  const n = pages.length, max = n - 1;
  let goal = start, held = false, dragged = false, W = 1, gy = 0, side = 1, p0 = 0, x0 = 0, y0 = 0, lo = 0, hi = 0, tr;
  el.classList.add('deck');
  const draw = (p) => {
    for (let i = 0; i < n; i++) {
      let d = i - p;
      if (loop) { d = ((d % n) + n) % n; if (d > n - 1) d -= n; }
      const s = pages[i].style, show = d > -1 && d < 2.6;
      s.visibility = show ? 'visible' : 'hidden';
      pages[i].toggleAttribute('data-under', d > 0.999);
      if (!show) { s.willChange = ''; continue; }
      s.zIndex = 50 - Math.ceil(d);
      if (d < 0) {
        s.transform = `translate3d(${(d * W * 1.14).toFixed(2)}px,${(gy * Math.min(1, -d * 4)).toFixed(2)}px,0) rotate(${(d * 11 * side).toFixed(3)}deg)`;
        s.setProperty('--lift', Math.min(1, -d * 5).toFixed(3)); s.setProperty('--under', 0);
      } else {
        const q = Math.min(d, 2);
        s.transform = d < 0.0005 ? '' : `translate3d(0,${(q * peek).toFixed(2)}px,0) scale(${(1 - q * 0.035).toFixed(4)})`;
        s.setProperty('--lift', 0); s.setProperty('--under', Math.min(1, d).toFixed(3));
      }
      s.willChange = pos.moving && d < 1.5 ? 'transform' : '';
    }
  };
  const lift = spring(0, (v) => { gy = v; }, { z: 0.8, r: 0.4, eps: 0.05 });
  const pos = spring(start, (v) => draw(v), { eps: 0.0008 });
  const idx = (g) => (loop ? ((g % n) + n) % n : g);
  const size = () => { W = pages[0].offsetWidth || 1; draw(pos.value); };
  const only = () => pages.forEach((p, j) => { p.inert = j !== idx(goal); });
  const settle = (g, v, o) => { const was = goal; goal = g; if (g !== was) only(); pos.to(g, { ...o, v }); if (g !== was) onChange?.(idx(g), o.by); };
  const off = follow(el, (e) => {
    if (e.target.closest('input, [data-nodrag]')) return false;
    dragged = false; held = pos.moving; W = pages[0].offsetWidth || 1;
    pos.stop(); lift.stop(); p0 = pos.value; x0 = e.clientX; y0 = e.clientY; tr = tracker(); tr.add(p0, e.timeStamp);
    // in mid-flight the finger is either on the sheet that is leaving, or already on the next one
    const f = Math.floor(p0), fr = p0 - f, box = el.getBoundingClientRect();
    if (fr < 0.02 || fr > 0.98) { lo = Math.round(p0) - 1; hi = lo + 2; } else if (e.clientX - box.left < W * (1 - fr * 1.14)) { lo = f; hi = f + 1; } else { lo = f; hi = f + 2; }
    if (!held) side = (e.clientY - box.top) / box.height > 0.62 ? -1 : 1; // take a sheet by its foot and it turns the other way
  }, (e) => {
    if (hand.holding) { held = false; return; }
    if (!held) { if (Math.abs(e.clientX - x0) < 8) return; held = true; x0 = e.clientX; y0 = e.clientY; }
    if (!dragged) { dragged = true; el.classList.add('dragging'); capture(el, e); }
    let p = p0 - (e.clientX - x0) / (W * 1.14);
    if (!loop) { if (p < 0) p = -rubber(-p * W, W) / W; if (p > max) p = max + rubber((p - max) * W, W) / W * 0.5; }
    lift.set((e.clientY - y0) * 0.5); pos.set(p); tr.add(p, e.timeStamp);
  }, (e) => {
    el.classList.remove('dragging'); setTimeout(() => { dragged = false; }, 60);
    if (!held) { if (pos.value !== goal) pos.to(goal, { z: 1, r: 0.4, v: 0 }); return; }
    held = false;
    const v = e.type === 'pointerup' ? tr.get(e.timeStamp) : 0;
    // a sheet pulled a third of the way turns, also when the finger rests before it lets go
    const far = pos.value - p0, nudge = v * far >= 0 && Math.abs(far) > 0.33 ? Math.sign(far) * 0.2 : 0;
    let g = clamp(Math.round(pos.value + nudge + project(v, 0.997)), lo, hi);
    if (!loop) g = clamp(g, 0, max);
    lift.to(0); settle(g, v, { z: Math.abs(v) > 0.6 ? 0.82 : 1, r: 0.42, by: 'hand' });
  });
  muteClick(el, () => dragged);
  const ro = new ResizeObserver(size);
  ro.observe(el);
  size(); only();
  return {
    size,
    get i() { return idx(goal); },
    get moving() { return pos.moving; },
    go(g, by = 'code') { if (!loop) g = clamp(g, 0, max); side = 1; if (g !== goal) settle(g, pos.velocity, { z: 1, r: 0.5, by }); },
    next(by) { this.go(goal + 1, by); },
    prev(by) { this.go(goal - 1, by); },
    destroy() { off(); ro.disconnect(); pos.stop(); lift.stop(); },
  };
}

/**
 * A strip with weight: el.rail > .track > cards. Glides like a thrown strip, always lands on a card, leans with its speed.
 * Pictures marked data-par drift a little against the strip. Keyboard focus brings its card into view.
 * Returns { step(±1), to(i), i, count, size, destroy }. onChange(i) after it has chosen a card to land on.
 */
export function rail(el, { onChange } = {}) {
  const tk = el.firstElementChild, kids = [...tk.children], pics = [...tk.querySelectorAll('[data-par]')];
  if (!kids.length) return { step() {}, to() {}, i: 0, count: 0, size() {}, destroy() {} };
  let min = 0, held = false, dragged = false, tr, raw = 0, x0 = 0, vw = 1, stops = [0], mid = [], wt;
  const lean = spring(0, (v) => tk.style.setProperty('--lean', `${v.toFixed(2)}deg`), { z: 0.6, r: 0.35, eps: 0.01 });
  const tilt = (vel, o = { z: 0.6, r: 0.35 }) => lean.to(clamp(vel / -420, -5, 5), o);
  const x = spring(0, (v, vel) => {
    tk.style.transform = `translate3d(${v.toFixed(2)}px,0,0)`;
    if (reduced()) return;
    pics.forEach((p, i) => { const q = (mid[i] + v) / vw; if (q > -0.6 && q < 1.6) p.style.transform = `translate3d(${((q - 0.5) * -34).toFixed(1)}px,0,0) scale(1.16)`; });
    if (!held && (lean.moving || Math.abs(vel) > 40)) tilt(vel);
  }, { eps: 0.1 });
  const near = (v) => stops.reduce((m, a) => (Math.abs(a - v) < Math.abs(m - v) ? a : m), stops[0]);
  const size = () => {
    vw = el.clientWidth || 1;
    const pad = kids[0].offsetLeft, last = kids.at(-1);
    min = Math.min(0, vw - (last.offsetLeft + last.offsetWidth + pad));
    stops = [...new Set(kids.map((k) => clamp(pad - k.offsetLeft, min, 0)))];
    mid = pics.map((p) => { const k = p.closest('.track > *'); return k.offsetLeft + k.offsetWidth / 2; });
    x.set(near(clamp(x.target, min, 0)));
  };
  const go = (g, v = 0) => {
    const D = g - x.value, w = v && Math.sign(v) === Math.sign(D) ? clamp(v / D, 3.2, 15) : 13;
    x.to(g, { k: w * w, c: 2 * w, v });
    if (Math.abs(v) < 40) lean.to(0);
    onChange?.(stops.indexOf(g));
  };
  const off = follow(el, (e) => {
    if (e.target.closest('input')) return false;
    dragged = false; held = x.moving; x.stop(); raw = x.value; x0 = e.clientX; tr = tracker(); tr.add(raw, e.timeStamp);
  }, (e) => {
    if (hand.holding) { held = false; return; }
    if (!held) { if (Math.abs(e.clientX - x0) < 8) return; held = true; x0 = e.clientX; }
    if (!dragged) { dragged = true; el.classList.add('dragging'); capture(el, e); }
    const t = raw + e.clientX - x0, k = clamp(t, min, 0), v = k + rubber(t - k, vw);
    x.set(v); tr.add(v, e.timeStamp); tilt(tr.get(e.timeStamp), { z: 0.8, r: 0.25 });
  }, (e) => {
    el.classList.remove('dragging'); setTimeout(() => { dragged = false; }, 60);
    if (!held) { if (!stops.includes(x.value)) go(near(x.value)); return; }
    held = false;
    const v = e.type === 'pointerup' ? tr.get(e.timeStamp) : 0;
    go(near(clamp(x.value + project(v, 0.9975), min, 0)), v);
  });
  muteClick(el, () => dragged);
  el.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // vertical wheel scrolls the page
    e.preventDefault(); x.set(clamp(x.value - e.deltaX, min, 0));
    clearTimeout(wt); wt = setTimeout(() => go(near(x.value)), 140);
  }, { passive: false });
  el.addEventListener('focusin', (e) => {
    el.scrollLeft = 0; // the browser scrolls a clipped box to the focused child; the strip does that itself
    if (dragged || !e.target.matches(':focus-visible')) return;
    const k = e.target.closest('.track > *');
    if (k) go(clamp(kids[0].offsetLeft - k.offsetLeft, min, 0));
  });
  size();
  const ro = new ResizeObserver(size);
  ro.observe(el);
  const at = () => stops.indexOf(near(x.target));
  return {
    size,
    get i() { return at(); },
    get count() { return stops.length; },
    step(d) { go(stops[clamp(at() + d, 0, stops.length - 1)]); },
    /** Bring card i into view; jump: true places it there without a glide */
    to(i, { jump = false } = {}) { const g = clamp(kids[0].offsetLeft - kids[clamp(i, 0, kids.length - 1)].offsetLeft, min, 0); if (jump) x.set(g); else go(g); },
    destroy() { off(); ro.disconnect(); clearTimeout(wt); x.stop(); lean.stop(); },
  };
}
