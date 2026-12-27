// Light and air for the main picture and the picture cards: a highlight that follows the pointer, dust in the light,
// and short loops that play while their card is on the screen. All of it is decoration: nothing here with reduced motion or saved data.
import { h } from '../js/util.js';
import { picturesHidden } from '../js/state.js';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || picturesHidden();

/** The card under the pointer gets --mx and --my from -1 to 1; app.css moves the picture and the highlight with them */
export function followPointer() {
  if (!matchMedia('(hover: hover)').matches) return;
  let last = null;
  document.addEventListener('pointermove', (e) => {
    const el = calm() ? null : e.target.closest?.('[data-lit]');
    if (last && last !== el) { last.style.removeProperty('--mx'); last.style.removeProperty('--my'); }
    last = el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
    el.style.setProperty('--my', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
  }, { passive: true });
}

/** A few specks drifting up through the picture; it draws only while it can be seen and ends with the page */
export function dust(n = 26) {
  const c = h('canvas.dust', { 'aria-hidden': 'true' });
  if (calm()) return c;
  const g = c.getContext('2d'), specks = Array.from({ length: n }, (_, k) => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.7, v: 0.006 + Math.random() * 0.014, p: k * 1.7 }));
  let seen = false, before = 0;
  const draw = (t) => {
    if (!c.isConnected || !seen) return;
    const w = c.width, hh = c.height, dt = Math.min(0.1, (t - before) / 1000); before = t;
    g.clearRect(0, 0, w, hh);
    for (const s of specks) {
      s.y -= s.v * dt; if (s.y < -0.02) { s.y = 1.02; s.x = Math.random(); }
      g.globalAlpha = 0.18 + 0.32 * (0.5 + 0.5 * Math.sin(t / 1400 + s.p));
      g.fillStyle = '#FFF3DA'; g.beginPath(); g.arc((s.x + Math.sin(t / 5200 + s.p) * 0.012) * w, s.y * hh, s.r, 0, 7); g.fill();
    }
    requestAnimationFrame(draw);
  };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !seen) { seen = true; c.width = c.clientWidth; c.height = c.clientHeight; before = performance.now(); requestAnimationFrame(draw); }
    seen = e.isIntersecting;
  }).observe(c);
  return c;
}

/** The still, and its loop on top of it while the card is on the screen */
export function livePicture(set) {
  const box = h('span.ph.live', {}, h('img', { src: set.still, alt: '', decoding: 'async', style: { objectPosition: set.focus || '50% 30%' } }));
  if (calm()) return box;
  let v;
  new IntersectionObserver(([e], o) => {
    if (!box.isConnected && v) { v.pause(); o.disconnect(); return; }
    if (!e.isIntersecting) { v?.pause(); return; }
    if (!v) {
      v = h('video', { playsinline: true, loop: true, tabindex: '-1', 'aria-hidden': 'true', disablepictureinpicture: true, style: { objectPosition: set.focus || '50% 30%' } });
      v.muted = true; v.src = set.listen;
      v.addEventListener('playing', () => v.classList.add('on'));
      box.append(v);
    }
    v.play().catch(() => {});
  }, { threshold: 0.4 }).observe(box);
  return box;
}
