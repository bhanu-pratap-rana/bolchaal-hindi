// Scene page: Listen, Speak and Check over one stitched audio file (js/player.js), plus reviewer tools.
// This file is the controller: what plays, whose turn it is, what the dock at the foot shows. The parts it moves:
// js/scene-deck.js (the pile of lines), js/scene-player-ui.js (the player), js/scene-speak.js (your turn),
// js/scene-check.js (questions and tiles), js/scene-finish.js (passport page, stamp, photo card), js/scene-hand.js.
import { lineText, loadLesson } from './data.js';
import { ScenePlayer, mediaSession } from './player.js';
import { Recorder, recordSupported } from './record.js';
import { mark, marks, reviewOn, reviewer } from './review.js';
import { lastPlace, markScene, nextSpeed, onSettings, progress, setLastPlace, setSetting, settings, words } from './state.js';
import { aiVoice, announce, h, roleColors, roleMarks, setTitle, speakerName, store, toast } from './util.js';
import { crumbs, loadFailed, loading, notFound } from './views.js';
import { openGloss, stopWord } from './gloss.js';
import { svg } from './icons.js';
import { envelope, levelAt } from './bars.js';
import { wordTimes } from './line.js';
import { repeater } from './voice.js';
import { otherSavedVariant } from './offline.js';
import { reduced } from './physics.js';
import { photo } from './photo.js';
import { currentRoute } from './route.js';
import { openReport } from './report.js';
import { openSheet } from './sheet.js';
import { PlayerBar } from './scene-player-ui.js';
import { castStrip, lineRow, setHidden } from './scene-lines.js';
import { LineDeck } from './scene-deck.js';
import { Turn } from './scene-speak.js';
import { Check } from './scene-check.js';
import { Finish } from './scene-finish.js';
import { handLine, handOver, heardAtDesk } from './scene-hand.js';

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

const MODES = [['listen', 'सुनें', 'Listen'], ['speak', 'बोलें', 'Speak'], ['check', 'जाँचें', 'Check']];

class SceneView {
  constructor(main, course, lesson, idx) {
    this.main = main; this.course = course; this.lesson = lesson; this.idx = idx;
    this.scene = lesson.scenes[idx];
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    this.mode = MODES.some(([m]) => m === params.get('mode')) ? params.get('mode') : 'listen';
    this.startLine = params.has('line') ? Number(params.get('line')) : null;
    this.firstScene = !lastPlace() && !store.get('heldOnce', false);
    const met = heardAtDesk(this.scene.id); // the first lines were heard at the desk: go on after them
    this.seen = new Set(Array.from({ length: met }, (_, i) => i)); // lines that became active while audio was playing
    if (met && this.startLine == null) { this.startLine = met; this.fromDesk = true; }
    this.colors = roleColors(lesson);
    this.marks = roleMarks(lesson);
    this.learner = Object.keys(lesson.roles).find((r) => lesson.roles[r].learner);
    this.heard = new Set();
    this.practised = new Set(); // learner lines recorded or heard from the model: what "you said your lines" rests on
    this.turnIndex = null; // the line whose turn is open
    this.review = reviewOn();
    this.player = new ScenePlayer();
    this.player.setRate(settings.speed);
    this.recorder = recordSupported ? new Recorder() : null;
    this.vocab = [...(lesson.vocab || [])].sort((a, b) => b.hi.length - a.hi.length);
    this.hand = this.mode === 'listen' && !this.review ? handLine(this.scene) : -1;
    setLastPlace({ day: lesson.id, scene: this.scene.id });
    this.build();
    this.bind();
    this.loadAudio();
    this.offSettings = onSettings((k) => {
      if (k === 'variant') { this.hand = -1; this.loadAudio(true); }
      if (['variant', 'listenFirst'].includes(k)) this.renderBody();
      if (k === 'script') this.paintScript();
      if (k === 'english') { this.bar.setEnglish(settings.english); requestAnimationFrame(() => this.deck?.redraw()); }
      if (k === 'speed') this.player.setRate(settings.speed);
    });
  }

  get v() { return settings.variant; }
  get variant() { return this.scene.variants[this.v] || this.scene.variants.m; }
  get count() { return this.scene.lines.length; }
  text(i) { return lineText(this.scene.lines[i], this.v); }
  mine(i) { return this.scene.lines[i].role === this.learner; }
  roleName(r) { return speakerName(this.lesson.roles[r]); }
  voiceLabel(r) {
    const slot = this.lesson.roles[r].voice[this.v];
    return aiVoice(this.course.voices[slot]?.label);
  }

