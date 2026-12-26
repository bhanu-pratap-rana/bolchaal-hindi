// The conversation as a pile of printed sheets: one line hangs on each, white for them, the part colour for you.
// The pile itself (throw, catch, turn) is js/touch.js, the hanging phrase is js/line.js; this joins them to a scene.
// Only the sheets near the top are drawn, so a scene of 28 lines opens as fast as one of four.
import { h } from './util.js';
import { settings } from './state.js';
import { deck } from './touch.js';
import { hang, holdable } from './line.js';
import { reduced } from './physics.js';
import { glossary } from './scene-lines.js';
import { svg } from './icons.js';

const FULL = 80; // letters in one view of a long line
/**
 * The sentences of a long line as views { hi, roman, en, from, to } (from, to: its words), or null. Only where Hindi, Roman and English
 * have the same number of sentences, of like length, so that what stands together belongs together. No word is changed or moved.
 */
export function partsOf(t) {
  if (t.hi.length <= FULL * 0.75) return null;
  const cut = (s) => s.trim().match(/.+?(?:[।॥?!.]+["'”’)]*(?=\s|$)\s*|$)/g) || [], [hi, ro, en] = [t.hi, t.roman, t.en].map(cut);
  if (hi.length < 2 || ro.length !== hi.length || en.length !== hi.length) return null;
  const share = (a, k) => a[k].length / a.join('').length;
  if (hi.some((_, k) => Math.abs(share(hi, k) - share(ro, k)) > 0.12 || Math.abs(share(hi, k) - share(en, k)) > 0.3)) return null;
  const out = [];
  let at = 0;
  hi.forEach((s, k) => {
    const n = s.trim().split(/\s+/).length, p = out.at(-1);
    if (p && (p.hi + s).length <= FULL) { p.hi += s; p.roman += ro[k]; p.en += en[k]; p.to += n; } else out.push({ hi: s, roman: ro[k], en: en[k], from: at, to: at + n });
    at += n;
  });
  return out.length > 1 ? out.map((p) => ({ ...p, hi: p.hi.trim(), roman: p.roman.trim(), en: p.en.trim() })) : null;
}

export class LineDeck {
  /**
   * lines: [{ t: {hi, roman, en}, you, name }]; extra: sheets after the last line (passport page, photo card)
   * driver: what holding a phrase does (js/line.js holdable); times(i): [[start, end], ...] of its words
   * onTurn(i): a hand has turned to sheet i; onTap(i), onHold(on), onWord(entry), onFlag(i); kind(i): how a line is hidden
   */
  constructor(o) {
    Object.assign(this, o);
    this.hangs = new Map();
    this.views = []; this.at = this.lines.map(() => 0); this.clocks = []; // a long line: its parts, the one that shows, the times of all its words
    this.pages = this.lines.map((l, i) => {
      const say = h('div.say'), inner = h('div.page-in', {}, say), more = h('button.link-btn.more', { type: 'button', hidden: true, onclick: () => this.onMore(i) });
      const page = h('article.page.line-page.print', { class: l.you ? 'you on-stock' : 'on-page', 'data-i': String(i), 'data-sheet': '', 'data-hidden': 'false',
        'aria-label': `Line ${i + 1} of ${this.lines.length}, ${l.name}` }, inner, more,
      h('button.tool.flag', { type: 'button', 'aria-label': `Report a problem with line ${i + 1}`, onclick: () => this.onFlag(i) }, svg('flag')));
      Object.assign(page, { say, inner, more });
      let t;
      inner.addEventListener('scroll', () => { if (!inner.classList.contains('scrolls')) return; inner.style.clipPath = ''; clearTimeout(t); t = setTimeout(() => this.trim(i), 110); }, { passive: true });
      return page;
    });
    this.all = [...this.pages, ...this.extra];
    this.el = h('div.pile', { role: 'group', 'aria-label': 'Conversation' }, this.all);
    this.h0 = 0;
    this.ro = new ResizeObserver(() => { const H = this.all[this.i]?.clientHeight; if (H && H !== this.h0) { this.h0 = H; for (const i of this.hangs.keys()) this.fit(i); } });
  }

  /** After the element is in the document */
  start(i = 0) { this.stack(i); this.ro.observe(this.el); }
  stack(i) {
    this.dk?.destroy();
    this.dk = deck(this.el, this.all, { start: i, peek: 11, onChange: (k, by) => { this.near(k); if (this.at[k]) this.view(k, 0); if (by === 'hand') this.onTurn(k); } });
    this.near(i);
  }
  get i() { return this.dk?.i ?? 0; }
  near(i) { for (let k = Math.max(0, i - 1); k <= Math.min(this.lines.length - 1, i + 2); k++) this.mount(k); }

  mount(i) {
    if (this.hangs.has(i)) return this.hangs.get(i);
    const page = this.pages[i], { t } = this.lines[i], hits = glossary(t.hi, this.vocab), same = t.hi.trim().split(/\s+/).length === t.roman.trim().split(/\s+/).length;
    const line = hang(page.say, t, { min: 20, pulled: true, word: (w, k) => {
      const v = settings.script === 'roman' && !same ? null : hits[k + (this.part(i)?.from ?? 0)]; // a Roman word is known by its place in the line
      return v ? { label: `${w}: ${v.en}`, onclick: () => this.onWord(v) } : null;
    } });
    this.hangs.set(i, line);
    holdable(line, this.driver(i), { onTap: () => this.onTap(i), onHold: this.onHold });
    page.dataset.hidden = this.kind(i);
    this.fit(i);
    return line;
  }

  // ---------- long lines: a line that would be small or cut off is shown sentence by sentence, each with its own Roman and English ----------
  part(i) { const v = this.views[i]; return v && this.pages[i].dataset.hidden !== 'turn' ? v[this.at[i]] : null; }
  /** Put the words of this view on the sheet, hidden or not, with their times */
  draw(i) {
    const line = this.hangs.get(i), page = this.pages[i], { t } = this.lines[i], v = this.views[i], kind = page.dataset.hidden, p = this.part(i), held = line.held;
    line.set(p || (v ? { ...v[0], en: t.en } : t)); // your turn: the whole English over one empty headline
    line.setTimes(p ? this.clock(i).slice(p.from, p.to) : this.clock(i));
    if (held >= 0) line.grab(Math.min(held, line.n - 1));
    const off = kind !== 'false', en = line.under.find((e) => e.classList.contains('hang-en'));
    line.blank(off);
    line.p.inert = off;
    if (en) { if (kind === 'first') en.setAttribute('aria-hidden', 'true'); else en.removeAttribute('aria-hidden'); }
    this.size(i);
  }
  clock(i) { return (this.clocks[i] ||= this.times(i)); }
  view(i, k) { this.at[i] = k; this.draw(i); }
  /** The view that holds second `sec` of the scene */
  follow(i, sec) {
    if (!this.part(i)) return;
    const c = this.clock(i), k = Math.max(0, this.views[i].findLastIndex((p) => c[p.from][0] <= sec + 0.03));
    if (k !== this.at[i]) this.view(i, k);
  }

  /** The largest type for which the phrase, its Roman and its English fit on the sheet */
  size(i) {
    const line = this.hangs.get(i), page = this.pages[i], { inner } = page, css = getComputedStyle(inner);
    const over = (by = 2) => inner.scrollHeight > inner.clientHeight + by; // the last row's own box reaches a few px below its letters
    const set = () => {
      const under = [...line.under, inner.querySelector('.tip')].reduce((n, e) => n + (e ? e.offsetHeight + 8 : 0), 0);
      line.o.maxH = Math.max(40, inner.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - under); line.fit();
      if (over(1)) { line.o.maxH = Math.max(40, Math.min(line.o.maxH, line.p.offsetHeight + line.fs * 0.36) - (inner.scrollHeight - inner.clientHeight)); line.fit(); } // a little smaller before anything has to scroll
    };
    page.classList.toggle('footed', !!this.part(i));
    inner.classList.remove('scrolls'); inner.style.clipPath = '';
    set();
    if (over() && !page.classList.contains('footed')) { page.classList.add('footed'); set(); }
    const more = over();
    inner.classList.toggle('scrolls', more);
    if (more) inner.tabIndex = 0; else inner.removeAttribute('tabindex');
    if (!more && !this.part(i)) page.classList.remove('footed');
    this.trim(i);
    return !more;
  }
  fit(i) {
    if (!this.hangs.has(i) || !this.pages[i].inner.clientHeight) return;
    const was = this.at[i];
    this.views[i] = null; this.at[i] = 0; this.draw(i);
    const v = partsOf(this.lines[i].t);
    if (v && (this.pages[i].classList.contains('footed') || this.hangs.get(i).fs < 28)) { this.views[i] = v; this.at[i] = was < v.length ? was : 0; this.draw(i); }
  }

  /** What is left when even one view is too long scrolls, and only whole rows are shown: a row the edge would cut waits for "More" */
  trim(i) {
    const page = this.pages[i], { inner, more } = page, v = this.part(i) ? this.views[i] : null, k = this.at[i];
    let rest = false;
    if (inner.classList.contains('scrolls')) {
      const b = inner.getBoundingClientRect(), z = b.height / inner.offsetHeight || 1, H = inner.clientHeight, r = document.createRange(), rows = [];
      for (const e of inner.querySelectorAll('.hw, .rw, .hang-en')) { r.selectNodeContents(e); for (const c of e.matches('.hw') ? [e.getBoundingClientRect()] : r.getClientRects()) rows.push([(c.top - b.top) / z, (c.bottom - b.top) / z]); }
      const low = Math.min(H, ...rows.filter(([a, c]) => a < H && c > H + 1).map(([a]) => a)), top = Math.max(0, ...rows.filter(([a, c]) => a < -1 && c > 0).map(([, c]) => c));
      const last = Math.max(0, ...rows.filter(([a, c]) => a < low - 1 && c <= H + 1).map(([, c]) => c)), end = low < H ? Math.max(low + 2, last - 5) : H; // rows' boxes overlap: the tail of a y is not cut
      inner.style.clipPath = `inset(${top.toFixed(1)}px 0 ${Math.max(0, H - end).toFixed(1)}px)`;
      rest = inner.scrollTop + H < inner.scrollHeight - 2;
      page.next = rest ? inner.scrollTop + low : 0;
    }
    more.hidden = !v && !inner.classList.contains('scrolls');
    if (more.hidden) return;
    const on = rest || (v && k < v.length - 1);
    more.replaceChildren(h('b', {}, on ? 'More' : 'Back to the start'), ...(v ? [` ${k + 1} of ${v.length}`] : []));
    more.setAttribute('aria-label', `${on ? 'More' : 'Back to the start'} of line ${i + 1}${v ? `, part ${k + 1} of ${v.length}` : ''}`);
  }
  onMore(i) {
    const { inner } = this.pages[i], v = this.part(i) ? this.views[i] : null, k = this.at[i], from = this.pages[i].next;
    if (inner.classList.contains('scrolls') && from) { inner.style.clipPath = ''; inner.scrollTo({ top: from, behavior: reduced() ? 'auto' : 'smooth' }); return; }
    if (v) this.view(i, (k + 1) % v.length);
    inner.scrollTo({ top: 0 }); this.trim(i);
    if (!reduced()) this.hangs.get(i).strum(0.6);
  }

  /** Turn to sheet i. Far away, the pile is cut near there first, so forty sheets do not fly past */
  go(i) {
    const d = i - this.i;
    if (!d) return;
    if (Math.abs(d) > 2) this.stack(i - Math.sign(d));
    this.dk.go(i);
  }

  /** Light the word being spoken; keeps it in view on a sheet that scrolls */
  light(i, sec, level) {
    const line = this.mount(i), was = line.active;
    if (this.lit !== line) { this.lit?.hush(); this.lit = line; }
    this.follow(i, sec);
    line.at(sec, level);
    const { inner } = this.pages[i];
    if (line.active !== was && inner.classList.contains('scrolls')) {
      const e = line.el[line.active], y = e.offsetTop + e.offsetHeight;
      const want = Math.max(0, y - inner.clientHeight * 0.55);
      if (Math.abs(want - inner.scrollTop) > e.offsetHeight) inner.scrollTo({ top: want, behavior: reduced() ? 'auto' : 'smooth' });
    }
  }
  hush() { this.lit?.hush(); this.lit = null; }
  retime() { this.clocks = []; for (const [i, l] of this.hangs) { const p = this.part(i), c = this.clock(i); l.setTimes(p ? c.slice(p.from, p.to) : c); } }

  /** kind: 'false' shows the line; 'turn' leaves the empty headline and the English; 'first' leaves the headline only */
  hide(i, kind) {
    const page = this.pages[i], was = page.dataset.hidden;
    page.dataset.hidden = kind;
    if (!this.hangs.has(i) || was === kind) return;
    this.fit(i);
    if (kind === 'false') this.hangs.get(i).strum(1.1);
  }
  /** The script setting has redrawn the phrases */
  redraw() { for (const i of this.hangs.keys()) this.fit(i); }

  destroy() { this.dk?.destroy(); this.ro.disconnect(); for (const l of this.hangs.values()) l.destroy(); this.el.remove(); }
}
