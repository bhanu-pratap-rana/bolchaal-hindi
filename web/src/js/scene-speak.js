// The learner's turn in Speak. The sheet shows an empty headline and the English; your voice raises bars on that headline,
// then the bars of the take can be slid along those of the AI voice. The recording never leaves the device (js/record.js).
import { announce, fmtTime, h } from './util.js';
import { MAX_TAKE, micErrorMessage } from './record.js';
import { drawBars, levelAt, micMeter, peaks, takeEnvelope } from './bars.js';
import { buzz, clamp, drag } from './physics.js';
import { svg } from './icons.js';

const HOLD = 550;       // ms: a longer press on the microphone key is "hold to talk" and ends when it is let go
const LOUD = 0.22;      // where speech starts in a level curve
const HZ = 40;

/**
 * Actions follow the state, one orange key each time. turn: Record myself, then Next line once the model has been heard;
 * recording: only Stop; recorded: Play mine, then the AI voice. Without a microphone "Hear it" leads.
 * o: { recorder (or null), en, page (its sheet, js/scene-deck.js), line (hanging phrase), stock (colour), model() -> { env, from, to } | null,
 *      onHear, onReveal, onDone, onPractised, pause() }
 */
export class Turn {
  constructor(o) {
    Object.assign(this, o);
    this.canRecord = !!o.recorder; this.modelHeard = false; this.run = 0; this.open = true;
    this.status = h('p.msg');
    this.wordsBtn = h('button.link-btn', { type: 'button', onclick: () => { this.reveal(); this.focus(); } }, 'Show the words');
    this.acts = h('div.turn-acts');
    this.strip = h('div.compare', { hidden: true });
    this.el = h('div.turn.panel-in', { role: 'group', 'aria-label': 'Your turn' }, this.top = h('div.turn-top', {}, this.status, this.wordsBtn), this.strip, this.acts);
    const button = (label, onclick, icon) => h('button.btn', { type: 'button', onclick }, icon ? svg(icon) : null, label);
    const talk = (label, icon, attrs, ...more) => h('button.btn.talk', { type: 'button', ...attrs }, h('span.face', { 'aria-hidden': 'true' }, h('i.swell'), svg(icon)), h('span', {}, label), more);
    this.rec = talk('Record myself', 'mic', { onpointerdown: (e) => { if (!e.button) this.hold(e); }, onclick: () => this.record() });
    this.clock = h('span.rec-time', { 'aria-hidden': 'true' });
    this.stop = talk('Stop recording', 'stop', { onclick: () => this.recorder.stop() }, this.clock);
    this.stop.classList.add('rec-stop');
    this.hear = button('Hear it', () => this.onHear(), 'play');
    this.again = button('Record again', () => this.record(), 'mic');
    this.compare = button('Play mine, then the AI voice', () => this.both());
    this.goOn = button('Next line', () => { this.reveal(); this.onDone(); });
    this.bars = h('canvas.own-bars', { 'aria-hidden': 'true' });
  }
  start() {
    this.page.append(this.bars);
    // the English line is on the sheet; a screen reader hears it as part of the message
    this.show('turn', 'Your turn. Say it in Hindi, then hear how it sounds.', `Your turn. Say “${this.en}” in Hindi, then hear how it sounds.`);
  }
  focus() { this.acts.querySelector('.hot')?.focus({ preventScroll: true }); }
  reveal() { this.onReveal(); this.wordsBtn.hidden = true; }
  /** The model is about to be heard, from here, the sheet or the list */
  heard() { this.reveal(); this.modelHeard = true; this.paint(); }
  idle() { if (this.state === 'recorded') this.status.textContent = this.after; }