  // ---------- the page ----------
  build() {
    const { lesson, scene } = this, roles = [...new Set(scene.lines.map((l) => l.role))];
    const { el: cast, items } = castStrip(roles, { learner: this.learner, colors: this.colors, marks: this.marks,
      name: (r) => this.roleName(r), voice: (r) => this.voiceLabel(r) });
    this.castEl = cast; this.castEls = items;
    this.modes = h('div.modes', { role: 'group', 'aria-label': 'Practice mode' }, this.modeBtns = MODES.map(([m, hi, en]) => h('button', { type: 'button', 'data-mode': m,
      'aria-pressed': String(this.mode === m), onclick: () => this.setMode(m) }, h('span', { lang: 'hi', 'data-hi-only': '' }, hi), h('b', {}, en))));
    this.scriptBtns = [['both', 'Hindi + Roman'], ['roman', 'Roman only']].map(([value, label]) => h('button', { type: 'button',
      'data-script': value, 'aria-pressed': String(settings.script === value), onclick: () => setSetting('script', value) }, label));
    this.linesEl = h('ol.lines', { 'aria-label': 'All lines' });
    this.list = h('div.line-list', {}, h('div.script', { role: 'group', 'aria-label': 'Show the Hindi as' }, this.scriptBtns), this.linesEl);
    this.side = h('div.side-list'); // the list stands here on a wide page and for reviewers; on phones it comes up as a sheet
    this.body = h('div.scene-body');
    this.dockSlot = h('div.dock-in');
    this.dock = h('div.dock', {}, this.dockSlot);
    this.navEl = h('nav.acts.scene-nav', { 'aria-label': 'Other scenes' });
    this.aside = h('aside.aside', { 'aria-label': 'About this scene' });
    const prev = lesson.scenes[this.idx - 1], next = this.next = lesson.scenes[this.idx + 1];
    this.navEl.append(...[prev ? h('a.btn', { href: `#/scene/${prev.id}` }, 'Previous scene') : null,
      next ? h('a.btn.onward', { href: `#/scene/${next.id}` }, 'Next scene') : h('a.btn.onward', { href: `#/day/${lesson.id}` }, `Back to day ${lesson.day}`)].filter(Boolean));
    this.buildPlayer();
    const tall = scene.lines.some((l) => l.hi.length > 90);
    this.main.classList.add('has-player');
    this.main.replaceChildren(
      photo(scene.id, { eager: true, sizes: '(min-width:1100px) 42vw, 100vw', cls: 'scene-photo vt', attrs: { 'data-bleed': 'photo' } }),
      this.stage = h('div.stage', { class: tall ? 'tall' : '', 'data-bleed': '', 'data-mode': this.mode },
        crumbs([`Day ${lesson.day}`, `#/day/${lesson.id}`], [`Scene ${this.idx + 1} of ${lesson.scenes.length}`]),
        this.headEl = h('header.scene-head', {},
          h('a.tab.icon.back', { href: `#/day/${lesson.id}`, 'aria-label': `Back to day ${lesson.day}` }, svg('cross')),
          h('div.titles', {}, h('p.scene-hi.big', { lang: 'hi', 'data-hi-only': '' }, scene.title_hi),
            h('div.t-row', {}, h('h1#scene-title', { tabindex: '-1' }, scene.title_en), h('p.where', {}, `Scene ${this.idx + 1} of ${lesson.scenes.length}`)),
            scene.situation ? h('p.situation', {}, scene.situation) : null)),
        cast, this.body, this.dock, this.side),
      h('div.below', {}, this.aside, this.navEl));
    this.wideMq = matchMedia('(min-width: 1100px) and (min-height: 480px)');
    this.onWide = () => {
      const wide = this.wideMq.matches;
      if (wide) this.headEl.after(this.modes); else this.dock.append(this.modes);
      this.listSheet?.close();
      if (wide || this.review) this.side.append(this.list); else this.list.remove();
    };
    this.wideMq.addEventListener('change', this.onWide);
    this.onWide();
    this.cover();
    this.renderBody();
    this.renderAside();
  }

  buildPlayer() {
    this.bar = new PlayerBar({
      speed: settings.speed, english: settings.english,
      onToggle: () => this.togglePlay(),
      onStep: (d) => this.step(d),
      onRepeat: () => this.setRepeat(!this.repeat),
      onSpeed: () => {
        const n = nextSpeed(settings.speed);
        setSetting('speed', n);
        this.bar.setSpeed(n);
        announce(`Speed ${n} times`);
      },
      onEnglish: () => setSetting('english', !settings.english),
      onList: () => this.openList(),
      onSeek: (f) => { this.seek(f * this.player.duration); this.touchWord(); },
      // the slider reads its own aria-valuetext, so nothing is announced here
      onSeekKey: ({ sec, line, to }) => {
        if (line) { this.interrupt(); this.player.step(line); } else this.seek(sec ? this.player.time + sec : to * this.player.duration);
      },
    });
    this.playerEl = this.bar.el;
    // html scroll-padding-bottom and the height of the sheets follow what the fixed dock really covers (0 when it is in the page)
    const root = document.documentElement;
    const cover = () => {
      root.style.setProperty('--player-h', `${Math.round(this.coverHeight())}px`);
      // enlarged text: the dock goes back into the page, which then scrolls (css/scene.css data-large)
      const rem = parseFloat(getComputedStyle(root).fontSize) / 16;
      this.stage?.toggleAttribute('data-large', rem > 1.1 && (innerWidth / rem < 375 || innerHeight / rem < 580));
      root.style.setProperty('--above', `${Math.round(this.main.getBoundingClientRect().top + scrollY)}px`); // an open notice above the scene takes room from it
    };
    this.cover = cover;
    this.coverObs = new ResizeObserver(cover);
    this.coverObs.observe(this.dock);
    for (const b of document.querySelectorAll('body > .banner')) this.coverObs.observe(b);
    addEventListener('resize', cover);
    this.offCover = () => { this.coverObs.disconnect(); removeEventListener('resize', cover); root.style.removeProperty('--player-h'); root.style.removeProperty('--above'); };
    // Keyboard focus that lands under the fixed dock is scrolled clear (WCAG 2.4.11)
    this.onFocus = (e) => {
      const el = e.target;
      if (!(el instanceof Element) || el.closest('.dock, .bar, .pile') || !this.main.contains(el)) return;
      const r = el.getBoundingClientRect();
      if (r.bottom > innerHeight - this.coverHeight() || r.top < 0) el.scrollIntoView({ block: 'nearest' });
    };
    document.addEventListener('focusin', this.onFocus);
  }
  coverHeight() { return this.dock?.isConnected && getComputedStyle(this.dock).position === 'fixed' ? this.dock.getBoundingClientRect().height : 0; }

