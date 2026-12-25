// The signature of the design: a phrase that hangs from its own headline (the shirorekha), and the headline is a string.
// Press a word and it dips; hold the phrase and it repeats; pull it down and it slows; let go and a wave runs along the string.
// Under it sit the Roman and the English, and the Roman is lit word by word together with the Hindi.
// The voice itself is played elsewhere (js/voice.js or the scene's own ScenePlayer); this module only shows and is held.
import { buzz, clamp, hand, reduced, tracker } from './physics.js';
import { onSettings, settings } from './state.js';

const SHIRO = 0.59;      // height of the headline above the baseline in Anek Devanagari, in em
const PULL = 0.36;       // how far a phrase can be pulled, in em. The room for it is always reserved, so the Roman and English stand still
const SLOWEST = 0.6;     // playback rate at full stretch
const S = 1 / 240;
const STOP = /[।॥!]$/;   // a full stop that hangs from the string would read as the vowel ा, so the string is cut there
const OPEN = /[थधभ]/;   // letters with an opening in the headline. A string across it would make them य, घ and म, so there the word shows its own
const BAR = [0.32, 0.42, 0.62, 1, 0.62, 0.42, 0.32];
const LONG = 70;         // characters; longer lines are set in the text weight, smaller
const NS = 'http://www.w3.org/2000/svg';

// One frame loop for every phrase on the page; it stops when all of them hang still
const live = new Set();
let raf = 0, last = 0;
const loop = (t) => {
  const dt = last ? clamp((t - last) / 1000, 0, 0.05) : 1 / 60;
  last = t;
  raf = requestAnimationFrame(loop);
  for (const l of live) if (!l.tick(dt)) live.delete(l);
  if (!live.size) { cancelAnimationFrame(raf); raf = last = 0; }
};
const wake = (l) => { live.add(l); raf ||= requestAnimationFrame(loop); };
const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
const part = (tag, cls) => { const e = document.createElementNS(NS, tag); if (cls) e.setAttribute('class', cls); return e; };

let ascent = 0; // how high Latin capitals stand, in em, measured once from the loaded font
const latinTop = (font) => {
  if (ascent) return ascent;
  const x = document.createElement('canvas').getContext('2d');
  x.font = font.replace(/[\d.]+px/, '100px');
  const m = x.measureText('Hkdl').actualBoundingBoxAscent / 100;
  if (document.fonts?.status !== 'loading') ascent = m;
  return m;
};

/**
 * hang(host, text, opt): fills host with a hanging phrase and returns the HangingLine.
 *   text: { hi, roman, en }. The script setting decides what hangs: Hindi with Roman under it, Hindi alone, or the Roman
 *         itself in large type. A change of the setting redraws it in place.
 *   opt: max, min   largest and smallest type size in px (defaults follow the width of the page and the length of the line)
 *        rows, maxH most rows, most height in px (pulled: with the room for a full pull)
 *        bars       voice bars on the string (true)
 *        bleed      the string runs to both edges of the nearest [data-sheet] (true)
 *        ghost      words start as empty places (Check): fill(i) shows one, slot(i) marks the next
 *        silent     only the headline, no Roman or English under it (titles)
 *        word       (word, i) => null | { label, onclick }: makes that word a button, e.g. for its meaning
 */
export function hang(host, text, opt = {}) { return new HangingLine(host, text, opt); }

