// One conversation: Watch, then Speak, then Check. The person is on top, the words and one big button below.
// Sound comes from js/player.js; what the picture does follows from what is being heard (scene-video.js).
import { h, announce, toast } from '../js/util.js';
import { lineText, loadLesson } from '../js/data.js';
import { ScenePlayer, mediaSession } from '../js/player.js';
import { Recorder, micErrorMessage, recordSupported } from '../js/record.js';
import { envelope } from '../js/bars.js';
import { wordTimes } from '../js/line.js';
import { photo } from '../js/photo.js';
import { markScene, nextSpeed, progress, setLastPlace, setSetting, settings } from '../js/state.js';
import { currentRoute, onLeave } from '../js/route.js';
import { SceneVideo, setFor } from './scene-video.js';
import { quiz } from './quiz.js';
import { icon } from './icon.js';

const STEPS = [['listen', 'Watch'], ['speak', 'Speak'], ['check', 'Check']];
const letters = (s) => s.replace(/[।,?!.\s"'()“”‘’]/g, '');

export async function conversation({ course, videos, id, query }) {
  const my = currentRoute(), lesson = await loadLesson((id || '').replace(/s\d+$/, ''));
  const idx = lesson.scenes.findIndex((s) => s.id === id);
  if (idx < 0) throw new Error(`no scene ${id}`);
  const c = new Conversation(course, videos, lesson, idx, STEPS.some(([m]) => m === query.get('mode')) ? query.get('mode') : 'listen');
  if (my === currentRoute()) onLeave(() => c.destroy());
  return { el: c.el, title: c.scene.title_en, start: () => c.begin(), destroy: () => c.destroy() };
}

class Conversation {
  constructor(course, videos, lesson, idx, mode) {
    Object.assign(this, { course, videos, lesson, idx, mode });
    this.scene = lesson.scenes[idx]; this.next = lesson.scenes[idx + 1];
    this.v = settings.variant;
    this.sound = this.scene.variants[this.v] || this.scene.variants.m;
    this.cues = this.sound.cues;
    this.learner = Object.keys(lesson.roles).find((r) => lesson.roles[r].learner);
    this.lines = this.scene.lines.map((l) => ({ role: l.role, you: l.role === this.learner, ...lineText(l, this.v) }));
    this.others = this.lines.map((l, i) => (l.you ? -1 : i)).filter((i) => i >= 0);
    this.vocab = [...(lesson.vocab || [])].sort((a, b) => b.hi.length - a.hi.length);
    this.recorder = recordSupported ? new Recorder() : null;
    this.said = new Set(); this.heardLines = new Set();
    this.turn = null; this.hold = false;
    setLastPlace({ day: lesson.id, scene: this.scene.id });
    this.player = new ScenePlayer();
    this.player.setRate(settings.speed);
    this.build();
    this.bind();
    this.player.load(`media/${this.sound.audio}`, this.cues);
    envelope(`media/${this.sound.audio}`).then((env) => { this.env = env; this.times = []; });
    this.times = [];
  }

  // ---------- the page ----------
  build() {
    const { scene, lesson } = this;
    this.sets = new Map();
    this.picture = h('div.picture');
    this.whoName = h('b'); this.whoNote = h('span');
    this.steps = STEPS.map(([m, name]) => h('button.step', { type: 'button', 'data-step': m, onclick: () => this.go(m) }, h('i', { 'aria-hidden': 'true' }), name));
    this.panel = h('div.panel'); this.ambient = h('div.ambient', { 'aria-hidden': 'true' });
    this.el = h('section.talk', { 'data-mode': this.mode }, this.ambient,
      h('div.view', {}, this.picture,
        h('div.view-top', {}, h('a.round', { href: `#/day/${lesson.id}`, 'aria-label': `Close, back to day ${lesson.day}` }, icon('cross')), h('div.steps', { role: 'group', 'aria-label': 'Steps' }, this.steps)),
        h('p.who', {}, this.whoName, this.whoNote)),
      h('div.side', {}, h('h1.scene-title', { tabindex: '-1' }, scene.title_en), this.panel));
    this.person(this.others[0] ?? 0);
  }

  /** The person on the picture is whoever speaks line i; the learner is the camera and never seen */
  person(i) {
    const role = this.lines[i]?.role;
    if (!role || role === this.learner && this.others.length || role === this.role) return;
    this.role = role;
    if (!this.sets.has(role)) {
      const set = setFor(this.videos, this.scene.id, role);
      this.sets.set(role, set ? new SceneVideo(set, this.videos.lines?.[`${this.scene.id}-${this.v}`]) : null);
    }
    for (const x of this.sets.values()) if (x && x !== this.sets.get(role)) x.rest();
    this.video = this.sets.get(role);
    this.picture.replaceChildren(this.video ? this.video.el : photo(this.scene.id, { eager: true, sizes: '(min-width: 900px) 60vw, 100vw' }));
    // the light of the picture falls on the room around it (laptop)
    const src = this.video ? this.video.set.still : this.picture.querySelector('img')?.src;
    this.ambient.replaceChildren(...(src ? [h('img', { src, alt: '' })] : []));
    this.whoName.textContent = this.lesson.roles[role].en;
    this.whoNote.textContent = this.video?.set.label || 'AI voice';
  }

  /** What the picture shows now, worked out from the sound; called on every tick */
  look() {
    const p = this.player, i = p.index, cue = this.cues[i];
    if (this.over) return;
    if (cue && !this.lines[i].you) this.person(i);
    if (!this.video) return;
    const talking = !!cue && p.playing && !this.lines[i].you && p.time >= cue[0] - 0.02 && p.time <= cue[1] + 0.02;
    this.video.show({ talking, line: i, at: talking ? p.time - cue[0] : 0, rate: p.audio.playbackRate, next: this.others.find((k) => k > i) });
  }

  // ---------- sound ----------
  bind() {
    const p = this.player;
    p.addEventListener('ready', () => { this.el.dataset.ready = 'true'; });
    p.addEventListener('error', () => this.fail());
    p.addEventListener('blocked', () => { this.wantPlay = false; this.paint(); });
    p.addEventListener('state', () => { this.paint(); this.look(); });
    p.addEventListener('line', ({ detail: i }) => { if (this.mode === 'listen' || p.playing) this.line(i); });
    p.addEventListener('progress', ({ detail }) => this.tick(detail));
    p.addEventListener('stopped', () => { const f = this.after; this.after = null; f?.(); });
    p.addEventListener('ended', () => { const f = this.after; this.after = null; if (f) f(); else this.end(); });
    this.keys = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, textarea, select')) return;
      if (e.key === ' ' && !e.target.closest('button, a')) { e.preventDefault(); this.toggle(); }
      if (this.mode !== 'listen' || this.over) return;
      if (e.key === 'ArrowLeft') this.step(-1); if (e.key === 'ArrowRight') this.step(1);
    };
    document.addEventListener('keydown', this.keys);
    this.offMedia = mediaSession(p, { title: this.scene.title_en, artist: 'Bolchaal Hindi (AI voices)', album: `Day ${this.lesson.day}` }, { prev: () => this.step(-1), next: () => this.step(1) });
  }

  begin() { this.go(this.mode, true); }

  go(mode, first = false) {
    if (mode === this.mode && !first && !this.over) return;
    this.recorder?.discard();
    this.after = null; this.turn = null; this.over = false; this.hold = false; this.quiz = null;
    this.video?.freeze(false);
    this.player.pause();
    this.mode = mode; this.el.dataset.mode = mode;
    history.replaceState(history.state, '', `#/scene/${this.scene.id}${mode === 'listen' ? '' : `?mode=${mode}`}`);
    const at = STEPS.findIndex(([m]) => m === mode);
    this.steps.forEach((b, k) => { b.dataset.done = String(k < at); if (k === at) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    if (!first) announce({ listen: 'Watch the conversation', speak: 'Speak: you say your lines', check: 'Check: five questions' }[mode]);
    if (mode === 'check') { this.check(); return; }
    this.shell();
    if (mode === 'listen') { this.player.seek(0); this.line(0); if (navigator.userActivation?.hasBeenActive ?? true) this.player.play(); this.paint(); } else this.speakFrom(0);
  }

  toggle() {
    if (this.mode === 'check' || this.over) return;
    if (this.turn != null) return;
    const p = this.player;
    this.hold = p.playing;
    this.video?.freeze(this.hold);
    if (this.hold) { p.pause(); announce('Paused'); } else p.play();
    this.paint(); this.look();
  }
  step(d) {
    if (this.mode === 'check' || this.over) return;
    if (this.mode === 'speak') { this.speakFrom(Math.max(0, Math.min(this.lines.length - 1, (this.turn ?? this.player.index) + d))); return; }
    this.player.step(d); this.line(this.player.index);
  }

  // ---------- the words ----------
  shell() {
    this.wordsEl = h('div.words');
    this.playBtn = h('button.big', { type: 'button', onclick: () => this.toggle() });
    this.speedBtn = h('button.small', { type: 'button', onclick: () => { const n = nextSpeed(settings.speed); setSetting('speed', n); this.player.setRate(n); this.paint(); announce(`Speed ${n}`); } });
    this.enBtn = h('button.small', { type: 'button', 'aria-label': 'Show English', onclick: () => { setSetting('english', !settings.english); this.paint(); } }, 'EN');
    this.foot = h('div.foot', {}, this.speedBtn, h('button.round.plain', { type: 'button', 'aria-label': 'Line before', onclick: () => this.step(-1) }, icon('prev')), this.playBtn,
      h('button.round.plain', { type: 'button', 'aria-label': 'Next line', onclick: () => this.step(1) }, icon('next')), this.enBtn);
    this.count = h('p.count');
    this.bar = h('div.bar', { 'aria-hidden': 'true' }, h('i'));
    this.panel.replaceChildren(this.bar, this.wordsEl, this.foot);
    this.shown = null;
    this.paint();
  }

  /** Hindi with each word lit as it is heard; a word from the day's list can be tapped for its meaning */
  phrase(i, tag = 'p') {
    const l = this.lines[i], n = l.hi.length, size = n > 110 ? 's' : n > 62 ? 'm' : 'l';
    let left = l.hi.trim().split(/\s+/);
    const words = left.map((w) => {
      const v = this.vocab.find((x) => letters(x.hi) === letters(w));
      return v ? h('button.w.known', { type: 'button', 'aria-label': `${v.roman}: ${v.en}`, onclick: () => toast(`${v.hi}  ${v.roman}  ${v.en}`) }, w) : h('span.w', {}, w);
    });
    this.lit = words;
    return h('div.phrase', { 'data-size': size },
      settings.script === 'roman' ? null : h(`${tag}.hi`, { lang: 'hi' }, words.flatMap((w) => [w, ' '])),
      settings.script === 'hindi' ? null : h('p.ro', { lang: 'hi-Latn' }, l.roman), h('p.en', {}, l.en));
  }

  line(i) {
    if (!this.wordsEl || i < 0 || this.shown === i && this.turn == null || this.mode === 'check' || this.over) return;
    this.shown = i; this.turn = null;
    const l = this.lines[i];
    this.el.dataset.you = String(l.you);
    this.wordsEl.replaceChildren(h('p.lead', {}, l.you ? 'You say' : `${this.lesson.roles[l.role].en} says`, h('span', {}, `${i + 1} of ${this.lines.length}`)), this.phrase(i));
    this.wordsEl.scrollTop = 0;
    this.bar.firstChild.style.width = `${((i + 1) / this.lines.length) * 100}%`;
  }

  tick({ t, i }) {
    this.look();
    if (!this.player.playing || i < 0 || this.shown !== i || !this.lit) return;
    if (this.mode === 'listen') this.heardLines.add(i);
    const times = (this.times[i] ||= wordTimes(this.lines[i].hi, this.cues[i], { words: this.sound.words?.[i], env: this.env }));
    let on = -1;
    if (t <= this.cues[i][1]) times.forEach(([a], k) => { if (a <= t + 0.02) on = k; });
    if (on === this.lastWord && this.lastLine === i) return;
    this.lastWord = on; this.lastLine = i;
    this.lit.forEach((w, k) => { w.classList.toggle('now', k === on); });
  }

  paint() {
    if (!this.playBtn) return;
    const { playing } = this.player;
    this.playBtn.replaceChildren(icon(playing ? 'pause' : 'play'));
    this.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    this.speedBtn.textContent = `${settings.speed}×`; this.speedBtn.setAttribute('aria-label', `Speed ${settings.speed} times. Change speed`);
    this.enBtn.setAttribute('aria-pressed', String(settings.english));
    this.el.dataset.playing = String(playing);
  }

  // ---------- Speak: they talk, then wait for you ----------
  speakFrom(i) {
    this.recorder?.discard(); this.turn = null; this.after = null;
    let j = i;
    while (j < this.lines.length && !this.lines[j].you) j++;
    if (j === i) { this.myTurn(j); return; }
    this.shell(); this.line(i);
    if (j < this.lines.length) { this.after = () => this.myTurn(j); this.player.playFrom(i, j); } else this.player.playFrom(i);
  }

  myTurn(j) {
    const l = this.lines[j], rec = this.recorder;
    this.player.pause(); this.player.seek(this.cues[j][0] + 0.001);
    this.turn = j; this.shown = null; this.hold = false; this.video?.freeze(false);
    this.el.dataset.you = 'true';
    const hint = h('p.hint', { role: 'status' });
    const mic = h('button.big.mic', { type: 'button', 'aria-label': 'Record yourself' }, icon('mic'));
    const hear = h('button.small', { type: 'button', onclick: () => { rec?.active && rec.stop(); hint.textContent = ''; this.after = () => { this.player.seek(this.cues[j][0] + 0.001); }; this.player.playLine(j); } }, icon('ear'), 'Hear it');
    const skip = h('button.small', { type: 'button', onclick: () => done() }, 'Skip');
    const foot = h('div.foot.turn', {}, hear, mic, skip);
    const done = () => { rec?.discard(); this.turn = null; if (j + 1 < this.lines.length) this.speakFrom(j + 1); else this.end(); };
    const took = () => {
      if (this.turn !== j) return;
      this.said.add(j);
      mic.dataset.on = 'false'; hint.textContent = 'Now compare yours with the model.';
      const again = h('button.small', { type: 'button', onclick: () => this.myTurn(j) }, 'Say again');
      const go = h('button.btn.main', { type: 'button', onclick: done }, 'Continue');
      foot.replaceChildren(h('div.compare', {}, h('button.btn', { type: 'button', onclick: () => { this.player.pause(); rec.play(); } }, icon('play'), 'Yours'),
        h('button.btn', { type: 'button', onclick: () => { rec.mine?.pause(); this.after = () => {}; this.player.playLine(j); } }, icon('ear'), 'Model')), h('div.compare', {}, again, go));
      foot.classList.add('after'); go.focus({ preventScroll: true });
    };
    mic.addEventListener('click', async () => {
      if (!rec) { this.said.add(j); hint.textContent = 'Say it aloud, then press Continue.'; skip.textContent = 'Continue'; return; }
      if (rec.active) { rec.stop(); return; }
      this.after = null; this.player.pause();
      try { await rec.start(); } catch (err) { this.said.add(j); hint.textContent = `${micErrorMessage(err)} You can say it aloud.`; skip.textContent = 'Continue'; return; }
      if (this.turn !== j) { rec.discard(); return; }
      mic.replaceChildren(icon('stop')); mic.dataset.on = 'true'; mic.setAttribute('aria-label', 'Stop recording');
      hint.textContent = 'Listening. Press again when you finish.';
      if (await rec.done) took();
    });
    this.lit = null;
    this.playBtn = null;
    this.wordsEl = h('div.words', {}, h('p.lead', {}, 'Your turn', h('span', {}, `${j + 1} of ${this.lines.length}`)), this.phrase(j), hint);
    this.bar = h('div.bar', { 'aria-hidden': 'true' }, h('i', { style: { width: `${((j + 1) / this.lines.length) * 100}%` } }));
    this.panel.replaceChildren(this.bar, this.wordsEl, foot);
    announce(`Your turn. Say: ${l.en}`);
    mic.focus({ preventScroll: true });
    this.look();
  }

  // ---------- Check ----------
  check() {
    this.el.dataset.you = 'false'; this.playBtn = null; this.shown = null;
    this.quiz = quiz({ lesson: this.lesson, scene: this.scene, v: this.v, host: this.panel,
      play: (i) => { this.over = false; this.after = () => {}; this.player.playLine(i); },
      onDone: (score, total) => {
        markScene(this.scene.id, { best: Math.max(score, progress[this.scene.id]?.best ?? 0), total });
        this.finish(score === total ? 'All correct' : `${score} of ${total} correct`, score === total ? 'You understood the whole conversation.' : 'Watch it once more, or go on.',
          [this.onward(), h('button.btn', { type: 'button', onclick: () => { this.over = true; this.go('check'); } }, 'Try again')]);
      } });
    this.look();
  }

  // ---------- the end of a step ----------
  onward() { return h('a.btn.main', { href: this.next ? `#/scene/${this.next.id}` : `#/day/${this.lesson.id}` }, this.next ? 'Next conversation' : `Finish day ${this.lesson.day}`); }
  end() {
    const again = (m) => h('button.btn', { type: 'button', onclick: () => { this.over = true; this.go(m); } }, m === 'listen' ? 'Watch again' : 'Speak again');
    if (this.mode === 'listen') {
      if (this.heardLines.size >= Math.ceil(this.lines.length * 0.8)) markScene(this.scene.id, { heard: true });
      this.finish('Now you speak', `${this.lesson.roles[this.role].en} will talk to you and wait for your answer.`, [h('button.btn.main', { type: 'button', onclick: () => this.go('speak') }, 'Start speaking'), again('listen')]);
    } else {
      const all = this.lines.every((l, i) => !l.you || this.said.has(i));
      if (all) markScene(this.scene.id, { spoke: true });
      this.finish(all ? 'You said every line' : 'You reached the end', 'Five quick questions show what you understood.', [h('button.btn.main', { type: 'button', onclick: () => this.go('check') }, 'Check yourself'), again('speak')]);
    }
  }
  finish(title, text, actions) {
    this.over = true; this.turn = null; this.after = null; this.playBtn = null;
    this.el.dataset.you = 'false'; this.el.dataset.playing = 'false';
    this.player.pause();
    this.video?.rest();
    const head = h('h2', { tabindex: '-1' }, title);
    this.panel.replaceChildren(h('div.done', {}, h('span.tick', {}, icon('check')), head, h('p', {}, text), h('div.actions', {}, actions)));
    head.focus({ preventScroll: true });
  }

  fail() {
    this.panel.replaceChildren(h('div.done', { role: 'alert' }, h('h2', {}, 'The audio didn\'t load'), h('p', {}, 'Check your connection, then try again.'),
      h('div.actions', {}, h('button.btn.main', { type: 'button', onclick: () => { this.player.load(`media/${this.sound.audio}`, this.cues); this.go(this.mode, true); } }, 'Try again'))));
  }

  destroy() {
    if (this.dead) return; this.dead = true;
    this.after = null; this.recorder?.discard();
    document.removeEventListener('keydown', this.keys);
    this.offMedia?.(); this.player.destroy();
    for (const x of this.sets.values()) x?.destroy();
  }
}
