// Scene page: Listen, Speak and Check modes over one stitched audio file, plus reviewer tools.
import { lineText, loadLesson } from './data.js';
import { ScenePlayer, mediaSession } from './player.js';
import { buildQuestions } from './check.js';
import { MAX_TAKE, Recorder, micErrorMessage, recordSupported } from './record.js';
import { mark, marks, reviewOn, reviewer, setReviewer } from './review.js';
import { markScene, nextSpeed, onSettings, progress, setLastPlace, setSetting, settings, words } from './state.js';
import { aiVoice, announce, fmtTime, h, roleColors, roleMarks, setTitle, speakerName, toast } from './util.js';
import { crumbs, loadFailed, loading, notFound } from './views.js';
import { openGloss, stopWord } from './gloss.js';
import { svg } from './icons.js';
import { otherSavedVariant } from './offline.js';
import { photo } from './photo.js';
import { currentRoute } from './route.js';
import { openReport } from './report.js';
import { PlayerBar } from './scene-player-ui.js';
import { castStrip, lineRow, linkWords, setHidden } from './scene-lines.js';

let active = null; // the scene currently on screen, so the router can tear it down

export function leaveScene() {
  active?.destroy();
  active = null;
}

export async function renderScene(main, course, sceneId) {
  leaveScene();
  const dayId = sceneId.replace(/s\d+$/, '');
  const day = course.days.find((d) => d.id === dayId);
  if (!day) return notFound(main);
  const my = currentRoute();
  main.replaceChildren(loading());
  let lesson;
  try { lesson = await loadLesson(dayId); } catch { if (my === currentRoute()) loadFailed(main, () => renderScene(main, course, sceneId)); return; }
  if (my !== currentRoute()) return;
  leaveScene();
  const idx = lesson.scenes.findIndex((s) => s.id === sceneId);
  if (idx < 0) return notFound(main);
  active = new SceneView(main, course, lesson, idx);
  setTitle(lesson.scenes[idx].title_en);
}

class SceneView {
  constructor(main, course, lesson, idx) {
    this.main = main; this.course = course; this.lesson = lesson; this.idx = idx;
    this.scene = lesson.scenes[idx];
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    this.mode = params.get('mode') || 'listen';
    this.startLine = params.has('line') ? Number(params.get('line')) : null;
    this.seen = new Set(); // lines that became active while audio was playing
    this.colors = roleColors(lesson);
    this.marks = roleMarks(lesson);
    this.learner = Object.keys(lesson.roles).find((r) => lesson.roles[r].learner);
    this.heard = new Set();
    this.practised = new Set(); // learner lines recorded or heard from the model: what "you said your lines" rests on
    this.turnIndex = null; // the line whose turn band is open
    this.review = reviewOn();
    this.player = new ScenePlayer();
    this.player.setRate(settings.speed);
    this.recorder = recordSupported ? new Recorder() : null;
    this.vocab = [...(lesson.vocab || [])].sort((a, b) => b.hi.length - a.hi.length);
    // Reduced motion (plan 7) is read live: flipping it mid-scene takes the static path at once (a full rekha, no --p writes)
    this.motionMq = matchMedia('(prefers-reduced-motion: reduce)');
    this.still = this.motionMq.matches;
    this.onMotion = () => {
      this.still = this.motionMq.matches;
      if (this.still) for (const r of this.body.querySelectorAll('.rekha')) r.style.removeProperty('--p');
      else this.player.tick(); // repaint the fill at the current position
    };
    this.motionMq.addEventListener('change', this.onMotion);
    // Below 768 px the first screen belongs to the dialogue: the cast strip sits with the voice note
    this.wideMq = matchMedia('(min-width: 768px)');
    this.onWide = () => this.placeCast();
    this.wideMq.addEventListener('change', this.onWide);
    setLastPlace({ day: lesson.id, scene: this.scene.id });
    this.build();
    this.bind();
    this.loadAudio();
    this.offSettings = onSettings((k) => {
      if (k === 'variant') this.loadAudio(true);
      if (['variant', 'listenFirst'].includes(k)) this.renderBody();
      if (k === 'script') this.paintScript();
      if (k === 'speed') this.player.setRate(settings.speed);
    });
  }

  get v() { return settings.variant; }
  get variant() { return this.scene.variants[this.v] || this.scene.variants.m; }
  roleName(r) { return speakerName(this.lesson.roles[r]); }
  voiceLabel(r) {
    const slot = this.lesson.roles[r].voice[this.v];
    return aiVoice(this.course.voices[slot]?.label);
  }