export class HangingLine {
  constructor(host, text, opt = {}) {
    this.host = host;
    this.o = { bars: true, bleed: true, ghost: false, silent: false, ...opt };
    host.classList.add('hang');
    this.times = null;
    this.set(text);
    let w0 = 0;
    this.ro = new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w && w !== w0) { const first = !w0; w0 = w; if (!first || !this.geo) this.fit(); } });
    this.ro.observe(host);
    this.onFonts = () => { if (host.isConnected) this.fit(); };
    document.fonts?.addEventListener?.('loadingdone', this.onFonts); // the first paint may use a fallback font
    this.offSettings = onSettings((k) => { if (!host.isConnected) this.destroy(); else if (k === 'script') this.set(this.text); else if (k === 'english') this.fit(); });
  }

  /** New words in the same place */
  set(text) {
    const { host, o } = this;
    this.text = text;
    this.latin = settings.script === 'roman' && !!text.roman;
    const shown = this.latin ? text.roman : text.hi;
    const words = this.words = shown.trim().split(/\s+/);
    this.n = words.length;
    this.long = shown.length > LONG;
    host.classList.toggle('is-long', this.long);
    host.classList.toggle('is-roman', this.latin);
    host.classList.remove('talking');
    this.box = el('div', 'hang-line');
    this.p = el('p');
    this.p.lang = this.latin ? 'hi-Latn' : 'hi';
    this.el = words.map((w, i) => {
      const act = o.word?.(w, i);
      const e = el(act ? 'button' : 'span', o.ghost ? 'hw ghost' : 'hw');
      if (act) { e.type = 'button'; if (act.label) e.setAttribute('aria-label', act.label); e.addEventListener('click', act.onclick); }
      e.textContent = w;
      return e;
    });
    this.el.forEach((e, i) => this.p.append(...(i ? [' ', e] : [e])));
    this.svg = part('svg', 'wire'); this.svg.setAttribute('aria-hidden', 'true');
    this.box.append(this.p, this.svg);
    this.under = [];
    this.ro2 = null;
    if (!o.silent) {
      if (!this.latin && text.roman && settings.script !== 'hindi') {
        const ro = el('p', 'hang-ro'); ro.lang = 'hi-Latn';
        this.ro2 = text.roman.trim().split(/\s+/).map((w) => { const e = el('span', 'rw'); e.textContent = w; return e; });
        this.ro2.forEach((e, i) => ro.append(...(i ? [' ', e] : [e])));
        this.under.push(ro);
      }
      if (text.en) { const en = el('p', 'hang-en'); en.textContent = text.en; this.under.push(en); }
    }
    host.replaceChildren(this.box, ...this.under);
    this.y = new Float64Array(this.n); this.v = new Float64Array(this.n);
    this.held = -1; this.level = this.lv = 0; this.active = -1; this.geo = null;
    this.fit();
  }

  // ---------- size: as large as the width, the rows and the height allow ----------
  fit() {
    const { p, host } = this, W = host.clientWidth;
    if (!W || !p.isConnected) return this;
    const wide = innerWidth >= 700, len = this.words.join(' ').length;
    const max = this.o.max && !this.long ? this.o.max : this.long ? (wide ? 46 : 27) : wide ? 150 : Math.min(160, innerWidth * 0.215);
    const min = Math.min(max, this.o.min ?? (wide ? 28 : 22)), rows = this.long ? 99 : this.o.rows ?? (len > 34 ? 4 : 3), maxH = this.o.maxH ?? 1e4;
    const ok = (s) => {
      p.style.fontSize = `${s}px`;
      return new Set(this.el.map((e) => e.offsetTop)).size <= rows && p.offsetHeight + (this.o.pulled ? s * PULL : 0) <= maxH && this.el.every((e) => e.offsetWidth <= p.clientWidth);
    };
    let lo = min, hi = max;
    if (ok(hi)) lo = hi; else while (hi - lo > 1) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
    ok(Math.floor(lo));
    while (lo > 14 && this.el.some((e) => e.offsetWidth > p.clientWidth)) ok(--lo); // one very long word on a narrow phone
    return this.layout();
  }

  layout() {
    const { p } = this, css = getComputedStyle(p);
    this.fs = parseFloat(css.fontSize);
    this.host.style.setProperty('--pull', `${Math.round(this.fs * PULL)}px`); // the room below, reserved in css/base.css
    const probe = el('i'); probe.style.cssText = 'display:inline-block;width:0;height:0';
    this.el[0].append(probe); const base = probe.offsetTop + probe.offsetHeight; probe.remove();
    this.th = Math.max(2, (this.long ? 0.094 : 0.1075) * this.fs * (this.latin ? 0.72 : 1));
    this.sh = this.latin ? base - latinTop(css.font) * this.fs - this.th * 0.5 : base - SHIRO * this.fs;
    this.geo = this.el.map((e) => ({ l: e.offsetLeft + p.offsetLeft, t: e.offsetTop + p.offsetTop, w: e.offsetWidth }));
    const ink = document.createElement('canvas').getContext('2d'); ink.font = css.font;
    // h: how much of an open or stopped word is letters
    this.geo.forEach((g, i) => { const w = this.words[i], seen = !this.latin && !this.el[i].classList.contains('ghost'); g.stop = seen && STOP.test(w); g.open = seen && OPEN.test(w); /* an empty place gives no letter away */ g.h = g.stop || g.open ? ink.measureText(w.replace(/[^\p{L}\p{M}]+$/u, '')).width / (ink.measureText(w).width || 1) - (g.stop ? this.th * 0.6 / g.w : 0) : 0; }); // the round end of the string stays clear of the stop
    this.rows = [];
    this.geo.forEach((g, i) => { const r = this.rows.at(-1); g.x = g.l + g.w / 2; if (r && Math.abs(r.t - g.t) < 4) r.i.push(i); else this.rows.push({ t: g.t, i: [i] }); });
    this.el.forEach((e) => { e.style.transformOrigin = `50% ${this.sh}px`; });
    const { box, fs } = this, sheet = this.host.closest('[data-sheet]') ?? this.host;
    // offsets, not client rects, so a turned or scaled sheet still measures true
    let ox = 0; for (let e = box; e && e !== sheet; e = e.offsetParent) ox += e.offsetLeft;
    this.svg.replaceChildren();
    this.rows.forEach((r, k) => {
      const f = this.geo[r.i[0]], z = this.geo[r.i.at(-1)];
      r.y0 = r.t + this.sh;
      r.a = !k && this.o.bleed ? -ox - 4 : f.l - 0.02 * fs;
      r.b = !k && this.o.bleed ? sheet.offsetWidth - ox + 4 : z.l + z.w + 0.02 * fs;
      r.path = part('path'); r.path.setAttribute('stroke-width', this.th); this.svg.append(r.path);
    });
    this.bars = [];
    if (this.o.bars) this.placeBars(sheet.offsetWidth - ox - 14);
    this.draw();
    return this;
  }
  /** Seven bars on a free run of the string, never over a word: after the last word of the first row with room, or none at all.
      They stay clear of the row above, and of what stands over the phrase */
  placeBars(right) {
    const { fs, host } = this, u = Math.max(3.4, fs * 0.062), gap = u * 1.95, wide = gap * 6 + u, prev = host.previousElementSibling;
    const over = Math.min(0.5 * fs, prev ? host.offsetTop - prev.offsetTop - prev.offsetHeight : host.offsetTop); // free height above the phrase
    const k = this.rows.findIndex((r) => { const z = this.geo[r.i.at(-1)]; return right - z.l - z.w > wide + 0.5 * fs; }), r = this.rows[k];
    if (!r) return;
    const z = this.geo[r.i.at(-1)], x = z.l + z.w + 0.3 * fs, top = this.sh + (k ? 0 : Math.max(0, over - 3)) - this.th / 2 - u / 2 - 1;
    if (k || !this.o.bleed) { r.b = x + wide + 0.1 * fs; r.on = true; } // a shorter row: its string goes on under the bars
    this.barRow = r; this.barTop = top;
    BAR.forEach((h, j) => {
      const b = part('line', j === 3 ? 'now' : ''); b.setAttribute('stroke-width', u); this.svg.append(b);
      this.bars.push({ el: b, x: x + u / 2 + j * gap, h: h * fs * 0.4 });
    });
  }

  // ---------- the string ----------
  /** Height of a row's string at x */
  sag(r, x) {
    let px = r.a, py = 0;
    for (const i of r.i) { const g = this.geo[i]; if (x <= g.x) return py + (this.y[i] - py) * clamp((x - px) / (g.x - px || 1), 0, 1); px = g.x; py = this.y[i]; }
    return py * clamp(1 - (x - px) / (r.b - px || 1), 0, 1);
  }
  tick(dt) {
    if (!this.host.isConnected || !this.geo) return false;
    if (reduced()) { if (this.held < 0) { this.y.fill(0); this.v.fill(0); } this.level = this.lv; this.draw(); return false; }
    const K = 270, T = 900, C = 5.2, { y, v } = this, low = this.fs * PULL;
    for (this.acc = (this.acc ?? 0) + dt; this.acc >= S; this.acc -= S) {
      this.rows.forEach((r, k) => {
        const above = this.rows[k - 1];
        r.i.forEach((i, j) => {
          if (i === this.held) return;
          const L = r.i[j - 1], R = r.i[j + 1], rest = above ? 0.92 * Math.max(0, this.sag(above, this.geo[i].x)) : 0;
          v[i] += (K * (rest - y[i]) + T * 0.8 * ((L == null ? rest : y[L]) - y[i]) + T * 0.8 * ((R == null ? rest : y[R]) - y[i]) - C * v[i]) * S;
        });
      });
      for (let i = 0; i < this.n; i++) if (i !== this.held) { y[i] += v[i] * S; if (y[i] > low) { y[i] = low; v[i] *= -0.3; } } // never past the reserved room
    }
    this.level += (this.lv - this.level) * Math.min(1, dt * 28);
    let calm = this.held < 0 && this.active < 0 && Math.abs(this.lv - this.level) < 0.004;
    for (let i = 0; calm && i < this.n; i++) if (Math.abs(y[i]) > 0.06 || Math.abs(v[i]) > 1.5) calm = false;
    if (calm) { y.fill(0); v.fill(0); this.level = this.lv; this.acc = 0; }
    this.draw();
    return !calm;
  }
  draw() {
    if (!this.geo) return;
    const { fs } = this, f = (n) => n.toFixed(1), g2 = (n) => n.toFixed(2);
    for (const r of this.rows) {
      const { y0 } = r, n = r.i.length, free = r !== this.rows[0] || !this.o.bleed;
      let d = `M${f(r.a)} ${y0}`, px = r.a, py = y0, ps = 0, cut = false;
      r.i.forEach((i, j) => {
        const g = this.geo[i], y = this.y[i];
        const L = j ? this.geo[r.i[j - 1]].x : r.a, yl = j ? this.y[r.i[j - 1]] : free ? y : 0;
        const R = j < n - 1 ? this.geo[r.i[j + 1]].x : r.b, yr = j < n - 1 ? this.y[r.i[j + 1]] : free && !r.on ? y : 0;
        const m = clamp((yr - yl) / (R - L || 1), -0.5, 0.5), a = Math.atan(m), h = (g.w / 2) * Math.cos(a), q = (g.w / 2) * Math.sin(a);
        this.el[i].style.transform = Math.abs(y) < 0.03 && Math.abs(a) < 1e-4 ? '' : `translate3d(0,${g2(y)}px,0) rotate(${a.toFixed(4)}rad)`;
        const x1 = g.x - h, y1 = y0 + y - q, x2 = g.x + h, y2 = y0 + y + q, c = Math.max(0, x1 - px) / 3;
        const mid = `${f(x1 + (x2 - x1) * g.h)} ${g2(y1 + (y2 - y1) * g.h)}`;
        // over the word: all of it, or all but its open letters, or up to its full stop
        const over = (g.open ? `M${mid}` : g.stop ? `L${mid}` : '') + (g.stop ? '' : `L${f(x2)} ${g2(y2)}`);
        if (!j && free) d = `M${f(x1 - 0.02 * fs)} ${g2(y1)}${over}`;
        else if (cut) d += `M${f(x1)} ${g2(y1)}${over}`;
        else d += `C${f(px + c)} ${g2(py + c * ps)} ${f(x1 - c)} ${g2(y1 - c * m)} ${f(x1)} ${g2(y1)}${over}`;
        px = x2; py = y2; ps = m; cut = g.stop;
      });
      if (cut) { px += 0.18 * fs; d += `M${f(px)} ${g2(py)}`; }
      const c = Math.max(0, r.b - px) / 3;
      r.path.setAttribute('d', free && !r.on ? cut ? d : `${d}l${f(0.02 * fs)} 0` : `${d}C${f(px + c)} ${g2(py + c * ps)} ${f(r.b - c)} ${y0} ${f(r.b)} ${y0}`);
    }
    if (!this.bars.length) return;
    const r = this.barRow, t = performance.now() / 1000, l = this.level;
    this.bars.forEach((b, j) => {
      const y = r.y0 + this.sag(r, b.x), h = b.h * (0.55 + (l ? l * (1.05 + (reduced() ? 0 : 0.35 * Math.sin(t * 17 + j * 2.1))) : 0));
      b.el.setAttribute('x1', f(b.x)); b.el.setAttribute('x2', f(b.x)); b.el.setAttribute('y1', f(y)); b.el.setAttribute('y2', f(y - Math.min(this.barTop, this.th / 2 + Math.max(3, h))));
    });
  }

  // ---------- touch ----------
  /** Knock word i down a little */
  dip(i, power = 1) { if (reduced() || !(i in this.v)) return; this.v[i] += this.fs * 2.6 * power; wake(this); }
  /** A wave through the whole sentence */
  strum(power = 1) { if (reduced()) return; for (let i = 0; i < this.n; i++) setTimeout(() => this.dip(i, power), i * 45); }
  /** The word nearest to a point on the screen */
  near(cx, cy) {
    if (!this.geo) return 0;
    const b = this.box.getBoundingClientRect(), k = b.width / this.box.offsetWidth || 1, x = (cx - b.left) / k, y = (cy - b.top) / k, rh = this.p.offsetHeight / this.rows.length;
    let best = 1e9, at = 0;
    this.geo.forEach((g, i) => { const d = Math.max(0, Math.abs(x - g.x) - g.w / 2) + 2 * Math.max(0, Math.abs(y - g.t - rh / 2) - this.fs * 0.6); if (d < best) { best = d; at = i; } });
    return at;
  }
  grab(i) { this.held = i; this.y0 = this.y[i]; this.v[i] = 0; this.tr = tracker(); wake(this); }
  /** Pull the held word dy px down. Follows the finger, then stiffens, and never passes the reserved room. Returns the stretch, 0..1 */
  pull(dy, t) {
    const raw = this.y0 + dy, lim = this.fs * (raw < 0 ? 0.2 : PULL), y = Math.sign(raw) * lim * (1 - 1 / (Math.abs(raw) * 0.95 / lim + 1));
    this.y[this.held] = y; this.tr.add(y, t); wake(this);
    return clamp(y / (lim * 0.72), 0, 1);
  }
  release(t) { const i = this.held; if (i < 0) return; this.held = -1; this.v[i] = clamp(this.tr.get(t), -4000, 4000); wake(this); }

  // ---------- the voice ----------
  /** Word times of this line: [[start, end], ...] in seconds of the scene file, one per word of the Hindi (see wordTimes) */
  setTimes(times) { this.times = times; }
  /** The voice is at `sec` in the file, with loudness `level` 0..1: light the word being spoken, in both scripts */
  at(sec, level = 0.5) {
    if (!this.times?.length) { this.speak(0, level); return; }
    let i = -1;
    while (i + 1 < this.times.length && this.times[i + 1][0] <= sec + 0.03) i++;
    this.speak(Math.max(0, i), level, this.times.length);
  }
  /** Light word i of `of` directly (0..1 level) */
  speak(i, level = 0.5, of = this.n) {
    this.lv = level;
    const to = (n) => (i < 0 ? -1 : n === of ? i : Math.min(n - 1, Math.floor(((i + 0.5) * n) / of))); // unequal word counts: by position
    const k = to(this.n);
    if (k !== this.active) {
      this.active = k;
      const paint = (els, at) => els?.forEach((e, j) => { e.classList.toggle('said', j <= at); e.classList.toggle('now', j === at); });
      paint(this.el, k); paint(this.ro2, to(this.ro2?.length || 1));
      if (k >= 0) this.dip(k, 0.4 + level * 0.5);
    }
    this.host.classList.toggle('talking', k >= 0);
    wake(this);
  }
  /** The voice has stopped: every word back to full ink */
  hush() {
    this.active = -1; this.lv = 0;
    this.host.classList.remove('talking');
    for (const e of [...this.el, ...(this.ro2 || [])]) e.classList.remove('said', 'now');
    wake(this);
  }
  /** Bars without words: your own voice on an empty headline (js/bars.js micMeter) */
  hum(level) { this.lv = level; wake(this); }
  // ---------- empty places (Check, Speak) ----------
  slot(i) { this.el.forEach((e, j) => e.classList.toggle('slot', j === i)); }
  fill(i) { this.el[i]?.classList.remove('ghost', 'slot'); this.layout(); }
  /** Hide or show every word, keeping its place. Hidden words are also hidden from screen readers. */
  blank(on) { for (const e of this.el) e.classList.toggle('ghost', on); if (on) this.p.setAttribute('aria-hidden', 'true'); else this.p.removeAttribute('aria-hidden'); for (const e of this.under) if (e.classList.contains('hang-ro')) e.hidden = on; if (this.geo) this.layout(); }

  destroy() {
    live.delete(this); this.ro.disconnect(); this.offSettings?.(); this.offHold?.();
    document.fonts?.removeEventListener?.('loadingdone', this.onFonts);
  }
}

