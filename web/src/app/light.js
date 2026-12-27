// Light for the pictures: a highlight that follows the pointer, and
// short loops that play while they are on the screen. All of it is decoration: nothing here with reduced motion or saved data.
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
