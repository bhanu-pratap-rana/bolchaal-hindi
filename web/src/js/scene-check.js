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
    this.n = 0; this.score = 0; this.results = []; this.how = []; this.timers = [];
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
    this.tries = 0; this.helped = false; // wrong tiles, and words shown on request
    this.done = false;
    const dots = this.dots = h('span.qdots', { 'aria-hidden': 'true' }, this.qs.map((_, j) => h('i', { class: j < this.n ? this.results[j] : j === this.n ? 'now' : '' })));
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
    if (e) { e.classList.add('ghost', 'slot'); e.setAttribute('role', 'img'); e.setAttribute('aria-label', 'missing word'); this.line.layout(); }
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
    this.tiles = q.tiles.map((w) => {
      const el = h('button.tile-w', { type: 'button', style: { visibility: 'hidden' } }, h('span.face', {}, h('b', { lang: 'hi', 'data-hi-only': '' }, w.hi), h('i', { 'data-ro-only': '' }, w.roman)));
      box.append(el);
      return { el, word: w };
    });
    this.fitted = this.sizes = null;
    this.fitTray();
    this.world = world({ w: box.clientWidth, h: box.clientHeight, gravity: 2600, bounce: 0.22, friction: 0.55, lift: 480, onLift: (b, v) => this.place(b, v), onTap: (b) => this.place(b) });
    // the notice at the top closes, the phone is turned, the message in the dock takes another row: the tray is measured again
    this.ro = new ResizeObserver(() => { if (this.world && this.fitTray()) this.world.resize(box.clientWidth, box.clientHeight); });
    for (const e of [this.host, box, this.panel]) this.ro.observe(e);
    this.tiles.forEach((b, k) => {
      Object.assign(b, { y: -b.h / 2 - k * 30, vy: 200 });
      this.after(reduced() ? 0 : 90 + k * 60, () => { if (!this.world) return; b.el.style.visibility = ''; this.world.add(b); });
    });
  }
  /** Height for the sheet and the tiles together: down to the dock, or the row of the grid on a wide page; no limit where the page scrolls */
  get space() {
    const dock = this.panel.closest('.dock'), { host } = this;
    if (dock && getComputedStyle(dock).position === 'fixed') return innerHeight - dock.offsetHeight - (host.getBoundingClientRect().top + scrollY) - parseFloat(getComputedStyle(this.card).marginTop) - 14;
    return getComputedStyle(host.parentElement).display === 'grid' ? host.clientHeight : Infinity;
  }
  /** The largest phrase and tiles for which every tile lies between the sheet and the dock. Then the spare words go, then the page scrolls */
  fitTray() {
    const { box, line, sheet } = this, room = this.space, W = box.clientWidth, key = `${Math.round(room)} ${W}`, wide = innerWidth >= 1100;
    if (key === this.fitted) return false;
    this.fitted = key;
    const sizes = wide ? [84, 70, 56, 44] : innerWidth >= 700 ? [84, 64, 48, 38] : [46, 40, 34, 28], scales = wide ? [1.5, 1.25, 1, 0.8] : innerWidth >= 700 ? [1.8, 1.5, 1.2, 0.92] : [1.3, 1.1, 0.92, 0.76], high = {}, laid = {};
    const sheetH = (k) => (high[k] ??= (line.o.max = sizes[k], line.o.min = Math.min(20, sizes[k]), line.fit(), sheet.offsetHeight));
    const lay = (k) => (laid[k] ??= (() => {
      box.style.setProperty('--tile', scales[k]);
      const rows = [[]];
      let x = 0;
      for (const b of this.tiles) { if (b.el.isConnected) { b.w = b.el.offsetWidth; b.h = b.el.offsetHeight; if (x + b.w > W && rows.at(-1).length) { rows.push([]); x = 0; } rows.at(-1).push(b); x += b.w + 8; } }
      return { rows, need: rows.length * (this.tiles[0]?.h || 60) + 8 };
    })());
    const ok = (a, b, spare = 0) => sheetH(a) + 12 + lay(b).need + spare * (this.tiles[0]?.h || 0) <= room;
    // sizes stay for the whole question while they fit. At first: with room for one more row, as thrown tiles pile up higher; else without
    let [a, b] = this.sizes || [3, 3], found = !!this.sizes && W === this.trayW && ok(a, b);
    for (const [spare, most] of [[1, 3], [0, 6]]) for (let sum = 0; sum <= most && !found; sum++) for (let i = Math.min(3, sum); i >= 0 && !found; i--) if (sum - i < 4 && ok(i, sum - i, spare)) { a = i; b = sum - i; found = true; }
    while (!found) {
      const own = this.q.words.map((w) => w.hi), k = this.world ? -1 : this.tiles.findIndex((t) => !own.includes(t.word.hi));
      if (k < 0) break;
      this.tiles.splice(k, 1)[0].el.remove();
      delete laid[3];
      found = ok(3, 3);
    }
    this.sizes = [a, b]; this.trayW = W;
    line.o.max = sizes[a]; line.o.min = Math.min(20, sizes[a]); line.fit();
    delete laid[b];
    const { rows, need } = lay(b), h = this.tiles[0]?.h || 60;
    if (!this.world) rows.forEach((r, n) => { const free = (W - r.reduce((s, t) => s + t.w, 0)) / (r.length + 1); let x = free * (n % 2 ? 0.7 : 1); for (const t of r) { t.x = clamp(x + t.w / 2, t.w / 2, W - t.w / 2); x += t.w + free; } });
    box.style.height = `${Math.round(room === Infinity ? need : Math.max(need, Math.min(room - sheet.offsetHeight - 12, need + h * (wide ? 0.7 : 6))))}px`;
    return true;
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
        this.tries++;
        this.line.dip(this.at, -1.6);
        this.world.add(Object.assign(b, { x: clamp(x, b.w / 2, this.box.clientWidth - b.w / 2), y, vx: (this.box.clientWidth / 2 - x) * 1.5 + 60, vy: 120 }));
        this.msg.textContent = 'Not that one yet. Play the line again and listen for the next word.';
      }
    };
    const sx = spring(x, (q) => { x = q; paint(); }, { eps: 0.3 }), sy = spring(y, (q) => { y = q; paint(); if (Math.abs(q - ty) < 10) land(); }, { eps: 0.3 });
    sx.to(tx, { z: 0.9, r: 0.3, v: vx }); sy.to(ty, { z: 0.9, r: 0.3, v: vy, onRest: land });
  }
  /** Help: the next word goes up by itself. The line then counts as built with help: not right, but not wrong either */
  help() {
    if (this.done || this.flying) return;
    const b = this.world.bodies.find((x) => this.same(x.word));
    if (!b) return;
    this.helped = true;
    this.place(b);
  }
  win() {
    for (const b of [...this.world.bodies]) this.world.remove(b);
    const ok = !this.helped && !this.tries;
    this.settle(ok, ok ? 'Right, first time' : 'You built the line');
  }

  // ---------- the answer ----------
  /** The strong moment: the sheet takes the colour of this part, the whole line rings and is heard again */
  settle(ok, words) {
    const { q, t } = this;
    this.done = true;
    const r = this.results[this.n] = ok ? 'ok' : q.kind === 'build' ? 'part' : 'no'; // part: built, with help or after a wrong tile
    this.how[this.n] = { ok: 'Right', no: 'Not quite', part: this.helped ? 'With help' : 'After another try' }[r];
    if (ok) this.score++;
    this.dots.children[this.n].className = r;
    this.card.dataset.done = 'true';
    this.card.dataset.r = r;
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
    this.msg.textContent = ok ? '' : q.kind === 'build' ? this.helped ? 'With help. Next time without.' : 'Built after another try.' : 'This is the line you heard.';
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
      h('ul.results', {}, this.qs.map((q, k) => h('li', { 'data-r': this.results[k] }, h('span.res-mark', {}, this.results[k] === 'part' ? h('i.res-half', { 'aria-hidden': 'true' }) : svg(this.results[k] === 'ok' ? 'check' : 'cross')),
        h('div', {}, h('p.res-how', {}, this.how[k]), texts(lineText(this.scene.lines[q.line], this.v))),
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