  build() {
    const { lesson, scene } = this;
    const sceneRoles = [...new Set(scene.lines.map((l) => l.role))];
    sceneRoles.sort((a) => (a === this.learner ? -1 : 1));
    const { el: cast, items } = castStrip(sceneRoles, { learner: this.learner, colors: this.colors, marks: this.marks,
      name: (r) => this.roleName(r), voice: (r) => this.voiceLabel(r) });
    this.castEls = items;
    this.castEl = cast;
    this.modeBtns = ['listen', 'speak', 'check'].map((m) => h('button', { type: 'button', 'data-mode': m, 'aria-pressed': String(this.mode === m),
      onclick: () => this.setMode(m) },
    h('span', { lang: 'hi', 'data-hi-only': '' }, { listen: 'सुनें', speak: 'बोलें', check: 'जाँचें' }[m]),
    { listen: 'Listen', speak: 'Speak', check: 'Check' }[m]));
    // The script question from the old first-run form lives here now (plan 4.2), with the two existing options; Settings keeps all three
    this.scriptBtns = [['both', 'Hindi + Roman'], ['roman', 'Roman only']].map(([value, label]) => h('button', { type: 'button',
      'data-script': value, 'aria-pressed': String(settings.script === value), onclick: () => setSetting('script', value) }, label));
    this.body = h('div.scene-body');
    this.navEl = h('nav.acts.scene-nav', { 'aria-label': 'Other scenes' });
    this.aside = h('aside.aside', { 'aria-label': 'About this scene' });
    const prev = lesson.scenes[this.idx - 1], next = lesson.scenes[this.idx + 1];
    this.navEl.append(...[prev ? h('a.btn', { href: `#/scene/${prev.id}` }, 'Previous scene') : null,
      next ? h('a.btn.onward', { href: `#/scene/${next.id}` }, 'Next scene') : h('a.btn.onward', { href: `#/day/${lesson.id}` }, `Back to day ${lesson.day}`)].filter(Boolean));
    this.main.classList.add('has-player');
    this.main.replaceChildren(
      photo(scene.id, { eager: true, sizes: '(min-width:900px) 40vw, 100vw', cls: 'scene-photo vt shade', attrs: { 'data-bleed': 'photo' } }),
      crumbs([`Day ${lesson.day}`, `#/day/${lesson.id}`], [`Scene ${this.idx + 1} of ${lesson.scenes.length}`]),
      h('div.scene', {},
        h('div', {},
          this.sceneHead = h('header.scene-head', {},
            h('p.t-hi.big', { lang: 'hi', 'data-hi-only': '' }, scene.title_hi),
            h('h1', { tabindex: '-1', id: 'scene-title' }, scene.title_en),
            scene.situation ? h('p.situation', {}, scene.situation) : null,
            h('div.head-tools', {},
              h('div.modes', { role: 'group', 'aria-label': 'Practice mode' }, this.modeBtns),
              h('div.script-row', {}, h('span.script-q#script-q', {}, 'Show the Hindi as'),
                h('div.script', { role: 'group', 'aria-labelledby': 'script-q' }, this.scriptBtns)))),
          this.body, this.navEl),
        this.aside));
    this.buildPlayer();
    this.sceneHead.after(this.playerEl); // fixed at the bottom; in the page flow under the title on short viewports
    this.renderBody();
    this.renderAside();
  }

  placeCast() {
    if (this.wideMq.matches) this.sceneHead.append(this.castEl); else this.voiceNote.prepend(this.castEl);
  }

  buildPlayer() {
    this.bar = new PlayerBar({
      speed: settings.speed,
      onToggle: () => this.togglePlay(),
      onStep: (d) => this.step(d),
      onReplay: () => this.replay(Math.max(0, this.player.index)),
      onSpeed: () => {
        const n = nextSpeed(settings.speed);
        setSetting('speed', n);
        this.bar.setSpeed(n);
        announce(`Speed ${n} times`);
      },
      onSeek: (f) => this.seek(f * this.player.duration),
      // the slider reads its own aria-valuetext, so nothing is announced here
      onSeekKey: ({ sec, line, to }) => {
        if (line) { this.interrupt(); this.player.step(line); } else this.seek(sec ? this.player.time + sec : to * this.player.duration);
      },
    });
    this.playerEl = this.bar.el;
    this.playerEl.hidden = this.mode === 'check';
    // html scroll-padding-bottom and the page's bottom padding follow the real height the fixed bar covers (0 when static or hidden)
    const root = document.documentElement;
    const cover = () => root.style.setProperty('--player-h', `${Math.round(this.bar.coverHeight())}px`);
    this.coverObs = new ResizeObserver(cover);
    this.coverObs.observe(this.playerEl);
    this.shortMq = matchMedia('(max-height: 479px)');
    this.shortMq.addEventListener('change', cover);
    this.offCover = () => { this.coverObs.disconnect(); this.shortMq.removeEventListener('change', cover); root.style.removeProperty('--player-h'); };
    // Keyboard focus that lands under the fixed bar or the sticky header is scrolled clear (WCAG 2.4.11)
    this.onFocus = (e) => {
      const el = e.target;
      if (!(el instanceof Element) || el.closest('.player, .bar') || !this.main.contains(el)) return;
      const r = el.getBoundingClientRect();
      if (r.bottom > innerHeight - this.bar.coverHeight() || r.top < this.topCover()) el.scrollIntoView({ block: 'nearest' });
    };
    document.addEventListener('focusin', this.onFocus);
  }

  /** Bottom edge of the sticky header, or 0 where the header scrolls with the page (phones, short viewports) */
  topCover() {
    const bar = document.querySelector('.bar');
    return bar && getComputedStyle(bar).position === 'sticky' ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
  }

  /** Script changed (scene header or Settings): the CSS shows or hides each line; the rekha moves to the Roman line in
      Roman-only. Done in place, so playback, a Speak turn and the heard state are kept. */
  paintScript() {
    for (const b of this.scriptBtns) b.setAttribute('aria-pressed', String(b.dataset.script === settings.script));
    for (const el of this.lineEls || []) {
      const ro = el.querySelector('.t-ro');
      const has = ro?.querySelector(':scope > .rekha');
      if (settings.script === 'roman' && ro && !has) ro.prepend(h('span.rekha', { 'aria-hidden': 'true' }));
      if (settings.script !== 'roman') has?.remove();
    }
    this.player.tick();
    this.paintNow();
  }