  /** What stands at the foot: the player with its keys; its sound with a panel in place of the keys (your turn); or a panel alone */
  setDock(panel, { wave = false } = {}) {
    this.dockSlot.dataset.show = !panel ? 'player' : wave ? 'turn' : 'panel';
    this.playerEl.hidden = !!panel && !wave;
    this.dockSlot.replaceChildren(...[this.playerEl, panel].filter(Boolean));
  }

  /** The list of lines as a sheet, on phones */
  openList() {
    this.listSheet = openSheet({ title: 'All lines', id: 'all-lines', body: this.list, onClose: () => { this.list.remove(); this.listSheet = null; if (this.wideMq.matches || this.review) this.side.append(this.list); } });
    this.lineEls?.[Math.max(0, this.player.index)]?.scrollIntoView({ block: 'center' });
  }

  /** Script changed (list or Settings): the phrases redraw themselves; what was hidden or found stays so.
      Done in place, so playback, a Speak turn and the heard state are kept. */
  paintScript() {
    for (const b of this.scriptBtns) b.setAttribute('aria-pressed', String(b.dataset.script === settings.script));
    queueMicrotask(() => { this.deck?.redraw(); this.check?.redraw(); this.player.tick(); this.paintNow(); });
  }

  // ---------- sound ----------
  loadAudio(keepPlace = false) {
    const at = keepPlace && this.player.index >= 0 ? this.variant.cues[this.player.index]?.[0] ?? 0 : 0;
    const wasPlaying = keepPlace && this.player.playing;
    this.bar.setDisabled(true);
    this.audioFailed = false;
    this.rep?.stop();
    this.env = null;
    this.player.load('media/' + this.variant.audio, this.variant.cues, { at });
    this.paintNow();
    this.bar.shape(this.variant.cues, this.variant.duration, (i) => this.mine(i));
    this.seeSound();
    for (const r of Object.keys(this.castEls)) this.castEls[r].querySelector('.vn').textContent = this.voiceLabel(r);
    if (wasPlaying) this.player.addEventListener('ready', () => { if (this.mode === 'speak') this.continueSpeak(Math.max(0, this.player.index)); else this.player.play(); }, { once: true });
  }

  /** Read the loudness of the file once it has arrived, from the copy the service worker keeps: never a second download */
  async seeSound() {
    const url = 'media/' + this.variant.audio, mine = this.sound = {};
    const stored = async () => { try { return !!(await caches.match(url)); } catch { return false; } };
    for (let k = 0; k < 90; k++) {
      if (await stored()) break;
      const { buffered, duration } = this.player.audio;
      // without a worker the browser's own cache answers, once everything has arrived
      if (k > 3 && !navigator.serviceWorker?.controller && buffered.length && buffered.end(buffered.length - 1) > duration - 0.3) break;
      await new Promise((r) => setTimeout(r, k < 20 ? 400 : 1500));
      if (this.sound !== mine) return;
      if (k === 89) return;
    }
    const env = await envelope(url);
    if (this.sound !== mine || !env) return;
    this.env = env;
    this.bar.setEnvelope(env);
    this.deck?.retime();
  }

  /** Start and end of each word of line i: real times where the audio build gives them, else an estimate from the sound */
  times(i) {
    const cue = this.variant.cues[i], ln = this.scene.lines[i];
    let real = this.variant.words?.[i] ?? (this.v === 'f' && ln.f ? ln.f.words : ln.words);
    // a line that is the same for both learners stands at another place in the other file: such times are not for this one
    if (real && !(real[0]?.[0] >= cue[0] - 0.3 && real.at(-1)?.[0] <= cue[1] + 0.1)) real = null;
    return wordTimes(this.text(i).hi, cue, { words: real, env: this.env });
  }