  paint() {
    const { state } = this;
    const lead = state === 'recording' ? this.stop : this.modelHeard ? this.goOn : state === 'recorded' ? this.compare : this.canRecord ? this.rec : this.hear;
    const order = state === 'recording' ? [this.stop] : state === 'recorded' ? [this.compare, this.goOn] : this.canRecord ? [this.hear, this.rec, this.goOn] : [this.hear, this.goOn];
    for (const b of [this.rec, this.hear, this.compare, this.again, this.goOn, this.stop]) b.classList.toggle('hot', b === lead);
    if (order.length !== this.acts.children.length || order.some((b, k) => this.acts.children[k] !== b)) this.acts.replaceChildren(...order);
    if (state === 'recorded') this.top.append(this.again); else this.again.remove();
    return lead;
  }
  show(state, msg, spoken = msg) {
    this.state = this.el.dataset.state = state;
    this.strip.hidden = state !== 'recorded' || !this.strip.children.length;
    this.wordsBtn.hidden = state !== 'turn' || this.page.dataset.hidden === 'false';
    const lead = this.paint();
    this.status.textContent = msg;
    announce(spoken);
    lead.focus({ preventScroll: true });
  }

  /** Keep the key down and talk; let go and it stops. A short press is the plain switch. */
  hold(e) {
    const t0 = performance.now(), up = () => { for (const n of ['pointerup', 'pointercancel']) removeEventListener(n, up); if (performance.now() - t0 > HOLD) Promise.resolve(this.starting).then(() => this.recorder.active && this.recorder.stop()); };
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, up);
    if (e.pointerType) this.record();
  }
  record() { return (this.starting ||= this.begin().finally(() => { this.starting = null; })); }
  async begin() {
    this.pause();
    this.run++;
    try { await this.recorder.start(); } catch (err) {
      if (!this.open) return;
      this.canRecord = false;
      this.show('turn', micErrorMessage(err));
      return;
    }
    if (!this.open) { this.recorder.discard(); return; }
    this.strip.replaceChildren();
    this.show('recording', 'Recording… say the line, then press Stop.');
    this.listen();
    this.follow();
  }
  /** The take also ends by itself after MAX_TAKE seconds, so the page follows the recorder, not the Stop button */
  async follow() {
    const from = performance.now();
    const tick = setInterval(() => { this.clock.textContent = `${fmtTime(Math.min(MAX_TAKE, Math.floor((performance.now() - from) / 1000)))} / ${fmtTime(MAX_TAKE)}`; }, 200);
    this.endClock = () => clearInterval(tick);
    const url = await this.recorder.done;
    this.endClock(); this.deafen?.();
    if (!url || !this.open) return;
    this.onPractised();
    this.after = 'Recorded. Now hear yours next to the AI voice.';
    this.show('recorded', this.after);
    const take = await takeEnvelope(url);
    if (this.open && take && this.recorder.url === url) this.lineUp(take);
  }

  /** Your voice on the empty headline, newest at the right */
  listen() {
    let meter;
    try { meter = micMeter(this.recorder.stream); } catch { return; }
    const { line, bars, page } = this, got = [];
    let last = 0, raf = 0;
    const place = () => { // the bars stand on the string, wherever the phrase hangs on this sheet
      const y = page.say.offsetTop + line.rows[0].y0 - line.th / 2 - page.inner.scrollTop;
      bars.style.height = `${Math.max(24, Math.round(y))}px`;
    };
    const frame = (t) => {
      raf = requestAnimationFrame(frame);
      const k = meter.level();
      line.hum(k);
      this.stop.style.setProperty('--swell', (1 + k * 0.5).toFixed(3));
      if (t - last < 1000 / HZ) return;
      last = t; got.push(k); place();
      const n = Math.floor(bars.clientWidth / 6);
      drawBars(bars, got.slice(-n), { step: 6, width: 4 });
    };
    raf = requestAnimationFrame(frame);
    this.deafen = () => { cancelAnimationFrame(raf); meter.stop(); line.hum(0); this.deafen = null; this.stop.style.removeProperty('--swell'); };
  }

  /** Your bars over the AI voice's, on one time scale. Slide yours; near the best fit they click into place. */
  lineUp(take) {
    drawBars(this.bars, []); this.bars.getContext('2d')?.clearRect(0, 0, 9999, 9999);
    const model = this.model();
    if (!model?.env) return; // no loudness of the voice yet (Save-Data, slow network): the ear is enough
    const mine = Array.from(take.v), theirs = Array.from({ length: Math.ceil((model.to - model.from) * HZ) }, (_, i) => levelAt(model.env, model.from + i / HZ));
    const first = (v) => Math.max(0, v.findIndex((k) => k > LOUD)), last = (v) => v.length - Math.max(0, [...v].reverse().findIndex((k) => k > LOUD));
    const a = first(mine), cut = mine.slice(a, Math.max(a + 4, last(mine))), b = first(theirs), ref = theirs.slice(b, Math.max(b + 4, last(theirs)));
    const mc = h('canvas.mine', { 'aria-hidden': 'true' }), tc = h('canvas.theirs', { 'aria-hidden': 'true' });
    const slider = h('input', { type: 'range', min: '-100', max: '100', value: '0', 'aria-label': 'Move your bars along the voice' });
    const lane = h('div.lane', {}, tc, mc, slider);
    this.strip.replaceChildren(h('div.legend', {}, h('b.l-you', {}, 'You'), h('span', {}, 'Slide your bars along the voice’s. They show rhythm only.'), h('b.l-ai', {}, 'AI voice')), lane);
    this.strip.hidden = false;
    const W = lane.clientWidth, sec = Math.max(cut.length, ref.length) / HZ * 1.3, step = 5, per = (W / sec) / HZ; // px for one value
    const canvas = (c, v) => { const w = Math.max(step * 3, v.length * per); c.style.width = `${w}px`; drawBars(c, peaks({ hz: HZ, v }, 0, v.length / HZ, Math.floor(w / step)), { step, width: 3 }); return w; };
    const tw = canvas(tc, ref), mw = canvas(mc, cut), home = (W - tw) / 2;
    tc.style.left = `${home}px`;
    let best = 0, top = -1;
    for (let d = -20; d <= 20; d++) { let s = 0; for (let i = 0; i < cut.length; i++) s += cut[i] * (ref[i + d] || 0); if (s > top) { top = s; best = d; } }
    const fit = home + best * per, lo = Math.min(0, W - mw), hi = Math.max(0, W - mw);
    const say = (x) => { slider.value = String(clamp(Math.round((x - fit) / 4), -100, 100)); const s = (x - fit) / per / HZ; slider.setAttribute('aria-valuetext', Math.abs(s) < 0.03 ? 'In line' : `${Math.abs(s).toFixed(1)} seconds ${s > 0 ? 'late' : 'early'}`); lane.dataset.fit = String(Math.abs(x - fit) < 1); };
    const d = drag(mc, { axis: 'x', bounds: { l: Math.min(lo, fit), r: Math.max(hi, fit) }, render: (x) => { mc.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`; },
      snap: (k) => { const at = Math.abs(k.x - fit) < 18 ? fit : k.x; if (at === fit) { buzz(8); this.line.strum(0.6); } return { x: at, y: 0 }; }, onMove: (x) => say(x) });
    this.offDrag = () => d.destroy();
    slider.addEventListener('input', () => { const x = fit + Number(slider.value) * 4; d.set({ x: Math.abs(x - fit) < 3 ? fit : x }); });
    d.set({ x: Math.abs(lo - fit) > 30 && lo < fit ? Math.max(lo, fit - W * 0.12) : Math.min(hi, fit + W * 0.12) });
  }

  async both() {
    const run = ++this.run;
    this.pause();
    this.status.textContent = 'Your version…';
    await this.recorder.play();
    if (!this.open || run !== this.run) return;
    this.status.textContent = 'The AI voice…';
    this.onHear();
  }

  close() {
    this.open = false; this.run++;
    this.endClock?.(); this.deafen?.(); this.offDrag?.();
    this.recorder?.discard();
    this.bars.remove(); this.el.remove();
  }
}