  paintSegs() {
    const { cues, duration } = this.variant;
    this.bar.segments(cues, duration, (i) => this.colors[this.scene.lines[i].role]);
  }

  loadAudio(keepPlace = false) {
    const at = keepPlace && this.player.index >= 0 ? this.variant.cues[this.player.index]?.[0] ?? 0 : 0;
    const wasPlaying = keepPlace && this.player.playing;
    this.bar.setDisabled(true);
    this.audioFailed = false;
    this.player.load('media/' + this.variant.audio, this.variant.cues, { at });
    this.paintNow();
    this.paintSegs();
    for (const r of Object.keys(this.castEls)) this.castEls[r].querySelector('.vn').textContent = this.voiceLabel(r);
    if (wasPlaying) this.player.addEventListener('ready', () => { if (this.mode === 'speak') this.continueSpeak(Math.max(0, this.player.index)); else this.player.play(); }, { once: true });
  }

  bind() {
    const p = this.player;
    p.addEventListener('ready', () => {
      this.bar.setDisabled(false);
      this.paintNow();
      this.errorEl?.remove();
      if (this.retried) { this.retried = false; (this.mode === 'check' ? this.body.querySelector('#q-title') : this.bar.playBtn)?.focus({ preventScroll: true }); }
      if (this.startLine != null && this.variant.cues[this.startLine]) {
        const i = this.startLine;
        this.startLine = null;
        p.seek(this.variant.cues[i][0] + 0.001);
        this.lineEls?.[i]?.scrollIntoView({ block: 'center' });
        this.lineEls?.[i]?.classList.add('found');
      }
    });
    p.addEventListener('error', () => this.showError());
    p.addEventListener('blocked', () => toast('Tap play to start the audio'));
    p.addEventListener('state', () => {
      const playing = p.playing;
      this.bar.setPlaying(playing);
      this.bar.setRate(p.audio.playbackRate);
      if (playing) { this.started = true; this.finished = false; this.body.querySelector('.end-card')?.remove(); stopWord(); }
      if (playing && p.index >= 0) this.onLine(p.index); // reveal and scroll to the line when playback starts
      this.paintCast();
      this.paintNow();
    });
    p.addEventListener('line', (e) => this.onLine(e.detail));
    p.addEventListener('progress', (e) => this.onProgress(e.detail));
    p.addEventListener('stopped', () => this.onStopped());
    p.addEventListener('ended', () => this.onEnded());
    this.keys = (e) => {
      if (e.target.closest('input, textarea, select, dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ' && !e.target.closest('button, a')) { e.preventDefault(); this.togglePlay(); }
      else if (e.key === 'j' || e.key === 'J') this.step(-1);
      else if (e.key === 'l' || e.key === 'L') this.step(1);
      else if (e.key === 'r' || e.key === 'R') this.replay(Math.max(0, p.index));
    };
    document.addEventListener('keydown', this.keys);
    this.onSolo = () => p.pause(); // a glossary word is about to play: one voice at a time
    document.addEventListener('bch:solo', this.onSolo);
    this.offMedia = mediaSession(p, { title: this.scene.title_en, artist: 'Bolchaal Hindi (AI voices)', album: `Day ${this.lesson.day}: ${this.lesson.title_en}` },
      { prev: () => this.step(-1), next: () => this.step(1) });
  }

  // Per-line announcements happen only here (pause, step, replay), never for each line of continuous playback:
  // the learner is listening to Hindi audio, and English speech over it would drown it out (finding 7).
  /** The learner moves away from where the scene was: an open turn, and the wait for the next one, end here */
  interrupt() { this.closeTurn(); this.pendingTurn = null; this.finished = false; }
  seek(t) { this.interrupt(); this.player.seek(t); }
  step(d) {
    this.interrupt();
    this.player.step(d);
    this.announceLine(this.player.index, this.player.playing ? 'moving' : 'step');
  }
  replay(i) {
    // a take that is still running stops first, so the model's voice is never recorded over it
    if (this.recorder?.active && i === this.turnIndex) { this.recorder.stop().then(() => this.replay(i)); return; }
    if (i === this.turnIndex) { this.pendingTurn = null; this.turnHeard(); } else this.interrupt();
    this.finished = false;
    this.player.playLine(i);
    this.announceLine(i, 'moving');
  }

  /** 'pause' and 'step' say who speaks and what the line means; 'moving' (audio is about to play) only says where.
      A line that is still hidden (listen first, or the learner's turn) is never given away. Check mode says nothing. */
  announceLine(i, kind) {
    const ln = this.scene.lines[i];
    if (!ln || this.mode === 'check') return;
    const name = this.roleName(ln.role);
    const where = `Line ${i + 1} of ${this.scene.lines.length}: ${name}`;
    const hidden = (this.lineEls?.[i]?.dataset.hidden ?? 'false') !== 'false';
    const line = hidden ? where : `${name}: ${lineText(ln, this.v).en}`;
    announce(kind === 'pause' ? `Paused. ${line}` : kind === 'step' ? line : where);
  }

  /** Now-speaking line of the player: derived from the audio and the scene, so no event can leave a stale label */
  paintNow() {
    const p = this.player;
    if (!this.bar) return;
    if (this.audioFailed) return this.bar.show('error');
    if (!p.ready) return this.bar.show('loading');
    if (!p.playing && this.turnIndex != null) {
      const j = this.turnIndex;
      return this.bar.show('turn', { who: this.speaker(j), text: `Say it in Hindi: “${lineText(this.scene.lines[j], this.v).en}”` });
    }
    if (this.finished && !p.playing) return this.bar.show('finished');
    const i = Math.max(0, p.index);
    const ln = this.scene.lines[i];
    const t = lineText(ln, this.v);
    const state = p.playing ? 'playing' : this.started ? 'paused' : 'ready';
    const turnPending = this.mode === 'speak' && ln.role === this.learner && !this.heard.has(i);
    const atStart = state === 'ready' && p.index <= 0 && p.time < 0.05;
    const hindi = !turnPending && settings.script === 'hindi';
    this.bar.show(state, { who: this.speaker(i), count: `Line ${i + 1} of ${this.scene.lines.length}`,
      text: atStart ? undefined : this.mode === 'check' ? 'Listening…' : turnPending ? `Your line: “${t.en}”` : hindi ? t.hi : t.roman,
      lang: hindi && !atStart ? 'hi' : null });
  }

  speaker(i) {
    const r = this.scene.lines[i].role;
    return { mark: this.marks[r], you: r === this.learner, color: this.colors[r], name: this.roleName(r), voice: this.voiceLabel(r) };
  }

  paintCast() {
    const ln = this.scene.lines[this.player.index];
    for (const [r, el] of Object.entries(this.castEls)) el.dataset.speaking = String(!!ln && r === ln.role && this.player.playing);
  }

  setHidden(el, hidden, kind) { setHidden(el, hidden, kind); }

  togglePlay() {
    const p = this.player;
    if (p.playing) { p.pause(); this.announceLine(p.index, 'pause'); return; }
    if (this.turnIndex != null && this.turnIndex === p.index) { this.turnFocus(); return; } // the learner's turn: nothing to play until they go on
    this.finished = false;
    if (p.audio.ended || (p.duration && p.time >= p.duration - 0.05)) p.seek(0);
    if (this.mode === 'speak') { this.continueSpeak(Math.max(0, p.index)); return; }
    p.play();
  }

  async showError() {
    this.bar.setDisabled(true);
    this.audioFailed = true;
    this.paintNow();
    const other = await otherSavedVariant(this.lesson.id);
    if (!this.audioFailed) return; // loading again already
    this.errorEl?.remove();
    const who = (v) => (v === 'm' ? 'a man' : 'a woman');
    this.errorEl = other ? h('div.state', { role: 'alert' },
      h('h2', {}, 'The audio for this scene didn\'t load'),
      h('p', {}, `You're offline, and this day is saved for ${who(other)} learner, not ${who(this.v)} learner.`),
      h('button.btn.hot', { type: 'button', onclick: () => setSetting('variant', other) }, `Switch to ${who(other)} learner`)) : h('div.state', { role: 'alert' },
      h('h2', {}, 'The audio for this scene didn\'t load'),
      h('p', {}, navigator.onLine ? 'Check your connection, then try again.' : 'You\'re offline. Save a day for offline use while you have a connection.'),
      h('button.btn.hot', { type: 'button', onclick: () => { this.retried = true; this.loadAudio(true); } }, 'Try again'));
    this.body.prepend(this.errorEl);
  }

  // ---------- rendering ----------
  renderBody() {
    this.closeTurn();
    if (this.mode === 'check') return this.renderCheck();
    this.navEl.hidden = false;
    const review = this.review ? marks(this.lesson.id) : null;
    this.lineEls = this.scene.lines.map((ln, i) => this.renderLine(ln, i, review));
    this.body.replaceChildren(h('ol.lines', { 'aria-label': 'Conversation' }, this.lineEls));
    this.playerEl && (this.playerEl.hidden = this.mode === 'check');
    if (this.player.index >= 0) this.onLine(this.player.index);
    this.paintNow();
    if (this.audioFailed) this.showError(); // switching mode must not lose the message and its Try again
  }

  renderLine(ln, i, review) {
    const t = lineText(ln, this.v);
    const you = ln.role === this.learner;
    const role = this.lesson.roles[ln.role];
    const hideFirst = settings.listenFirst && !this.heard.has(i);
    const hideTurn = this.mode === 'speak' && you && !this.heard.has(i);
    const spoken = this.scene.spoken?.[`${i}:${this.v}`];
    const report = `${this.course.report_url}?title=${encodeURIComponent(`Problem in ${this.scene.id} line ${i + 1}`)}&body=${encodeURIComponent(
      `Scene: ${this.scene.id} (${this.scene.title_en})\nLine: ${i + 1}\nLearner: ${this.v === 'f' ? 'woman' : 'man'}\nHindi: ${t.hi}\nRoman: ${t.roman}\nEnglish: ${t.en}\n\nWhat's wrong (text, translation, or how the voice says it):\n`)}`;
    const li = lineRow({ i, t, you, role, color: this.colors[ln.role], mark: this.marks[ln.role], name: this.roleName(ln.role),
      roman: settings.script === 'roman', words: (text) => linkWords(text, this.vocab, openGloss),
      onReplay: () => this.replay(i), onReport: () => openReport({ scene: this.scene, i, t, v: this.v, githubUrl: report }),
      extra: [this.review && spoken ? h('p.spoken', {}, `The voice was given: ${spoken}`) : null] });
    if (review) li.append(this.reviewBox(i, review));
    if (hideTurn) this.setHidden(li, true, 'turn'); else if (hideFirst) this.setHidden(li, true, 'first');
    return li;
  }

  reviewBox(i, all) {
    const box = h('div.review-box');
    const paint = () => {
      const m = all[`${this.scene.id}|${i}|${this.v}`] || {};
      const same = !this.scene.lines[i].f; // identical for both learners: one mark covers both
      const save = (patch) => {
        for (const v of same ? ['m', 'f'] : [this.v]) all[`${this.scene.id}|${i}|${v}`] = mark(this.lesson.id, this.scene.id, i, v, patch);
      };
      box.replaceChildren(
        h('span.hint', {}, same ? 'Both learners:' : this.v === 'f' ? 'Woman learner:' : 'Man learner:'),
        h('div.seg', { role: 'group', 'aria-label': `Review line ${i + 1}` },
          ['OK', 'FIX'].map((st) => h('button', { type: 'button', 'data-st': st, 'aria-pressed': String(m.status === st),
            onclick: () => { save({ status: m.status === st ? '' : st }); paint(); } }, st === 'OK' ? 'OK' : 'Fix'))),
        h('input', { type: 'text', value: m.note || '', placeholder: 'What should change?', 'aria-label': `Note for line ${i + 1}`,
          onchange: (e) => save({ note: e.target.value }) }));
    };
    paint();
    return box;
  }

  renderAside() {
    const inScene = (this.lesson.vocab || []).filter((w) => this.scene.lines.some((l) => lineText(l, this.v).hi.includes(w.hi)));
    const pr = progress[this.scene.id] || {};
    const next = this.lesson.scenes[this.idx + 1];
    const reviewPanel = this.review ? h('section.panel', {},
      h('h2', {}, 'Review this scene'),
      h('p', {}, `Reviewing as ${reviewer() || 'an unnamed reviewer'}, ${this.v === 'f' ? 'woman' : 'man'} learner version. Set your name and the version in the bar at the top.`),
      h('button.btn', { type: 'button', onclick: () => {
        const all = marks(this.lesson.id);
        this.scene.lines.forEach((ln, i) => {
          for (const v of ln.f ? [this.v] : ['m', 'f']) if (!all[`${this.scene.id}|${i}|${v}`]?.status) mark(this.lesson.id, this.scene.id, i, v, { status: 'OK' });
        });
        this.renderBody(); toast('Unmarked lines set to OK');
      } }, 'Mark the rest OK')) : null;
    this.aside.replaceChildren(...[
      reviewPanel,
      pr.heard && this.mode === 'listen' && !this.finished ? h('section.panel.done-card', {},
        h('h2', {}, 'You\'ve heard this scene'),
        h('p', {}, pr.best != null ? `Best check score: ${pr.best} of ${pr.total}.` : 'Try Speak mode to say your lines, or Check to test your listening.'),
        h('div.acts', {},
          this.mode !== 'speak' ? h('button.btn', { type: 'button', onclick: () => this.setMode('speak') }, 'Practise speaking') : null,
          next ? h('a.btn', { href: `#/scene/${next.id}` }, 'Next scene') : h('a.btn', { href: `#/day/${this.lesson.id}` }, 'Finish the day'))) : null,
      inScene.length ? h('section.panel', {},
        h('h2', {}, 'Words in this scene'),
        h('div.vocab-strip', {}, inScene.map((w) => h('button.chip', { type: 'button', 'data-know': words[w.hi] || '', onclick: () => openGloss(w) },
          h('span', { lang: 'hi', 'data-hi-only': '' }, w.hi), h('small', { 'data-ro-only': '' }, w.roman))))) : null,
      this.voiceNote = h('section.panel.voice-note', { 'aria-label': 'About these voices' },
        h('p', {}, 'AI-generated voices. Use the flag on a line to report a mistake.'))].filter(Boolean));
    this.placeCast();
  }

  // ---------- playback events ----------
  onLine(i) {
    if (!this.lineEls) return;
    this.lineEls.forEach((el, j) => {
      el.dataset.active = String(j === i);
      el.classList.toggle('on-page', j === i); // the line in the hand is a white sheet: ink text, speaker colours for paper
      if (j < i) { el.dataset.heard = 'true'; this.reveal(j); }
    });
    const ln = this.scene.lines[i];
    this.paintCast();
    this.paintNow();
    if (!ln) return;
    const turnPending = this.mode === 'speak' && ln.role === this.learner && !this.heard.has(i);
    if (this.player.playing) {
      if (this.mode === 'listen' && !this.player.stopAt) this.seen.add(i);
      if (!turnPending) this.reveal(i);
      // keep the spoken line clear of the fixed player and the sticky header (html scroll-padding does the centring)
      const el = this.lineEls[i];
      const r = el.getBoundingClientRect();
      if (r.bottom > innerHeight - this.bar.coverHeight() - 16 || r.top < this.topCover() + 8)
        el.scrollIntoView({ block: 'center', behavior: this.still ? 'auto' : 'smooth' });
    }
  }

  reveal(i) {
    this.heard.add(i);
    const el = this.lineEls?.[i];
    if (el && el.dataset.hidden !== 'false' && !el.querySelector('.turn')) this.setHidden(el, false);
  }

  onProgress({ t, i, p }) {
    const d = this.player.duration || this.variant.duration;
    this.bar.progress({ t, d, i, p, n: this.scene.lines.length });
    // the rekha fill follows the audio clock; with reduced motion the active line shows a static full rekha instead
    const el = this.still ? null : this.lineEls?.[i];
    if (el) for (const r of el.querySelectorAll('.rekha')) r.style.setProperty('--p', p.toFixed(3));
  }

  onEnded() {
    this.lineEls?.forEach((el, j) => { el.dataset.heard = 'true'; this.reveal(j); });
    if (this.mode === 'listen' || this.mode === 'speak') {
      const saidAll = this.scene.lines.every((ln, i) => ln.role !== this.learner || this.practised.has(i));
      const enough = this.mode === 'speak' || this.seen.size >= Math.ceil(this.scene.lines.length * 0.8);
      const first = enough && !progress[this.scene.id]?.heard;
      if (enough) markScene(this.scene.id, this.mode === 'speak' && saidAll ? { heard: true, spoke: true } : { heard: true });
      this.finished = true; // stays until playback or a seek; the pause that follows the end no longer overwrites it (finding 24)
      this.paintNow();
      announce(first ? 'Scene finished. Marked as heard.' : 'Scene finished.');
      this.renderAside();
      this.showEndCard(enough, saidAll);
    }
  }

  /** The one place that says what to do next. One solid button: practise after listening, check after speaking. */
  showEndCard(done, saidAll) {
    this.body.querySelector('.end-card')?.remove();
    const next = this.lesson.scenes[this.idx + 1];
    const dayDone = this.lesson.scenes.every((s) => progress[s.id]?.heard);
    const nextDay = dayDone && !next ? nextDayId(this.course, this.lesson.id) : null;
    const speaking = this.mode === 'speak';
    const card = h('section.end-card', { 'aria-labelledby': 'end-title' },
      h('h2#end-title', { tabindex: '-1' }, dayDone ? `Day ${this.lesson.day} complete` : done ? 'Scene done' : 'End of the conversation'),
      h('p', {}, speaking && !saidAll ? 'You reached the end. Try the lines you skipped.'
        : speaking ? 'You said every one of your lines. Try Check, or go on to the next scene.'
          : dayDone ? 'You\'ve heard every scene of this day. Practise your lines, or move on to the next day.'
            : 'Now say your side in Speak mode, or test your listening in Check.'),
      h('div.end-actions', {},
        speaking ? null : h('button.btn.hot', { type: 'button', onclick: () => this.setMode('speak') }, 'Practise my lines'),
        h(`button.btn${speaking ? '.hot' : ''}`, { type: 'button', onclick: () => this.setMode('check') }, 'Check my listening'),
        next ? h('a.btn', { href: `#/scene/${next.id}` }, 'Next scene')
          : h('a.btn', { href: `#/day/${nextDay || this.lesson.id}` }, nextDay ? 'Start the next day' : 'Back to the day')));
    this.body.append(card);
    card.scrollIntoView({ block: 'nearest' });
  }

  // ---------- modes ----------
  setMode(m) {
    this.playerEl.hidden = m === 'check';
    if (m === this.mode) return;
    this.closeTurn();
    this.mode = m;
    this.finished = false;
    this.player.pause();
    this.player.stopAt = null;
    this.pendingTurn = null;
    this.modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
    history.replaceState(history.state, '', `#/scene/${this.scene.id}${m === 'listen' ? '' : `?mode=${m}`}`);
    if (m === 'speak') this.heard = new Set([...this.heard].filter((i) => this.scene.lines[i].role !== this.learner));
    this.renderBody();
    this.renderAside();
    announce({ listen: 'Listen mode', speak: 'Speak mode: the player stops before each of your lines', check: 'Check mode' }[m]);
  }

  nextLearnerLine(from) {
    for (let j = from; j < this.scene.lines.length; j++) if (this.scene.lines[j].role === this.learner) return j;
    return null;
  }

  /** Speak mode: play up to the learner's next line, then hand over */
  continueSpeak(from) {
    const j = this.nextLearnerLine(from);
    this.pendingTurn = j;
    if (j === from) { this.showTurn(j); return; }
    this.player.playFrom(from, j);
  }

  onStopped() {
    if (this.mode === 'speak' && this.pendingTurn != null) {
      const j = this.pendingTurn;
      this.pendingTurn = null;
      this.player.seek(this.variant.cues[j][0] + 0.001);
      this.showTurn(j);
    } else this.turnIdle?.();
  }

  /** End the open turn: drop the take, take the band away and hide the line again unless it has been heard */
  closeTurn() {
    const j = this.turnIndex;
    if (j == null) return;
    this.turnIndex = null;
    this.turnIdle = null;
    clearInterval(this.recClock);
    this.recorder?.discard();
    const el = this.lineEls?.[j];
    const band = el?.querySelector('.turn');
    if (!band) return;
    if (band.contains(document.activeElement)) this.bar.playBtn.focus({ preventScroll: true });
    band.remove();
    if (!this.heard.has(j)) this.setHidden(el, true, 'turn');
  }

  /**
   * The learner's turn (plan 6.2). Actions follow the state, one solid button each time:
   * turn: Record myself, then Next line once the model has been heard; recording: only Stop;
   * recorded: Play mine, then the model. Without a microphone "Hear it" leads.
   */
  showTurn(j) {
    this.closeTurn();
    this.turnIndex = j;
    const el = this.lineEls[j];
    const t = lineText(this.scene.lines[j], this.v);
    let canRecord = !!this.recorder, modelHeard = false, compared = 0;
    const button = (label, onclick, icon) => h('button.btn', { type: 'button', onclick }, icon ? svg(icon) : null, label);
    const status = h('p');
    const say = (msg, spoken = msg) => { status.textContent = msg; announce(spoken); };
    const reveal = () => { this.setHidden(el, false); words.hidden = true; };
    const words = h('button.btn.quiet', { type: 'button', onclick: () => { reveal(); this.turnFocus(); } }, 'Show the words');
    const acts = h('div.turn-acts');
    const turn = h('div.turn', { role: 'group', 'aria-label': 'Your turn' }, h('div.turn-top', {}, status, words), acts);

    const record = async () => {
      this.player.pause();
      try { await this.recorder.start(); } catch (err) {
        if (this.turnIndex !== j) return;
        canRecord = false;
        show('turn', micErrorMessage(err));
        return;
      }
      if (!turn.isConnected) { this.recorder.discard(); return; }
      show('recording', 'Recording… say the line, then press Stop.');
      const from = performance.now();
      this.recClock = setInterval(() => { clock.textContent = `${fmtTime(Math.min(MAX_TAKE, Math.floor((performance.now() - from) / 1000)))} / ${fmtTime(MAX_TAKE)}`; }, 200);
      // the take also ends by itself after MAX_TAKE seconds, so the page follows the recorder, not the Stop button
      const url = await this.recorder.done;
      if (!url || !turn.isConnected) return;
      clearInterval(this.recClock);
      this.practised.add(j);
      compared = 0;
      show('recorded', 'Recorded. Compare your version with the model.');
    };
    const rec = button('Record myself', record, 'mic');
    const again = button('Record again', record, 'mic');
    const clock = h('span.rec-time', { 'aria-hidden': 'true' });
    const stop = h('button.btn.rec-stop', { type: 'button', onclick: () => this.recorder.stop() }, h('span.rec-dot', { 'aria-hidden': 'true' }), 'Stop recording', clock);
    const hear = button('Hear it', () => this.replay(j));
    const compare = button('Play mine, then the model', async () => {
      const run = ++compared;
      this.player.pause();
      status.textContent = 'Your version…';
      await this.recorder.play();
      if (!turn.isConnected || run !== compared) return;
      status.textContent = 'The model…';
      this.turnIdle = () => { status.textContent = 'Recorded. Compare your version with the model.'; };
      this.replay(j);
    });
    const goOn = button('Next line', () => {
      this.heard.add(j);
      reveal();
      this.closeTurn();
      if (j + 1 < this.scene.lines.length) this.continueSpeak(j + 1); else this.onEnded();
    });

    const paint = () => {
      const state = turn.dataset.state;
      const lead = state === 'recording' ? stop : modelHeard ? goOn : state === 'recorded' ? compare : canRecord ? rec : hear;
      const order = state === 'recording' ? [stop] : state === 'recorded' ? [compare, again, goOn] : canRecord ? [rec, hear, goOn] : [hear, goOn];
      for (const b of [rec, hear, compare, again, goOn]) b.classList.toggle('hot', b === lead);
      if (order.length !== acts.children.length || order.some((b, k) => acts.children[k] !== b)) acts.replaceChildren(...order);
      return lead;
    };
    const show = (state, msg, spoken) => {
      turn.dataset.state = state;
      words.hidden = state === 'recording' || el.dataset.hidden === 'false';
      const lead = paint();
      say(msg, spoken);
      lead.focus({ preventScroll: true });
      turn.scrollIntoView({ block: 'nearest', behavior: this.still ? 'auto' : 'smooth' }); // clear of the player (scroll-padding)
    };
    this.turnFocus = () => { acts.querySelector('.hot, .rec-stop')?.focus({ preventScroll: true }); turn.scrollIntoView({ block: 'nearest' }); };
    /** the model is about to be heard, from this band, the line's own play button or the player */
    this.turnHeard = () => { this.heard.add(j); this.practised.add(j); reveal(); modelHeard = true; paint(); };
    el.append(turn);
    // the English line is right above the band; a screen reader hears it as part of the message
    show('turn', 'Your turn. Say it in Hindi, then hear how it sounds.', `Your turn. Say “${t.en}” in Hindi, then hear how it sounds.`);
    this.paintNow();
  }

  renderCheck(attempt = 0) {
    this.closeTurn();
    const qs = buildQuestions(this.lesson, this.scene, this.v, attempt);
    this.lineEls = null;
    this.navEl.hidden = !!qs.length; // while a quiz runs, and on its result, the way onward is in the quiz itself
    if (!qs.length) {
      this.body.replaceChildren(h('div.quiz', {}, h('h2', {}, 'No questions for this scene'), h('p', {}, 'It is too short for a listening check.')));
      return;
    }
    let n = 0, score = 0;
    const results = [];
    const card = h('section.quiz', { 'aria-labelledby': 'q-title' });
    const texts = (t, tag = 'span') => [h(`${tag}.t-hi`, { lang: 'hi', 'data-hi-only': '' }, t.hi), h(`${tag}.t-ro`, { 'data-ro-only': '' }, t.roman), h(`${tag}.t-en`, {}, t.en)];
    const verdict = (ok, words) => [svg(ok ? 'check' : 'cross'), h('span.sr-only', {}, words)];
    const ask = () => {
      const q = qs[n];
      const t = lineText(this.scene.lines[q.line], this.v);
      const dots = h('span.qdots', { 'aria-hidden': 'true' }, qs.map((_, j) => h('i', { class: j < n ? (results[j] ? 'ok' : 'no') : j === n ? 'now' : '' })));
      const hear = h('button.key.q-play', { type: 'button', 'aria-label': 'Hear the line', onclick: () => this.replay(q.line) }, svg('play'));
      const title = { meaning: 'Listen. What does this line mean?', spot: 'Listen. Which word do you hear?', gap: 'Listen. Which word fills the gap?' }[q.kind];
      const prompt = q.kind === 'gap' ? [
        h('p.prompt-hi', { lang: 'hi', 'data-hi-only': '' }, ...q.masked.split('\u0000').flatMap((part, k) => k ? [h('span.gap', { role: 'img', 'aria-label': 'missing word' }, '?'), part] : [part])),
        h('p', { 'data-ro-only': '' }, q.maskedRoman),
        h('p.hint', {}, t.en)] : [];
      const feedback = h('div.feedback', { role: 'status' });
      const nextBtn = h('button.btn.hot', { type: 'button', hidden: true }, n + 1 < qs.length ? 'Next question' : 'See my score');
      const opts = h('ul.opts', {}, q.options.map((o) => {
        const isObj = typeof o === 'object';
        return h('li', {}, h('button.opt', { type: 'button', 'data-val': isObj ? o.hi : o }, h('span.opt-t', {},
          isObj ? [h('span', { lang: 'hi', 'data-hi-only': '' }, o.hi), o.roman ? h('span.opt-ro', { 'data-ro-only': '' }, o.roman) : null] : o)));
      }));
      opts.addEventListener('click', (e) => {
        const b = e.target.closest('.opt');
        if (!b || opts.dataset.done) return;
        opts.dataset.done = '1';
        const ok = b.dataset.val === q.answer;
        results[n] = ok; if (ok) score++;
        for (const x of opts.querySelectorAll('.opt')) {
          x.disabled = true;
          if (x.dataset.val === q.answer) { x.dataset.r = 'ok'; x.append(...verdict(true, 'Correct answer')); }
        }
        if (!ok) { b.dataset.r = 'no'; b.append(...verdict(false, 'Your answer')); }
        dots.children[n].className = ok ? 'ok' : 'no';
        feedback.className = `feedback ${ok ? 'ok' : 'no'}`;
        feedback.replaceChildren(h('p.verdict', {}, ok ? 'Right.' : 'Not quite.'), ...(ok ? [] : [h('p', {}, 'The line was:'), ...texts(t, 'p')]));
        if (!ok) this.player.playLine(q.line);
        nextBtn.hidden = false;
        nextBtn.focus({ preventScroll: true });
        const top = card.getBoundingClientRect().top;
        if (top < this.topCover()) card.scrollIntoView({ block: 'start', behavior: this.still ? 'auto' : 'smooth' });
      });
      nextBtn.addEventListener('click', () => { n++; if (n < qs.length) ask(); else finish(); });
      card.replaceChildren(h('div.quiz-top', {}, h('span', {}, `Question ${n + 1} of ${qs.length}`), dots),
        h('div.q-head', {}, h('div.q-text', {}, h('h2#q-title', { tabindex: '-1' }, title), prompt), hear), opts, feedback, nextBtn);
      toTop();
    };
    const toTop = () => {
      card.querySelector('#q-title').focus({ preventScroll: true });
      if (card.getBoundingClientRect().top < this.topCover()) card.scrollIntoView({ block: 'start' });
    };
    const finish = () => {
      const best = Math.max(score, progress[this.scene.id]?.best ?? 0);
      markScene(this.scene.id, { best, total: qs.length });
      const full = score === qs.length;
      const next = this.lesson.scenes[this.idx + 1];
      const cls = (solid) => `.btn${solid ? '.hot' : ''}`;
      const onward = next ? h('a' + cls(full), { href: `#/scene/${next.id}` }, 'Next scene') : h('a' + cls(full), { href: `#/day/${this.lesson.id}` }, `Back to day ${this.lesson.day}`);
      const retry = h('button' + cls(!full), { type: 'button', onclick: () => { this.renderCheck(attempt + 1); } }, 'Try new questions');
      const relisten = h('button.btn', { type: 'button', onclick: () => this.setMode('listen') }, 'Listen again');
      card.replaceChildren(h('h2#q-title.score', { tabindex: '-1' }, `You got ${score} of ${qs.length}`),
        h('p', {}, full ? 'Every one right.' : 'Replay the scene in Listen mode and try again with new questions.'),
        h('ul.results', {}, qs.map((q, k) => h('li', { 'data-r': results[k] ? 'ok' : 'no' }, h('span.res-mark', {}, ...verdict(results[k], results[k] ? 'Right.' : 'Not quite.')),
          h('div', {}, texts(lineText(this.scene.lines[q.line], this.v), 'p')),
          h('button.tool', { type: 'button', 'aria-label': `Play line ${q.line + 1}`, onclick: () => this.replay(q.line) }, svg('play'))))),
        h('div.end-actions', {}, full ? [onward, retry, relisten] : [retry, relisten, onward]));
      toTop();
      this.renderAside();
      announce(`You got ${score} of ${qs.length}`);
    };
    this.body.replaceChildren(card);
    ask();
    if (this.audioFailed) this.showError();
  }

  destroy() {
    this.closeTurn();
    this.player.destroy();
    document.removeEventListener('bch:solo', this.onSolo);
    this.motionMq.removeEventListener('change', this.onMotion);
    this.wideMq.removeEventListener('change', this.onWide);
    this.offCover?.();
    document.removeEventListener('focusin', this.onFocus);
    this.playerEl.remove();
    this.main.classList.remove('has-player');
    document.removeEventListener('keydown', this.keys);
    this.offMedia?.();
    this.offSettings?.();
  }
}

function nextDayId(course, id) {
  const i = course.days.findIndex((d) => d.id === id);
  return course.days[i + 1]?.id;
}
