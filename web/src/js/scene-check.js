// Check: hear a line, then put its words back in order with tiles you can carry or throw, or answer a question about it.
// Questions come from js/check.js; the falling tiles are js/world.js, where only the tile in the hand can ever be judged.
import { buildQuestions } from './check.js';
import { lineText } from './data.js';
import { hang } from './line.js';
import { fitInto } from './scene-lines.js';
import { buzz, clamp, reduced, spring } from './physics.js';
import { settings } from './state.js';
import { announce, h } from './util.js';
import { svg } from './icons.js';
import { world } from './world.js';

const TITLE = { build: 'Build the line you hear', meaning: 'What does this line mean?', spot: 'Which word do you hear?', gap: 'Which word fills the gap?' };

export class Check {
  /** o: { lesson, scene, v, attempt, host, dock(panel), play(i), quiet(), light(line, i), name(i), voiceLabel(i), nav, onDone(score, total) } */
  constructor(o) {
    Object.assign(this, o);
    this.qs = buildQuestions(o.lesson, o.scene, o.v, o.attempt);
    this.n = 0; this.score = 0; this.results = []; this.timers = [];
    this.card = h('section.quiz', { 'aria-labelledby': 'q-title' });
    this.msg = h('p.msg', { role: 'status' });
    this.acts = h('div.turn-acts');
    this.panel = h('div.panel-in.check-panel', {}, this.msg, this.acts);
    o.host.replaceChildren(this.card);
    if (!this.qs.length) {
      this.card.append(h('div.q-sheet.on-page.print', {}, h('h2#q-title', { tabindex: '-1' }, 'No questions for this scene'), h('p', {}, 'It is too short for a listening check.')));
      this.acts.append(o.nav());
      this.dock(this.panel);
      return;
    }
    this.ask();
  }
  get total() { return this.qs.length; }
  after(ms, fn) { this.timers.push(setTimeout(fn, ms)); }