/**
 * Give a phrase its gestures. driver says what the voice does: { play({ loop }), loop(on), rate(r) } (js/voice.js makes them).
 *   tap: play once and the word dips (or onTap(i, line) if given) | hold: repeat until let go | pull down: slower with the stretch.
 * Everything here also has a key: see holdKeys() in js/voice.js. Scrolling the page over a phrase still works.
 */
export function holdable(line, driver, { onTap, onRate, onHold } = {}) {
  const box = line.host; // stays when the words change
  box.classList.add('holdable');
  const ctx = (e) => { if (e.target.closest('.hang-line')) e.preventDefault(); };
  const down = (e) => {
    if (e.button || !e.isPrimary || !e.target.closest('.hang-line')) return;
    const ac = new AbortController(), o = { signal: ac.signal }, x0 = e.clientX, i = line.near(e.clientX, e.clientY), mouse = e.pointerType === 'mouse';
    const onButton = !!e.target.closest('button');
    let y0 = e.clientY, on = false;
    const start = () => {
      on = hand.holding = true; line.grab(i); buzz(8); box.classList.add('held');
      try { box.setPointerCapture(e.pointerId); } catch { /* gone */ }
      onHold?.(true); driver.play({ loop: true });
    };
    const timer = setTimeout(start, mouse ? 140 : 190);
    const stop = () => { ac.abort(); clearTimeout(timer); };
    addEventListener('pointermove', (m) => {
      if (m.pointerId !== e.pointerId) return;
      const dx = m.clientX - x0, dy = m.clientY - y0;
      if (!on) {
        if (Math.hypot(dx, dy) < 7) return;
        if (mouse && dy > Math.abs(dx)) { clearTimeout(timer); start(); y0 = m.clientY; return; }
        stop(); return; // a scroll or a throw of the sheet, not a hold
      }
      const rate = Math.round((1 - (1 - SLOWEST) * line.pull(dy, m.timeStamp)) * 20) / 20;
      driver.rate(rate); onRate?.(rate);
    }, o);
    const up = (m) => {
      if (m.pointerId !== e.pointerId) return;
      stop();
      if (on) {
        line.release(m.timeStamp); hand.holding = false; box.classList.remove('held');
        driver.loop(false); driver.rate(null); onRate?.(null); onHold?.(false);
        // the click that follows a hold on a word button is not a press
        addEventListener('click', (c) => { if (box.contains(c.target)) { c.preventDefault(); c.stopPropagation(); } }, { capture: true, once: true, signal: AbortSignal.timeout?.(80) });
      } else if (m.type === 'pointerup' && !onButton) { line.dip(i, 1.4); if (onTap) onTap(i, line); else driver.play({ loop: false }); }
    };
    addEventListener('pointerup', up, o); addEventListener('pointercancel', up, o);
  };
  box.addEventListener('pointerdown', down); box.addEventListener('contextmenu', ctx);
  return (line.offHold = () => { box.removeEventListener('pointerdown', down); box.removeEventListener('contextmenu', ctx); box.classList.remove('holdable'); });
}

