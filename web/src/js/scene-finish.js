// The end of a scene: under the last line lies the day's passport page with one numbered space per scene. A turned-wood
// stamp falls on this scene's space. Under that page lies a photo card with one line to keep; when every scene of the day
// has been heard, the owner's badge (never redrawn) is stamped on it.
import { announce, h, store } from './util.js';
import { progress } from './state.js';
import { photo } from './photo.js';
import { hang } from './line.js';
import { fitInto } from './scene-lines.js';
import { phrase, voice } from './voice.js';
import { buzz, clamp, reduced, spring } from './physics.js';

const PER_PAGE = 6;
const TILT = [-6, 5, 4, -5, -3, 6];
const date = (iso) => { const d = iso ? new Date(`${iso}T12:00`) : new Date(); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };

/** Something heavy falls from `far` px above, squashes, and stays or lifts off again. hit() at the moment it lands */
function drop(el, { far = 320, grow = 0.9, turn = 0, lift = false, hit }) {
  if (reduced()) { hit(); if (lift) el.remove(); else el.style.opacity = 1; return () => {}; }
  let landed = false, timer = 0;
  const at = (q) => { el.style.opacity = clamp((1 - q) * 4, 0, 1); el.style.transform = `translate3d(${(q * 60).toFixed(1)}px,${(-q * far).toFixed(1)}px,0) rotate(${(turn + q * 22).toFixed(1)}deg) scale(${(1 + q * grow).toFixed(3)})`; };
  const s = spring(1, (q) => { if (landed) return; at(q); if (q < 0.02) { landed = true; s.stop(); land(); } }, { eps: 0.0005 });
  const squash = spring(1, (q) => { el.style.transform = `rotate(${turn}deg) scale(${(1 + q * 0.1).toFixed(4)},${(1 - q * 0.13).toFixed(4)})`; }, { eps: 0.002 });
  const up = spring(0, (q) => at(q), { eps: 0.002 });
  const land = () => {
    buzz(14); hit();
    squash.to(0, { z: 0.42, r: 0.3 });
    if (lift) timer = setTimeout(() => { squash.stop(); up.to(1, { z: 1, r: 0.55, onRest: () => el.remove() }); }, 260);
  };
  at(1);
  s.to(0, { k: 60, c: 0, v: 0 });
  return () => { clearTimeout(timer); s.stop(); squash.stop(); up.stop(); };
}

export class Finish {
  /** o: { lesson, course, scene, idx, lines (as in js/scene-deck.js), clip(i), voiceLabel(i), onTurn(d) } */
  constructor(o) {
    Object.assign(this, o);
    this.off = [];
    const { lesson, scene, idx } = o, first = Math.floor(idx / PER_PAGE) * PER_PAGE, set = lesson.scenes.slice(first, first + PER_PAGE), dates = store.get('heardOn', {});
    this.note = h('p.pass-note', {}, progress[scene.id]?.heard ? 'You have a stamp for this scene.' : `Hear the whole scene to get the stamp for space ${idx + 1}.`);
    this.spaces = h('ol.spaces', { start: String(first + 1), 'data-n': String(set.length) }, set.map((s, k) => {
      const got = progress[s.id]?.heard;
      return h('li.space', { 'data-stamped': String(!!got), 'data-scene': s.id, style: { '--r': `${TILT[k]}deg` } }, h('span.no', {}, h('span.sr-only', {}, 'Space '), String(first + k + 1)), got ? this.ink(s, dates[s.id]) : null);
    }));
    const move = (label, d) => h('button.link-btn', { type: 'button', onclick: () => this.onTurn(d) }, label);
    this.passport = h('article.page.passport-page.print.on-page', { 'data-sheet': '', 'aria-label': 'Your passport page for this day' },
      h('div.page-in', {}, h('div.pass-head', {}, h('p', {}, h('b.pass-day', {}, `Day ${lesson.day}`), h('span', {}, lesson.title_en)), h('p.pass-count', {}, this.count())),
        this.spaces, h('div.pass-foot', {}, this.note, move('A line to keep', 1))));
    // the line to keep: one of the learner's own, of a length that can be remembered
    this.keep = o.lines.map((l, i) => [l.you ? 0 : 50, Math.abs(l.t.hi.length - 22), i]).sort((a, b) => a[0] + a[1] - b[0] - b[1])[0][2];
    this.say = h('div.say');
    this.playSlot = h('div.card-play');
    this.badge = h('img.badge-stamp', { src: 'img/badge.webp', alt: `Day ${lesson.day} complete`, width: '480', height: '480', hidden: true });
    this.card = h('article.page.photo-card.print.on-page', { 'data-sheet': '', 'aria-label': 'A line to keep' },
      h('div.page-in', {}, h('div.card-shot', {}, photo(scene.id, { sizes: '(min-width:1100px) 600px, 100vw', cls: 'card-photo' }), this.badge), this.say, h('div.pass-foot', {}, this.playSlot, move('Passport page', -1))));
    this.sheets = [this.passport, this.card];
  }
  count() { const n = this.lesson.scenes.filter((s) => progress[s.id]?.heard).length; return `${n} of ${this.lesson.scenes.length} stamped`; }
  ink(s, iso) {
    return h('span.ink', {}, h('b', { lang: 'hi', 'data-hi-only': '' }, s.title_hi), h('b.ink-en', {}, s.title_en), h('span', {}, date(iso)));
  }

