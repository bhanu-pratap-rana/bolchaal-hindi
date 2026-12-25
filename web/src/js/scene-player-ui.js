// Player bar (plan 6.1): one DOM, two layouts chosen in CSS.
// Phone: row 1 (44 px) is the now-speaking line over a 4 px track, and the whole row is the slider; row 2 (56 px) holds
// previous, Play, next, replay line and speed. 768 px and up: one row. Below 480 px of height: static, in the page flow.
// The scene controller owns the audio and decides the state; this module only draws it and never announces anything.
import { fmtTime, h, markEl } from './util.js';

export const ICON = {
  play: '<path d="M8 5v14l11-7z"/>', pause: '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>',
  prev: '<path d="M6 6v12M18 6l-9 6 9 6z"/>', next: '<path d="M18 6v12M6 6l9 6-9 6z"/>',
  replay: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/>', flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
};
export function svg(name, fill = false) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  if (fill) s.style.cssText = 'fill:currentColor;stroke:none';
  s.innerHTML = ICON[name];
  return s;
}

// State labels: existing strings only. A state's label sits in .nl, its detail in .nt (tests read .player .nt).
const LABEL = { paused: 'Paused', finished: 'Finished', turn: 'Your turn' };
const DETAIL = { loading: 'Loading the conversation…', error: 'Audio didn\'t load', ready: 'Press play to start',
  finished: 'Play again, or try Speak or Check' };

export class PlayerBar {
  constructor({ speed, onToggle, onStep, onReplay, onSpeed, onSeek }) {
    this.playBtn = h('button.play', { type: 'button', 'aria-label': 'Play', onclick: onToggle }, svg('play', true));
    this.segs = h('div.segs', { 'aria-hidden': 'true' });
    this.head = h('span.playhead', { 'aria-hidden': 'true' });
    this.range = h('input', { type: 'range', min: '0', max: '1000', value: '0', step: '1', 'aria-label': 'Position in the conversation',
      oninput: () => onSeek(this.range.value / 1000) });
    this.mk = h('span.nmk');
    this.nn = h('span.nn'); this.nv = h('span.nv'); this.nl = h('span.nl'); this.nt = h('span.nt');
    this.now = h('div.now', { 'data-state': 'loading' }, this.mk, this.nn, this.nv, this.nl, this.nt);
    this.timeEl = h('span.time', {}, '0:00 / 0:00');
    this.speedBtn = h('button.speed', { type: 'button', onclick: onSpeed });
    this.setSpeed(speed);
    this.el = h('section.player', { 'aria-label': 'Player' }, h('div.player-in', {},
      h('div.timeline', {}, this.now, h('div.track', { 'aria-hidden': 'true' }, this.segs, this.head), this.range),
      h('div.controls', {},
        h('div.ctl-main', {},
          h('button.icon-btn', { type: 'button', 'aria-label': 'Previous line', 'aria-keyshortcuts': 'J', onclick: () => onStep(-1) }, svg('prev')),
          this.playBtn,
          h('button.icon-btn', { type: 'button', 'aria-label': 'Next line', 'aria-keyshortcuts': 'L', onclick: () => onStep(1) }, svg('next')),
          h('button.icon-btn', { type: 'button', 'aria-label': 'Replay this line', 'aria-keyshortcuts': 'R', onclick: onReplay }, svg('replay'))),
        h('div.ctl-side', {}, this.speedBtn, this.timeEl)),
      h('p.keys', {}, 'Keyboard: Space plays or pauses, J and L move a line, R replays the line.')));
  }

  setPlaying(playing) {
    this.playBtn.replaceChildren(svg(playing ? 'pause' : 'play', true));
    this.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }
  setDisabled(off) { this.playBtn.disabled = off; }
  setSpeed(n) {
    this.speedBtn.textContent = `${n}×`;
    this.speedBtn.setAttribute('aria-label', `Speed ${n} times`);
  }
  /** The rate the audio element actually applies (checked by tests) */
  setRate(r) { this.speedBtn.dataset.rate = String(r); }

  /** One track segment per line, in the speaker's colour, so the track shows line boundaries */
  segments(cues, duration, colorOf) {
    this.segEls = cues.map(([a], i) => h('i', { style: { '--c': colorOf(i), flex: `${((cues[i + 1]?.[0] ?? duration) - a) / duration} 1 0` } }));
    this.segs.replaceChildren(...this.segEls);
  }

  progress({ t, d, i, p, n }) {
    if (document.activeElement !== this.range) this.range.value = String(Math.round((t / d) * 1000) || 0);
    this.range.setAttribute('aria-valuetext', `Line ${Math.max(1, i + 1)} of ${n}, ${fmtTime(t)}`);
    this.head.style.setProperty('--x', `${Math.min(100, (t / d) * 100) || 0}%`);
    this.timeEl.textContent = `${fmtTime(t)} / ${fmtTime(d)}`;
    this.segEls?.forEach((s, j) => {
      s.classList.toggle('past', j < i);
      if (j === i) s.style.setProperty('--p', p.toFixed(3)); else s.style.removeProperty('--p');
    });
  }

  /**
   * state: loading | error | ready | playing | paused | finished | turn
   * who: { mark, you, color, name, voice } for the speaker; count: "Line 2 of 5"; text: the line, or a state's detail
   */
  show(state, { who, count = '', text, lang } = {}) {
    this.now.dataset.state = state;
    this.now.style.setProperty('--c', who?.color || 'var(--syahi-3)');
    this.mk.replaceChildren(...(who ? [markEl(who.mark, who.you)] : []));
    const named = who && state !== 'turn';
    this.nn.textContent = named ? who.name : '';
    this.nv.textContent = named ? who.voice : '';
    this.nl.textContent = LABEL[state] ?? count;
    this.nt.textContent = text ?? DETAIL[state] ?? '';
    if (lang) this.nt.lang = lang; else this.nt.removeAttribute('lang');
  }

  /** Height the bar covers at the bottom of the viewport: 0 when hidden or in the page flow */
  coverHeight() {
    if (this.el.hidden || !this.el.isConnected || getComputedStyle(this.el).position !== 'fixed') return 0;
    return this.el.getBoundingClientRect().height;
  }
}
