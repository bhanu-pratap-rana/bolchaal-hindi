// Player: the conversation drawn as its own sound, with a head to drag, over one row of keys. One DOM for every size.
// The scene controller owns the audio and decides the state; this module only draws it and never announces anything.
import { svg } from './icons.js';
import { barCount, drawBars, peaks } from './bars.js';
import { fmtTime, h } from './util.js';

// A state's label sits in .nl, its detail in .nt
const LABEL = { finished: 'Finished', turn: 'Your turn' };
const DETAIL = { loading: 'Loading the conversation…', error: 'Audio didn\'t load', ready: 'Press play to start', paused: 'Paused' };
// Keyboard on the position slider: seconds with the arrows, lines with Page Up and Page Down, the two ends with Home and End
const SEEK_KEYS = { ArrowLeft: { sec: -1 }, ArrowDown: { sec: -1 }, ArrowRight: { sec: 1 }, ArrowUp: { sec: 1 },
  PageUp: { line: 1 }, PageDown: { line: -1 }, Home: { to: 0 }, End: { to: 1 } };

export class PlayerBar {
  constructor({ speed, english, onToggle, onStep, onRepeat, onSpeed, onEnglish, onList, onSeek, onSeekKey }) {
    const tool = (cls, icon, label, onclick, attrs = {}) => h(`button.tool${cls}`, { type: 'button', 'aria-label': label, onclick, ...attrs }, icon);
    this.playBtn = h('button.key.xl.play', { type: 'button', 'aria-label': 'Play', onclick: onToggle }, svg('play'));
    this.canvas = h('canvas', { 'aria-hidden': 'true' });
    this.veil = h('i.veil', { 'aria-hidden': 'true' });
    this.head = h('i.playhead', { 'aria-hidden': 'true' });
    this.range = h('input', { type: 'range', min: '0', max: '1000', value: '0', step: '1', 'aria-label': 'Position in the conversation', 'data-nodrag': '',
      oninput: () => onSeek(this.range.value / 1000),
      onpointerdown: () => { this.dragging = true; }, onpointerup: () => { this.dragging = false; }, onpointercancel: () => { this.dragging = false; },
      onkeydown: (e) => { const k = SEEK_KEYS[e.key]; if (k && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); onSeekKey(k); } } });
    this.nl = h('span.nl'); this.nt = h('span.nt');
    this.timeEl = h('span.time', {}, '0:00 / 0:00');
    this.now = h('div.now', { 'data-state': 'loading' }, this.nl, this.nt, this.timeEl);
    this.speedBtn = h('button.tool.speed', { type: 'button', onclick: onSpeed });
    this.repeatBtn = tool('.repeat', svg('repeat'), 'Repeat this line', onRepeat, { 'aria-pressed': 'false' });
    this.enBtn = tool('.eng', h('b', { 'aria-hidden': 'true' }, 'EN'), 'EN: show English', onEnglish);
    this.controls = h('div.controls', {},
      this.speedBtn, this.repeatBtn,
      tool('.prev', svg('prev'), 'Previous line', () => onStep(-1), { 'aria-keyshortcuts': 'J' }), this.playBtn,
      tool('.next', svg('next'), 'Next line', () => onStep(1), { 'aria-keyshortcuts': 'L' }),
      this.enBtn, tool('.list', svg('list'), 'All lines', onList, { 'aria-haspopup': 'dialog' }));
    this.wave = h('div.timeline', {}, h('div.wave', {}, this.canvas, this.veil, this.head), this.range);
    this.el = h('section.player', { 'aria-label': 'Player' }, this.now, this.wave, this.controls);
    this.setSpeed(speed); this.setEnglish(english);
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(this.canvas);
  }

  setPlaying(playing) {
    if (this.on === playing) return;
    this.on = playing;
    this.playBtn.replaceChildren(svg(playing ? 'pause' : 'play'));
    this.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }
  setDisabled(off) { this.playBtn.disabled = off; }
  setSpeed(n) {
    this.speedBtn.replaceChildren(h('b', {}, `${n}×`));
    this.speedBtn.setAttribute('aria-label', `Speed ${n} times`);
  }
  setEnglish(on) { this.enBtn.setAttribute('aria-pressed', String(!!on)); }
  setRepeat(on) { this.repeatBtn.setAttribute('aria-pressed', String(on)); }
  /** The rate the audio element actually applies (checked by tests) */
  setRate(r) { this.speedBtn.dataset.rate = String(r); }

  /** The shape of the conversation. mine(i): the learner's line. env: js/bars.js envelope, null until the file has arrived:
      then every line is an even block, which is what is known at that moment */
  shape(cues, duration, mine) { this.data = { cues, duration, mine }; this.env = null; this.draw(); }
  setEnvelope(env) { this.env = env; this.draw(); }
  draw() {
    if (!this.data || !this.canvas.clientWidth) return;
    const { cues, duration, mine } = this.data, n = barCount(this.canvas), css = getComputedStyle(this.canvas);
    const at = (i) => { const t = ((i + 0.5) / n) * duration; return cues.findIndex(([a, b]) => t >= a - 0.02 && t <= b); };
    const v = this.env ? peaks(this.env, 0, duration, n).map((k, i) => (at(i) < 0 ? 0 : k)) : Array.from({ length: n }, (_, i) => (at(i) < 0 ? 0 : 0.34));
    const you = css.getPropertyValue('--stock').trim(), them = css.color, gap = css.getPropertyValue('--line').trim();
    drawBars(this.canvas, v, { color: (i) => { const l = at(i); return l < 0 ? gap : mine(l) ? you : them; } });
  }

  progress({ t, d, i, n }) {
    if (!this.dragging) this.range.value = String(Math.round((t / d) * 1000) || 0);
    this.range.setAttribute('aria-valuetext', `Line ${Math.max(1, i + 1)} of ${n}, ${fmtTime(t)}`);
    this.wave.style.setProperty('--x', `${Math.min(100, (t / d) * 100) || 0}%`);
    const time = `${fmtTime(t)} / ${fmtTime(d)}`;
    if (this.timeEl.textContent !== time) this.timeEl.textContent = time;
  }

  /** state: loading | error | ready | playing | paused | finished | turn; count: "Line 2 of 5"; text: a state's detail */
  show(state, { count = '', text } = {}) {
    this.now.dataset.state = state;
    this.nl.textContent = LABEL[state] ?? count;
    this.nt.textContent = text ?? DETAIL[state] ?? '';
  }
  destroy() { this.ro.disconnect(); }
}