  bind() {
    const p = this.player;
    p.addEventListener('ready', () => {
      this.bar.setDisabled(false);
      this.paintNow();
      this.errorEl?.remove(); this.errorEl = null;
      if (this.retried) { this.retried = false; (this.mode === 'check' ? this.body.querySelector('#q-title') : this.bar.playBtn)?.focus({ preventScroll: true }); }
      if (this.startLine != null && this.variant.cues[this.startLine]) {
        const i = this.startLine;
        this.startLine = null;
        p.seek(this.variant.cues[i][0] + 0.001);
        if (!this.fromDesk) { this.lineEls?.[i]?.classList.add('found'); this.deck?.pages[i].classList.add('found'); } // a line someone was sent to
        if (this.side.contains(this.list)) this.keepInList(i, 'auto');
      }
    });
    p.addEventListener('error', () => this.showError());
    p.addEventListener('blocked', () => toast('Tap play to start the audio'));
    p.addEventListener('ended', () => { if (this.single == null) this.onEnded(); }); // before the repeater hears it
    this.rep = repeater(p, { onEnd: (i) => {
      this.single = null;
      const on = this.resume; this.resume = false;
      if (on && i + 1 < this.count) { if (this.mode === 'speak') this.continueSpeak(i + 1); else p.playFrom(i + 1); } else if (on) this.onEnded();
      this.turn?.idle();
      this.paintState();
    } });
    p.addEventListener('state', () => this.paintState());
    p.addEventListener('line', (e) => this.onLine(e.detail));
    p.addEventListener('progress', (e) => this.onProgress(e.detail));
    p.addEventListener('stopped', () => this.onStopped());
    this.keys = (e) => {
      if (e.target.closest('input, textarea, select, dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (e.key === ' ' && !e.target.closest('button, a')) { e.preventDefault(); this.togglePlay(); }
      else if (this.mode === 'check') return;
      else if (k === 'j' || k === 'arrowleft') this.step(-1);
      else if (k === 'l' || k === 'arrowright') this.step(1);
      else if (k === 'r') this.replay(Math.max(0, p.index));
    };
    document.addEventListener('keydown', this.keys);
    this.onSolo = () => { this.rep.stop(); this.single = null; p.pause(); }; // a glossary word or the card is about to play: one voice at a time
    document.addEventListener('bch:solo', this.onSolo);
    this.offMedia = mediaSession(p, { title: this.scene.title_en, artist: 'Bolchaal Hindi (AI voices)', album: `Day ${this.lesson.day}: ${this.lesson.title_en}` },
      { prev: () => this.step(-1), next: () => this.step(1) });
  }

  /** Playing, or in the short quiet between two repeats */
  get busy() { return this.player.playing || (this.rep.active != null && this.rep.loop); }

  paintState() {
    const p = this.player, { busy } = this;
    this.bar.setPlaying(busy);
    this.bar.setRate(p.audio.playbackRate);
    if (p.playing) {
      this.started = true; this.finished = false;
      if (this.endCard) this.closeEnd();
      stopWord(); this.finish?.quiet();
      if (p.index >= 0) this.onLine(p.index); // reveal the line when playback starts
    } else if (!busy) { this.deck?.hush(); this.lit?.line.hush(); }
    this.paintCast();
    this.paintNow();
  }

  // Per-line announcements happen only on pause, step and replay, never for each line of continuous playback:
  // the learner is listening to Hindi audio, and English speech over it would drown it out.
  /** The learner moves away from where the scene was: an open turn, a line on repeat and the wait for the next turn end here */
  interrupt() {
    this.closeTurn(); this.closeHand(); this.pendingTurn = null; this.finished = false; this.resume = false;
    if (this.endCard) this.closeEnd();
    if (this.rep.active != null) { const was = this.player.playing; this.rep.stop(); this.single = null; if (was) this.goOn = true; }
  }
  /** After interrupt(): keep playing if a repeated line was being heard */
  carryOn(i) { const on = this.goOn; this.goOn = false; if (this.repeat) { if (on || this.player.playing) this.one(i, { loop: true }); } else if (on) this.player.play(); }
  seek(t) { this.interrupt(); this.player.seek(t); this.syncDeck(); this.carryOn(this.player.index); }
  step(d) {
    if (this.mode === 'check') return;
    this.interrupt();
    this.player.step(d);
    this.syncDeck();
    this.carryOn(this.player.index);
    this.announceLine(this.player.index, this.busy ? 'moving' : 'step');
  }
  /** Play one line, then stop; loop: until it is let go or switched off */
  one(i, { loop = false, rate = null } = {}) { this.pendingTurn = null; this.finished = false; this.single = i; this.rep.play(i, { loop, rate }); }
  replay(i) {
    // a take that is still running stops first, so the model's voice is never recorded over it
    if (this.recorder?.active && i === this.turnIndex) { this.recorder.stop().then(() => this.replay(i)); return; }
    if (i === this.turnIndex) this.turnHeard(); else { this.interrupt(); this.goOn = false; }
    this.one(i, { loop: this.repeat });
    this.syncDeck();
    this.announceLine(i, 'moving');
  }
  setRepeat(on) {
    this.repeat = on;
    this.bar.setRepeat(on);
    const i = Math.max(0, this.player.index);
    if (on) { const was = this.player.playing && this.single == null; this.one(i, { loop: true }); this.syncDeck(); this.resume = was && this.mode === 'listen'; } else this.rep.loop = false;
    announce(on ? `Repeating line ${i + 1}` : 'Repeat off');
  }
  /** Tap on a line in the list: the conversation goes on from there */
  playFrom(i) {
    this.listSheet?.close();
    this.interrupt(); this.goOn = false;
    if (this.repeat) { this.one(i, { loop: true }); } else if (this.mode === 'speak') this.continueSpeak(i); else this.player.playFrom(i);
    this.syncDeck();
    this.announceLine(i, 'moving');
  }
  /** Holding the phrase repeats it, pulling it down slows it (js/line.js); a tap plays it once */
  driver(i) {
    return { play: () => { if (i === this.turnIndex) this.turnHeard(); else this.interrupt(); this.resume = false; this.goOn = false; this.one(i, { loop: true }); },
      loop: (on) => { this.rep.loop = on || !!this.repeat; }, rate: (r) => this.rep.rate(r) };
  }

  /** 'pause' and 'step' say who speaks and what the line means; 'moving' (audio is about to play) only says where.
      A line that is still hidden (listen first, or the learner's turn) is never given away. Check mode says nothing. */
  announceLine(i, kind) {
    const ln = this.scene.lines[i];
    if (!ln || this.mode === 'check') return;
    const name = this.roleName(ln.role);
    const where = `Line ${i + 1} of ${this.count}: ${name}`;
    const line = this.hiddenKind(i) !== 'false' ? where : `${name}: ${this.text(i).en}`;
    announce(kind === 'pause' ? `Paused. ${line}` : kind === 'step' ? line : where);
  }

  /** State line of the player: derived from the audio and the scene, so no event can leave a stale label */
  paintNow() {
    const p = this.player;
    if (!this.bar) return;
    if (this.audioFailed) return this.bar.show('error');
    if (!p.ready) return this.bar.show('loading');
    if (!this.busy && this.turnIndex != null) return this.bar.show('turn', { text: `Say it in Hindi: “${this.text(this.turnIndex).en}”` });
    if (this.finished && !this.busy) return this.bar.show('finished');
    const i = Math.max(0, p.index), state = this.busy ? 'playing' : this.started ? 'paused' : 'ready';
    this.bar.show(state, { count: `Line ${i + 1} of ${this.count}` });
  }

  /** Whose sheet is on top, and who is being heard */
  paintCast() {
    const { lines } = this.scene, on = this.deck ? this.deck.i : -1, top = lines[on]?.role, now = lines[this.player.index]?.role;
    // the left tab keeps the other speaker of this exchange while the learner's sheet is on top
    const other = top && top !== this.learner ? top : [...lines.slice(0, Math.max(0, on)).reverse(), ...lines.slice(Math.max(0, on))].find((l) => l.role !== this.learner)?.role;
    for (const [r, el] of Object.entries(this.castEls)) {
      el.dataset.on = String(r === top);
      el.dataset.speaking = String(r === now && this.player.playing);
      el.hidden = r !== this.learner && r !== other;
    }
  }

  togglePlay() {
    const p = this.player;
    if (this.busy) { this.rep.stop(); this.single = null; this.resume = false; p.pause(); this.paintState(); this.announceLine(p.index, 'pause'); return; }
    if (this.handing) { this.handing.focus(); return; }
    if (this.turnIndex != null && this.turnIndex === p.index) { this.turn.focus(); return; } // the learner's turn: nothing to play until they go on
    this.finished = false;
    if (this.mode === 'check') { this.check?.hear?.(); return; }
    if (p.audio.ended || (p.duration && p.time >= p.duration - 0.05)) p.seek(0);
    if (this.repeat) { this.one(Math.max(0, p.index), { loop: true }); return; }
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
    const text = other ? `You're offline, and this day is saved for ${who(other)} learner, not ${who(this.v)} learner.`
      : navigator.onLine ? 'Check your connection, then try again.' : 'You\'re offline. Save a day for offline use while you have a connection.';
    this.errorEl = h('div.scene-error.on-page', { role: 'alert' }, h('h2', {}, 'The audio for this scene didn\'t load'), h('p', {}, text),
      other ? h('button.btn.hot', { type: 'button', onclick: () => setSetting('variant', other) }, `Switch to ${who(other)} learner`)
        : h('button.btn.hot', { type: 'button', onclick: () => { this.retried = true; this.loadAudio(true); } }, 'Try again'));
    this.body.prepend(this.errorEl);
  }

  // ---------- the sheets and the list ----------
  hiddenKind(i) {
    if (this.heard.has(i)) return 'false';
    return this.mode === 'speak' && this.mine(i) ? 'turn' : settings.listenFirst ? 'first' : 'false';
  }

  renderBody() {
    this.closeTurn(); this.closeHand(); this.closeEnd();
    this.finish?.destroy(); this.deck?.destroy(); this.check?.destroy();
    this.deck = this.finish = this.check = this.lineEls = null; this.lit = null;
    this.stage.dataset.mode = this.mode;
    this.castEl.hidden = this.mode === 'check';
    if (this.mode === 'check') return this.renderCheck();
    this.navEl.hidden = false;
    this.setDock(null);
    const review = this.review ? marks(this.lesson.id) : null, { lines } = this.scene;
    this.lineEls = lines.map((ln, i) => {
      const li = lineRow({ i, t: this.text(i), you: this.mine(i), color: this.colors[ln.role], mark: this.marks[ln.role], name: this.roleName(ln.role), onPlay: () => this.playFrom(i) });
      if (review) {
        const spoken = this.scene.spoken?.[`${i}:${this.v}`];
        li.append(h('div.review-row', {}, h('button.btn', { type: 'button', 'aria-label': `Play line ${i + 1}`, onclick: () => this.replay(i) }, 'This line only'),
          h('button.btn', { type: 'button', 'aria-label': `Report line ${i + 1}`, onclick: () => this.report(i) }, 'Report')), this.reviewBox(i, review));
        if (spoken) li.append(h('p.spoken', {}, `The voice was given: ${spoken}`));
      }
      setHidden(li, this.hiddenKind(i) !== 'false', this.hiddenKind(i));
      return li;
    });
    this.linesEl.replaceChildren(...this.lineEls);
    const sheets = lines.map((ln, i) => ({ t: this.text(i), you: this.mine(i), name: this.roleName(ln.role) }));
    this.finish = new Finish({ lesson: this.lesson, course: this.course, scene: this.scene, idx: this.idx, lines: sheets,
      clip: (i) => ({ src: this.variant.audio, cues: this.variant.cues, i, hi: this.text(i).hi }), voiceLabel: (i) => this.voiceLabel(lines[i].role),
      onTurn: (d) => { this.deck.go(this.deck.i + d); this.finish.open(); } });
    this.deck = new LineDeck({ lines: sheets, vocab: this.vocab, extra: this.finish.sheets, driver: (i) => this.driver(i), times: (i) => this.times(i), kind: (i) => this.hiddenKind(i),
      onTurn: (i) => this.turned(i), onTap: (i) => this.replay(i), onHold: (on) => { if (on) { store.set('heldOnce', true); if (this.tip) this.tip.style.visibility = 'hidden'; } }, onWord: openGloss, onFlag: (i) => this.report(i) });
    if (this.firstScene && this.mode === 'listen') this.deck.pages[0].inner.append(this.tip = h('p.tip', {}, 'Hold to repeat. Pull down to slow.'));
    this.body.replaceChildren(this.deck.el);
    this.deck.start(Math.max(0, this.player.index));
    if (this.player.index >= 0) this.onLine(this.player.index);
    this.paintCast();
    this.paintNow();
    if (this.audioFailed) this.showError(); // switching mode must not lose the message and its Try again
  }

  report(i) {
    const t = this.text(i), url = `${this.course.report_url}`;
    openReport({ scene: this.scene, i, t, v: this.v, githubUrl: url });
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
    const pr = progress[this.scene.id] || {}, { next } = this;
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
      this.scene.situation ? h('p.about-scene', {}, this.scene.situation) : null, // on phones the title over the photo leaves no room for it
      reviewPanel,
      pr.heard && this.mode === 'listen' && !this.finished ? h('section.panel.done-card', {},
        h('h2', {}, 'You\'ve heard this scene'),
        h('p', {}, pr.best != null ? `Best check score: ${pr.best} of ${pr.total}.` : 'Try Speak mode to say your lines, or Check to test your listening.')) : null,
      inScene.length ? h('section.panel', {},
        h('h2', {}, 'Words in this scene'),
        h('div.vocab-strip', {}, inScene.map((w) => h('button.chip', { type: 'button', 'data-know': words[w.hi] || '', onclick: () => openGloss(w) },
          h('span', { lang: 'hi', 'data-hi-only': '' }, w.hi), h('small', { 'data-ro-only': '' }, w.roman))))) : null,
      h('section.panel.voice-note', { 'aria-label': 'About these voices' },
        h('p', {}, 'AI-generated voices. Use the flag on a line to report a mistake.'))].filter(Boolean));
  }