/**
 * Start and end of every word of a line, in seconds of the scene file.
 * Real times win: words = [[start, end], ...], one per displayed (space-separated) word, from the audio build
 * (variants[v].words[line]; null where the build could not tell).
 * Without them an estimate: letters laid along the voice's own energy (env from js/bars.js), so pauses do not count;
 * without env, along the time alone.
 */
export function wordTimes(hi, [a, b], { words, env } = {}) {
  const w = hi.trim().split(/\s+/);
  if (words?.length === w.length && words.every((x) => Number.isFinite(x?.[0]))) return words;
  const len = w.map((x) => x.replace(/[।,?!.ािीुूेैोौंँ्]/g, '').length + 0.8), all = len.reduce((m, x) => m + x, 0);
  const out = [];
  if (env) {
    const from = Math.floor(a * env.hz), e = Array.from(env.v.slice(from, Math.ceil(b * env.hz)), (x) => Math.max(0, x - 0.15)), sum = e.reduce((m, x) => m + x, 0);
    if (sum > 0) {
      let c = 0;
      for (const l of len) {
        let q = 0, i = 0;
        while (i < e.length && q + e[i] <= (c / all) * sum) q += e[i++];
        while (i < e.length && !e[i]) i++;
        out.push(Math.min(b, (from + i) / env.hz)); c += l;
      }
    }
  }
  if (!out.length) { let c = 0; for (const l of len) { out.push(a + (c / all) * (b - a)); c += l; } }
  return out.map((s, i) => [s, out[i + 1] ?? b]);
}