  /** Draw the card when it is about to be seen */
  open() {
    if (this.line) return;
    const i = this.keep, { t } = this.lines[i];
    this.line = hang(this.say, t, { max: innerWidth >= 700 ? 84 : 48, rows: 2, min: 22 });
    const p = phrase(this.line, () => this.clip(i), { label: 'Play your line', cls: 'sm' });
    this.playSlot.append(p.key, h('p.ai', {}, this.voiceLabel(i)));
    fitInto(this.card.firstChild, this.line);
    if (this.dayDone()) this.badge.hidden = false;
  }
  dayDone() { return this.lesson.scenes.every((s) => progress[s.id]?.heard); }

  /** The scene has been heard: stamp it. before: was it already stamped; after(): the stamp lies on the page */
  stamp({ dayNow, after }) {
    this.open();
    const space = this.spaces.querySelector(`[data-scene="${this.scene.id}"]`);
    space.querySelector('.ink')?.remove();
    const ink = this.ink(this.lesson.scenes[this.idx], store.get('heardOn', {})[this.scene.id]);
    const knob = h('i.knob', { 'aria-hidden': 'true' });
    const bump = spring(0, (q) => { this.passport.firstChild.style.transform = q ? `translate3d(0,${q.toFixed(2)}px,0) rotate(${(q * 0.06).toFixed(3)}deg)` : ''; }, { eps: 0.05 });
    const go = () => {
      if (!reduced()) space.append(knob);
      this.off.push(drop(knob, { lift: true, turn: -4, hit: () => {
        space.append(ink); space.dataset.stamped = 'true';
        this.passport.querySelector('.pass-count').textContent = this.count();
        this.note.textContent = 'This scene has its stamp.';
        if (!reduced()) bump.to(0, { z: 0.3, r: 0.3, v: 320 });
        after?.();
      } }));
      if (dayNow) this.off.push(this.later(() => { this.onTurn(1); this.seal(); }, reduced() ? 0 : 1900));
    };
    this.badge.hidden = !this.dayDone() || dayNow;
    space.dataset.stamped = 'false';
    this.off.push(this.later(go, reduced() ? 0 : 620));
  }
  /** The whole day: the badge lands on the photo card and the line trembles */
  seal() {
    this.off.push(this.later(() => {
      this.badge.hidden = false;
      this.off.push(drop(this.badge, { far: 360, turn: -12, hit: () => { this.line?.strum(1.5); announce(`Day ${this.lesson.day} complete.`); } }));
    }, reduced() ? 0 : 650));
  }
  later(fn, ms) { const t = setTimeout(fn, ms); return () => clearTimeout(t); }
  quiet() { voice.stop(); }
  destroy() { for (const f of this.off) f(); this.line?.destroy(); voice.stop(); }
}