  ask() {
    this.clear();
    const q = this.q = this.qs[this.n], t = this.t = lineText(this.scene.lines[q.line], this.v);
    this.first = true; // right at the first try, without help
    this.done = false;
    const dots = this.dots = h('span.qdots', { 'aria-hidden': 'true' }, this.qs.map((_, j) => h('i', { class: j < this.n ? (this.results[j] ? 'ok' : 'no') : j === this.n ? 'now' : '' })));
    const hear = h('button.key.q-play', { type: 'button', 'aria-label': 'Hear the line', onclick: () => this.hear() }, svg('play'));
    this.say = h('div.say');
    this.verdict = h('p.verdict', { role: 'status' });
    this.area = h('div.q-area');
    this.sheet = h('div.q-sheet.on-page.print', { 'data-sheet': '' },
      h('div.quiz-top', {}, h('span', {}, `Question ${this.n + 1} of ${this.total}`), dots),
      h('div.q-head', {}, hear, h('div', {}, h('h2#q-title', { tabindex: '-1' }, TITLE[q.kind]), h('p.ai', {}, `${this.name(q.line)}: ${this.voiceLabel(q.line)}`))),
      this.say, this.verdict);
    this.card.dataset.kind = q.kind;
    this.card.dataset.done = 'false';
    this.card.replaceChildren(this.sheet, this.area);
    const build = q.kind === 'build';
    this.line = hang(this.say, t, { silent: true, ghost: build, max: innerWidth >= 700 ? 84 : 46, min: 20, rows: 4 });
    if (!build && q.kind !== 'gap') { this.line.blank(true); this.sheet.classList.add('unheard'); }
    if (q.kind === 'gap') this.gap(q, t);
    this.light(this.line, q.line);
    this.next = h('button.btn.hot', { type: 'button', hidden: true, onclick: () => { this.n++; if (this.n < this.total) this.ask(); else this.finish(); } }, this.n + 1 < this.total ? 'Next question' : 'See my score');
    this.hint = build ? h('button.btn', { type: 'button', onclick: () => this.help() }, 'Show the next word') : null;
    this.acts.replaceChildren(...[this.hint, this.next].filter(Boolean));
    this.msg.textContent = build ? 'Tap or throw the words up, in order.' : 'Hear the line, then choose.';
    this.dock(this.panel);
    if (build) this.tray(q); else { this.options(q); this.fit(); }
    this.card.querySelector('#q-title').focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  hear() { this.play(this.q.line); }

  // ---------- a choice ----------
  /** The line with one empty place; the English stays, as the sense of it helps to find the word */
  gap(q, t) {
    const at = t.hi.trim().split(/\s+/).findIndex((w) => w.includes(q.answer)), e = this.line.el[at];
    if (e) { e.classList.add('ghost', 'slot'); e.setAttribute('role', 'img'); e.setAttribute('aria-label', 'missing word'); this.missing = e; }
    this.say.after(h('p.q-ro', { 'data-ro-only': '' }, q.maskedRoman), h('p.q-en', {}, t.en));
  }
  options(q) {
    const opts = h('ul.opts', {}, q.options.map((o) => {
      const word = typeof o === 'object';
      return h('li', {}, h('button.opt', { type: 'button', 'data-press': '', 'data-val': word ? o.hi : o, onclick: (e) => this.choose(e.currentTarget, opts) }, h('span.opt-t', {},
        word ? [h('b', { lang: 'hi', 'data-hi-only': '' }, o.hi), o.roman ? h('span.opt-ro', { 'data-ro-only': '' }, o.roman) : null] : o)));
    }));
    this.area.replaceChildren(opts);
  }
  choose(b, opts) {
    if (this.done) return;
    const { q } = this, ok = b.dataset.val === q.answer;
    const mark = (el, yes, words) => { el.dataset.r = yes ? 'ok' : 'no'; el.append(svg(yes ? 'check' : 'cross'), h('span.sr-only', {}, words)); };
    for (const x of opts.querySelectorAll('.opt')) { x.disabled = true; if (x.dataset.val === q.answer) mark(x, true, 'Correct answer'); }
    if (!ok) mark(b, false, 'Your answer');
    this.settle(ok, ok ? 'Right, first time' : 'Not quite');
  }

  // ---------- the tiles ----------
  tray(q) {
    const box = this.box = h('div.tray', { role: 'group', 'aria-label': 'Words' });
    this.area.replaceChildren(box);
    this.at = 0;
    this.line.slot(0);
    const W = box.clientWidth, H = box.clientHeight;
    this.world = world({ w: W, h: H, gravity: 2600, bounce: 0.22, friction: 0.55, lift: 480, onLift: (b, v) => this.place(b, v), onTap: (b) => this.place(b) });
    this.ro = new ResizeObserver(() => this.world?.resize(box.clientWidth, box.clientHeight));
    this.ro.observe(box);
    let x = 8, row = 0;
    q.tiles.forEach((w, k) => {
      const el = h('button.tile-w', { type: 'button' }, h('span.face', {}, h('b', { lang: 'hi', 'data-hi-only': '' }, w.hi), h('i', { 'data-ro-only': '' }, w.roman)));
      box.append(el);
      const bw = el.offsetWidth, bh = el.offsetHeight;
      if (x + bw > W - 8) x = 8 + (++row % 2) * 22;
      const b = { el, w: bw, h: bh, word: w, x: clamp(x + bw / 2, bw / 2, W - bw / 2), y: -bh / 2 - k * 30, vy: 200 };
      x += bw + 10;
      el.style.visibility = 'hidden';
      this.after(reduced() ? 0 : 90 + k * 60, () => { if (!this.world) return; el.style.visibility = ''; this.world.add(b); });
    });
  }
  same(w) { return w.hi === this.q.words[this.at].hi || w.hi.replace(/[।,?!]/g, '') === this.q.words[this.at].hi.replace(/[।,?!]/g, ''); }
  /** Tile b was let go above the tray, thrown up, or tapped: fly it to the open place and see if it belongs there */
  place(b, { vx = 0, vy = 0 } = {}) {
    if (this.done || this.flying) { if (!this.world.bodies.includes(b)) this.world.add(b); return; }
    const ok = this.same(b.word), slot = this.line.el[this.at], t = this.box.getBoundingClientRect(), r = slot.getBoundingClientRect();
    const tx = r.left + r.width / 2 - t.left, ty = r.top + r.height / 2 - t.top, had = document.activeElement === b.el;
    this.world.remove(b);
    this.flying = true;
    let { x, y } = b, down = false;
    b.el.classList.add('fly');
    const paint = () => { b.el.style.transform = `translate3d(${(x - b.w / 2).toFixed(1)}px,${(y - b.h / 2).toFixed(1)}px,0) rotate(${clamp((tx - x) * 0.0006, -0.2, 0.2).toFixed(3)}rad)`; };
    const land = () => {
      if (down) return;
      down = true; this.flying = false;
      sx.stop(); sy.stop();
      b.el.classList.remove('fly');
      if (!this.world) return;
      if (ok) {
        b.el.remove();
        this.line.fill(this.at); this.line.dip(this.at, 2.2); buzz(8);
        this.at++;
        const left = this.q.words.length - this.at;
        if (had) this.box.querySelector('.tile-w')?.focus({ preventScroll: true });
        if (!left) { this.win(); return; }
        this.line.slot(this.at);
        this.msg.textContent = `${settings.script === 'hindi' ? b.word.hi : b.word.roman} fits. ${left} to go.`;
      } else {
        this.first = false;
        this.line.dip(this.at, -1.6);
        this.world.add(Object.assign(b, { x: clamp(x, b.w / 2, this.box.clientWidth - b.w / 2), y, vx: (this.box.clientWidth / 2 - x) * 1.5 + 60, vy: 120 }));
        this.msg.textContent = 'Not that one yet. Play the line again and listen for the next word.';
      }
    };
    const sx = spring(x, (q) => { x = q; paint(); }, { eps: 0.3 }), sy = spring(y, (q) => { y = q; paint(); if (Math.abs(q - ty) < 10) land(); }, { eps: 0.3 });
    sx.to(tx, { z: 0.9, r: 0.3, v: vx }); sy.to(ty, { z: 0.9, r: 0.3, v: vy, onRest: land });
  }
  /** Help: the next word goes up by itself. The question then no longer counts as right */
  help() {
    if (this.done || this.flying) return;
    const b = this.world.bodies.find((x) => this.same(x.word));
    if (!b) return;
    this.first = false;
    this.place(b);
  }
  win() {
    for (const b of [...this.world.bodies]) this.world.remove(b);
    this.settle(this.first, this.first ? 'Right, first time' : 'You built the line');
  }

  // ---------- the answer ----------
  /** The strong moment: the sheet takes the colour of this part, the whole line rings and is heard again */
  settle(ok, words) {
    const { q, t } = this;
    this.done = true;
    this.results[this.n] = ok; if (ok) this.score++;
    this.dots.children[this.n].className = ok ? 'ok' : 'no';
    this.card.dataset.done = 'true';
    this.card.dataset.r = ok ? 'ok' : 'no';
    if (ok || q.kind === 'build') { this.sheet.classList.remove('on-page'); this.sheet.classList.add('on-stock'); }
    this.sheet.classList.remove('unheard');
    this.sheet.querySelectorAll('.q-ro, .q-en').forEach((e) => e.remove());
    if (q.kind === 'build') { this.stopTray(); this.area.replaceChildren(); }
    this.verdict.replaceChildren(svg(ok ? 'check' : q.kind === 'build' ? 'check' : 'cross'), words);
    Object.assign(this.line.o, { silent: false, ghost: false, max: innerWidth >= 700 ? 120 : q.kind === 'build' ? 72 : 46 });
    this.line.blank(false);
    this.line.set(t);
    this.fit();
    this.light(this.line, q.line);
    this.line.strum(ok ? 1.7 : 0.8);
    if (ok) buzz(14);
    if (this.hint) this.hint.hidden = true;
    this.msg.textContent = ok ? '' : q.kind === 'build' ? 'With a little help. Next time without.' : 'This is the line you heard.';
    this.next.hidden = false;
    this.next.focus({ preventScroll: true });
    this.after(reduced() ? 0 : 480, () => this.done && this.play(q.line));
  }

  /** Where the sheet has a limited height, the phrase takes the size that fits it */
  fit() { fitInto(this.sheet, this.line); }

  finish() {
    this.clear();
    const { score, total } = this, full = score === total;
    this.onDone(score, total);
    this.card.dataset.kind = 'score'; this.card.dataset.done = 'true';
    const texts = (t) => [h('p.t-hi', { lang: 'hi', 'data-hi-only': '' }, t.hi), h('p.t-ro', { 'data-ro-only': '' }, t.roman), h('p.t-en', {}, t.en)];
    this.card.replaceChildren(h('div.q-sheet.print.score-sheet', { class: full ? 'on-stock' : 'on-page' },
      h('h2#q-title.score', { tabindex: '-1' }, `You got ${score} of ${total}`),
      h('p', {}, full ? 'Every one right.' : 'Listen to the scene again, or try new questions.'),
      h('ul.results', {}, this.qs.map((q, k) => h('li', { 'data-r': this.results[k] ? 'ok' : 'no' }, h('span.res-mark', {}, svg(this.results[k] ? 'check' : 'cross'), h('span.sr-only', {}, this.results[k] ? 'Right.' : 'Not quite.')),
        h('div', {}, texts(lineText(this.scene.lines[q.line], this.v))),
        h('button.tool', { type: 'button', 'aria-label': `Play line ${q.line + 1}`, onclick: () => this.play(q.line) }, svg('play')))))));
    this.msg.textContent = '';
    this.acts.replaceChildren(this.nav(full));
    this.dock(this.panel);
    this.card.querySelector('#q-title').focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
    announce(`You got ${score} of ${total}`);
  }

  /** The script setting changed: the phrase redraws itself, so put back what is still open */
  redraw() {
    if (!this.line || this.done) return;
    const { q } = this;
    if (q.kind === 'build') { for (let i = 0; i < this.at; i++) this.line.fill(i); this.line.slot(this.at); }
    else if (q.kind === 'gap') { this.sheet.querySelectorAll('.q-ro, .q-en').forEach((e) => e.remove()); this.gap(q, this.t); } else this.line.blank(true);
  }
  stopTray() { this.ro?.disconnect(); this.world?.destroy(); this.world = null; this.flying = false; }
  clear() { this.timers.forEach(clearTimeout); this.timers = []; this.quiet(); this.light(null); this.stopTray(); this.line?.destroy(); this.line = null; }
  destroy() { this.clear(); this.panel.remove(); }
}
