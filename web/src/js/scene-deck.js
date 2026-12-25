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

export class LineDeck {
  /**
   * lines: [{ t: {hi, roman, en}, you, name }]; extra: sheets after the last line (passport page, photo card)
   * driver: what holding a phrase does (js/line.js holdable); times(i): [[start, end], ...] of its words
   * onTurn(i): a hand has turned to sheet i; onTap(i), onHold(on), onWord(entry), onFlag(i); kind(i): how a line is hidden
   */
  constructor(o) {
    Object.assign(this, o);
    this.hangs = new Map();
    this.pages = this.lines.map((l, i) => {
      const say = h('div.say'), inner = h('div.page-in', {}, say);
      const page = h('article.page.line-page.print', { class: l.you ? 'you on-stock' : 'on-page', 'data-i': String(i), 'data-sheet': '', 'data-hidden': 'false',
        'aria-label': `Line ${i + 1} of ${this.lines.length}, ${l.name}` }, inner,
      h('button.tool.flag', { type: 'button', 'aria-label': `Report a problem with line ${i + 1}`, onclick: () => this.onFlag(i) }, svg('flag')));
      Object.assign(page, { say, inner });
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
    this.dk = deck(this.el, this.all, { start: i, peek: 11, onChange: (k, by) => { this.near(k); if (by === 'hand') this.onTurn(k); } });
    this.near(i);
  }
  get i() { return this.dk?.i ?? 0; }
  near(i) { for (let k = Math.max(0, i - 1); k <= Math.min(this.lines.length - 1, i + 2); k++) this.mount(k); }

  mount(i) {
    if (this.hangs.has(i)) return this.hangs.get(i);
    const page = this.pages[i], { t } = this.lines[i], hits = glossary(t.hi, this.vocab), same = t.hi.trim().split(/\s+/).length === t.roman.trim().split(/\s+/).length;
    const line = hang(page.say, t, { min: 20, word: (w, k) => {
      const v = settings.script === 'roman' && !same ? null : hits[k]; // a Roman word is known by its place in the line
      return v ? { label: `${w}: ${v.en}`, onclick: () => this.onWord(v) } : null;
    } });
    this.hangs.set(i, line);
    holdable(line, this.driver(i), { onTap: () => this.onTap(i), onHold: this.onHold });
    line.setTimes(this.times(i));
    this.fit(i);
    this.hide(i, this.kind(i));
    return line;
  }

  /** The largest type for which the phrase, its Roman and its English fit on the sheet; a very long line scrolls inside it */
  fit(i) {
    const line = this.hangs.get(i), { inner } = this.pages[i];
    if (!line || !inner.clientHeight) return;
    const css = getComputedStyle(inner), room = () => inner.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - [...line.under, inner.querySelector('.tip')].reduce((n, e) => n + (e ? e.offsetHeight + 8 : 0), 0);
    line.o.maxH = 1e4; line.fit();
    for (let k = 0; k < 3; k++) {
      const pull = line.fs * 0.36, over = line.p.offsetHeight + pull - room();
      if (over <= 0) break;
      line.o.maxH = Math.max(40, room() - pull * (k ? 1 : 0.8)); line.fit();
    }
    const more = inner.scrollHeight > inner.clientHeight + 2;
    inner.classList.toggle('scrolls', more);
    if (more) inner.tabIndex = 0; else inner.removeAttribute('tabindex');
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
    line.at(sec, level);
    const { inner } = this.pages[i];
    if (line.active !== was && inner.classList.contains('scrolls')) {
      const e = line.el[line.active], y = e.offsetTop + e.offsetHeight;
      const want = Math.max(0, y - inner.clientHeight * 0.55);
      if (Math.abs(want - inner.scrollTop) > e.offsetHeight) inner.scrollTo({ top: want, behavior: reduced() ? 'auto' : 'smooth' });
    }
  }
  hush() { this.lit?.hush(); this.lit = null; }
  retime() { for (const [i, l] of this.hangs) l.setTimes(this.times(i)); }

  /** kind: 'false' shows the line; 'turn' leaves the empty headline and the English; 'first' leaves the headline only */
  hide(i, kind) {
    const page = this.pages[i], line = this.hangs.get(i), was = page.dataset.hidden;
    page.dataset.hidden = kind;
    if (!line) return;
    const off = kind !== 'false';
    line.blank(off);
    line.p.inert = off;
    const en = line.under.find((e) => e.classList.contains('hang-en'));
    if (en) { if (kind === 'first') en.setAttribute('aria-hidden', 'true'); else en.removeAttribute('aria-hidden'); }
    if (!off && was !== 'false') line.strum(1.1);
  }
  /** The script setting has redrawn the phrases */
  redraw() { for (const i of this.hangs.keys()) { this.hangs.get(i).setTimes(this.times(i)); this.fit(i); this.hide(i, this.pages[i].dataset.hidden); } }

  destroy() { this.dk?.destroy(); this.ro.disconnect(); for (const l of this.hangs.values()) l.destroy(); this.el.remove(); }
}