  /** Put the pile where the sound is */
  syncDeck() { if (this.deck && this.player.index >= 0) { this.deck.go(this.player.index); this.paintCast(); } }
  /** A hand has thrown a sheet: the sound follows, as if a step key had been pressed */
  turned(i) {
    if (i >= this.count) { this.interrupt(); this.goOn = false; this.player.pause(); this.finish.open(); this.paintCast(); return; }
    this.interrupt();
    const on = this.player.playing || this.goOn;
    this.goOn = false;
    this.player.pause();
    this.player.seek(this.variant.cues[i][0] + 0.001);
    this.paintCast();
    clearTimeout(this.after);
    if (on) this.after = setTimeout(() => { if (this.mode === 'speak') this.continueSpeak(i); else if (this.repeat) this.one(i, { loop: true }); else this.player.play(); }, 240);
    this.announceLine(i, on ? 'moving' : 'step');
  }
  /** While the head is dragged the word under it trembles */
  touchWord() {
    const { index: i, time: t } = this.player;
    if (!this.deck || i < 0 || this.player.playing) return;
    const at = this.times(i).findLastIndex(([a]) => a <= t);
    this.deck.mount(i); this.deck.follow(i, t);
    this.deck.hangs.get(i).dip(Math.max(0, at) - (this.deck.part(i)?.from ?? 0), 0.5);
  }
  keepInList(i, behavior) {
    const box = this.linesEl, el = this.lineEls?.[i];
    if (!el || !this.side.contains(this.list) || box.scrollHeight <= box.clientHeight + 1) return;
    box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2, behavior: behavior || (reduced() ? 'auto' : 'smooth') });
  }

  // ---------- playback events ----------
  onLine(i) {
    this.stage.dataset.line = String(i);
    if (!this.lineEls) return;
    this.lineEls.forEach((el, j) => {
      el.dataset.active = String(j === i);
      el.classList.toggle('on-page', j === i); // the line that is heard lies on white paper in the list too
      el.setAttribute('aria-current', String(j === i));
      if (j < i) { el.dataset.heard = 'true'; this.reveal(j); }
    });
    if (this.player.playing) {
      if (this.mode === 'listen' && this.single == null && !this.player.stopAt) this.seen.add(i);
      if (this.hiddenKind(i) !== 'turn') this.reveal(i);
      if (this.deck.i !== i) this.deck.go(i);
    } else if (this.deck.i < this.count && this.deck.i !== i) this.deck.go(i);
    this.keepInList(i);
    this.paintCast();
    this.paintNow();
  }

  reveal(i) {
    if (this.heard.has(i) && this.deck?.pages[i].dataset.hidden === 'false') return;
    this.heard.add(i);
    if (this.lineEls?.[i]) setHidden(this.lineEls[i], false);
    this.deck?.hide(i, 'false');
  }

  onProgress({ t, i }) {
    const p = this.player, d = p.duration || this.variant.duration, cue = this.variant.cues[i];
    this.bar.progress({ t, d, i, n: this.count });
    if (!p.playing || !cue) return;
    const quiet = t > cue[1] + 0.04, k = quiet ? 0 : levelAt(this.env, t);
    if (this.lit) { if (this.lit.i === i) { this.lit.times ||= this.times(i); this.lit.line.setTimes(this.lit.times); this.lit.line.at(t, k); } return; }
    if (!this.deck) return;
    if (this.deck.i === i) this.deck.light(i, t, k);
    if (!quiet || this.single != null) return;
    if (i === this.hand) { this.askPassport(i); return; }
    // the voice has finished: turn the sheet in the pause, so the next line is there when it starts
    if (i + 1 < this.count && this.deck.i === i) { this.deck.hush(); this.deck.go(i + 1); this.paintCast(); }
  }

  // ---------- day 1, scene 2, first visit: the officer wants the passport ----------
  askPassport(i) {
    this.hand = -1;
    this.player.pause();
    const officer = this.castEls[this.scene.lines[i].role];
    this.handing = handOver({ host: this.body, target: () => officer, onDone: () => { this.closeHand(); this.player.playFrom(i + 1); } });
    this.setDock(this.handing.panel, { wave: true });
    this.handing.focus();
    announce('The officer wants your passport. Press Hand it over.');
  }
  closeHand() { if (!this.handing) return; const x = this.handing; this.handing = null; x.destroy(); this.setDock(null); }

  onEnded() {
    if (!this.deck) return;
    this.lineEls.forEach((el, j) => { el.dataset.heard = 'true'; this.reveal(j); });
    this.closeTurn();
    const saidAll = this.scene.lines.every((ln, i) => !this.mine(i) || this.practised.has(i));
    const enough = this.mode === 'speak' || this.seen.size >= Math.ceil(this.count * 0.8);
    const done = () => this.lesson.scenes.every((s) => progress[s.id]?.heard), before = done(), first = enough && !progress[this.scene.id]?.heard;
    if (enough) markScene(this.scene.id, this.mode === 'speak' && saidAll ? { heard: true, spoke: true } : { heard: true });
    this.finished = true; // stays until playback or a seek; the pause that follows the end does not overwrite it
    this.paintNow();
    announce(first ? 'Scene finished. Marked as heard.' : 'Scene finished.');
    this.renderAside();
    this.deck.hush();
    this.deck.go(this.count);
    this.paintCast();
    this.showEndCard(enough, saidAll);
    if (enough) this.finish.stamp({ dayNow: done() && !before }); else this.finish.open();
  }

  /** The one place that says what to do next. One orange key: practise after listening, check after speaking. */
  showEndCard(done, saidAll) {
    const { next } = this, dayDone = this.lesson.scenes.every((s) => progress[s.id]?.heard);
    const nextDay = dayDone && !next ? nextDayId(this.course, this.lesson.id) : null;
    const speaking = this.mode === 'speak';
    this.endCard = h('section.end-card.panel-in', { 'aria-labelledby': 'end-title' },
      h('div.end-top', {}, h('h2#end-title', { tabindex: '-1' }, dayDone ? `Day ${this.lesson.day} complete` : done ? 'Scene done' : 'End of the scene'),
        h('button.link-btn', { type: 'button', onclick: () => { this.interrupt(); this.player.seek(0); this.syncDeck(); this.togglePlay(); } }, 'Again'),
        next ? h('a.go.onward', { href: `#/scene/${next.id}` }, 'Next scene')
          : h('a.go.onward', { href: `#/day/${nextDay || this.lesson.id}` }, nextDay ? 'Next day' : 'Back to the day')),
      h('p', {}, speaking && !saidAll ? 'You reached the end. Try the lines you skipped.'
        : speaking ? 'You said every one of your lines.'
          : dayDone ? 'You\'ve heard every scene of this day.'
            : 'Now say your side of it.'),
      h('div.end-actions', {},
        speaking ? null : h('button.btn.hot', { type: 'button', onclick: () => this.setMode('speak') }, 'Practise my lines'),
        h('button.btn', { type: 'button', class: speaking ? 'hot' : '', onclick: () => this.setMode('check') }, 'Check my listening')));
    const had = this.dock.contains(document.activeElement);
    this.navEl.hidden = true;
    this.setDock(this.endCard);
    if (had) this.endCard.querySelector('#end-title').focus({ preventScroll: true });
  }
  closeEnd() { if (!this.endCard) return; const had = this.endCard.contains(document.activeElement); this.endCard = null; this.navEl.hidden = false; this.setDock(null); if (had) this.bar.playBtn.focus({ preventScroll: true }); }

  // ---------- modes ----------
  setMode(m) {
    if (m === this.mode) return;
    this.interrupt(); this.goOn = false;
    if (this.repeat) { this.repeat = false; this.bar.setRepeat(false); }
    clearTimeout(this.after);
    this.mode = m; this.hand = -1;
    this.player.pause();
    this.player.stopAt = null;
    if (this.player.audio.ended || this.player.index === this.count - 1) this.player.seek(0);
    this.modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
    history.replaceState(history.state, '', `#/scene/${this.scene.id}${m === 'listen' ? '' : `?mode=${m}`}`);
    if (m === 'speak') this.heard = new Set([...this.heard].filter((i) => !this.mine(i)));
    this.renderBody();
    this.renderAside();
    announce({ listen: 'Listen mode', speak: 'Speak mode: the player stops before each of your lines', check: 'Check mode' }[m]);
  }

  // ---------- Speak ----------
  nextLearnerLine(from) {
    for (let j = from; j < this.count; j++) if (this.mine(j)) return j;
    return null;
  }
  /** Play up to the learner's next line, then hand over */
  continueSpeak(from) {
    const j = this.nextLearnerLine(from);
    this.pendingTurn = j;
    if (j === from) { this.player.seek(this.variant.cues[j][0] + 0.001); this.showTurn(j); return; }
    this.player.playFrom(from, j);
  }
  onStopped() {
    if (this.mode !== 'speak' || this.pendingTurn == null) return;
    const j = this.pendingTurn;
    this.pendingTurn = null;
    this.player.seek(this.variant.cues[j][0] + 0.001);
    this.showTurn(j);
  }

  /** End the open turn: drop the take, give the keys back, and hide the line again unless it has been heard */
  closeTurn() {
    const j = this.turnIndex;
    if (j == null) return;
    const had = this.turn.el.contains(document.activeElement);
    this.turnIndex = null;
    this.turn.close(); this.turn = null;
    this.stage.dataset.turn = 'false';
    this.setDock(null);
    if (had) this.bar.playBtn.focus({ preventScroll: true });
    if (!this.heard.has(j) && this.deck) { this.deck.hide(j, this.hiddenKind(j)); if (this.lineEls) setHidden(this.lineEls[j], this.hiddenKind(j) !== 'false', 'turn'); }
  }
  turnHeard() { const j = this.turnIndex; this.practised.add(j); this.heard.add(j); this.turn.heard(); }

  showTurn(j) {
    this.closeTurn();
    this.pendingTurn = null;
    this.turnIndex = j;
    this.deck.go(j);
    this.stage.dataset.turn = 'true';
    this.turn = new Turn({ recorder: this.recorder, en: this.text(j).en, page: this.deck.pages[j], line: this.deck.mount(j),
      model: () => ({ env: this.env, from: this.variant.cues[j][0], to: this.variant.cues[j][1] }), pause: () => { this.rep.stop(); this.single = null; this.player.pause(); },
      onHear: () => this.replay(j), onPractised: () => this.practised.add(j),
      onReveal: () => { this.deck.hide(j, 'false'); setHidden(this.lineEls[j], false); },
      onDone: () => { this.heard.add(j); this.rep.stop(); this.single = null; this.closeTurn(); if (j + 1 < this.count) { this.continueSpeak(j + 1); this.syncDeck(); } else this.onEnded(); } });
    this.setDock(this.turn.el, { wave: true });
    this.turn.start();
    this.paintCast();
    this.paintNow();
  }

  // ---------- Check ----------
  renderCheck(attempt = 0) {
    this.navEl.hidden = true; // while a quiz runs, and on its result, the way onward is in the quiz itself
    this.check?.destroy();
    this.linesEl.replaceChildren();
    const { next } = this;
    const nav = (full = false) => {
      const cls = (solid) => `button.btn${solid ? '.hot' : ''}`;
      const onward = h(`a.btn${full ? '.hot' : ''}`, { href: next ? `#/scene/${next.id}` : `#/day/${this.lesson.id}` }, next ? 'Next scene' : `Back to day ${this.lesson.day}`);
      const retry = h(cls(!full), { type: 'button', onclick: () => this.renderCheck(attempt + 1) }, 'Try new questions');
      const again = h('button.btn', { type: 'button', onclick: () => this.setMode('listen') }, 'Listen again');
      return h('div.end-actions', {}, full ? [onward, retry, again] : [retry, again, onward]);
    };
    this.check = new Check({ lesson: this.lesson, scene: this.scene, v: this.v, attempt, host: this.body, dock: (panel) => this.setDock(panel),
      play: (i) => { if (!this.audioFailed) this.one(i); }, quiet: () => { this.rep?.stop(); this.single = null; }, light: (line, i) => { this.lit = line ? { line, i } : null; },
      name: (i) => this.roleName(this.scene.lines[i].role), voiceLabel: (i) => this.voiceLabel(this.scene.lines[i].role), nav,
      onDone: (score, total) => { markScene(this.scene.id, { best: Math.max(score, progress[this.scene.id]?.best ?? 0), total }); this.renderAside(); } });
    if (this.audioFailed) this.showError();
  }

  destroy() {
    clearTimeout(this.after);
    this.sound = null;
    this.closeTurn(); this.closeHand();
    this.listSheet?.close();
    this.rep.destroy();
    this.finish?.destroy(); this.deck?.destroy(); this.check?.destroy();
    this.deck = this.check = this.finish = this.lineEls = null;
    this.player.destroy();
    this.bar.destroy();
    document.removeEventListener('bch:solo', this.onSolo);
    this.wideMq.removeEventListener('change', this.onWide);
    this.offCover?.();
    document.removeEventListener('focusin', this.onFocus);
    this.dock.remove();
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
