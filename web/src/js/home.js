// Home. The first visit opens on the first line of day 1, large and playable; later visits open on the next scene to hear.
// TEMPORARY LAYOUT: working and complete, but the magazine home (pile of covers, situations) is still to be built on it.
import { loadLesson } from './data.js';
import { dayProgress, lastPlace, onSettings, progress, setSetting, settings } from './state.js';
import { aiVoice, h, speakerName, store } from './util.js';
import { currentRoute, onLeave, setLanding } from './route.js';
import { svg } from './icons.js';
import { hang } from './line.js';
import { partOf } from './parts.js';
import { photo } from './photo.js';
import { rail } from './touch.js';
import { phrase, voice } from './voice.js';
import { previewNotice, resumeTarget, searchForm } from './views.js';

export function renderHome(main, course) {
  document.title = 'Bolchaal Hindi: spoken Hindi for travellers';
  if (!course.days.length) {
    main.replaceChildren(h('div.state', {}, h('h1', {}, 'No lessons are published yet'),
      h('p', {}, 'Lessons appear here once a teacher has checked them.')));
    return;
  }
  const { day: next, scene } = resumeTarget(course, lastPlace());
  const total = course.days.reduce((n, d) => n + d.scenes.length, 0);
  const heard = Object.values(progress).filter((p) => p.heard).length;
  const done = course.days.filter((d) => dayProgress(d).state === 'done').length;
  // First-visit state comes from localStorage synchronously, so the layout is known before anything else loads
  const first = !heard && !store.get('setupDone', false) && !!course.hero;
  const cover = first ? firstCover(course) : resumeCover(next, scene, heard, `${done} of ${course.days.length} days complete, ${heard} of ${total} scenes heard.`);

  const tickets = h('div.rail', {}, h('div.track', {}, course.days.map((d) => photo(d.id, { tag: 'a', par: true, sizes: '260px', cls: `ticket shade ${partOf(d.day).id}`, attrs: { href: `#/day/${d.id}` } }))));
  course.days.forEach((d, i) => tickets.firstChild.children[i].append(h('b.big', {}, h('span.sr-only', {}, 'Day '), d.day), h('span.ticket-t', {}, d.title_en)));
  const strip = h('section.strip', { 'data-bleed': '', 'aria-labelledby': 'days-title' },
    h('header', {}, h('h2#days-title.big', {}, 'Twenty days'), h('p', {}, 'From the airport to a festival at a friend\'s home.'),
      h('div.acts', {}, h('a.btn', { href: '#/course' }, 'See the whole course'), h('div.steps', {},
        h('button.tool', { type: 'button', 'aria-label': 'Earlier days', onclick: () => strips.step(-1) }, svg('prev')),
        h('button.tool', { type: 'button', 'aria-label': 'Later days', onclick: () => strips.step(1) }, svg('next'))))), tickets);
  main.replaceChildren(cover,
    h('div.after', {},
      h('p.lede', {}, 'Everyday situations in India. Listen to each conversation, follow it line by line, then practise your side.'),
      course.preview ? h('p.preview-note', {}, previewNotice()) : null),
    h('section.how', { 'aria-labelledby': 'how-title' }, h('h2#how-title', {}, 'Hold any phrase and it repeats. Pull it down and it slows.'),
      h('ol', {},
        h('li', {}, h('b', {}, 'Listen'), 'Hear the conversation. Each word lights up as it is spoken.'),
        h('li', {}, h('b', {}, 'Speak'), 'The voice stops before your lines, so you can say them and record yourself.'),
        h('li', {}, h('b', {}, 'Check'), 'A few quick listening questions.'))),
    strip, searchForm('home-q', 'Need a phrase right now?'));
  const strips = rail(tickets);
  strips.to(course.days.indexOf(next), { jump: true });
  onLeave(() => { voice.stop(); strips.destroy(); });
  cover.start();
  if (first) prefetchStart(course.hero);
}

/** Photo, headline, the hanging line of day 1 with its voice, the learner choice and Start: all on the first phone screen */
function firstCover(course) {
  const x = course.hero, day = course.days[0];
  const v = () => settings.variant;
  const text = () => (v() === 'f' && x.f ? { ...x, ...x.f } : x);
  const say = h('div.hero');
  const vn = h('span.ai.vn', {}, aiVoice(x.voice[v()]));
  const pick = (value, label) => h('button', { type: 'button', 'aria-pressed': String(v() === value), onclick: () => setSetting('variant', value) }, label);
  const choice = h('div.seg.on-stock-choice', { role: 'group', 'aria-labelledby': 'learn-as', 'aria-describedby': 'learn-why' }, pick('m', 'A man'), pick('f', 'A woman'));
  const foot = h('div.acts');
  const cover = h('section.cover.on-stock.print', { class: partOf(day.day).id, 'data-bleed': 'photo', 'data-sheet': '', 'data-first': 'true', 'aria-labelledby': 'home-title' },
    photo(day.id, { eager: true, sizes: '(min-width:900px) 66vw, 100vw', cls: 'shade vt' }),
    h('h1#home-title', {}, 'Spoken Hindi for real\u00a0life in India. ', h('span', {}, 'Twenty days of conversations, free.')),
    say, h('p.who', {}, h('b.nm', {}, speakerName({ en: x.role_en, learner: x.learner })), vn),
    h('div.choose', {}, h('p#learn-as', {}, 'I am learning as'), choice, h('p.hint#learn-why', {}, 'Hindi verbs change with the speaker.')), foot);
  let line, off;
  cover.start = () => {
    line = hang(say, text(), { max: innerWidth >= 900 ? 170 : 92, rows: innerWidth >= 900 ? 1 : 2, maxH: innerWidth >= 900 ? 260 : innerHeight * (innerHeight < 700 ? 0.17 : 0.24) });
    const clip = () => ({ src: x.audio[v()], cues: x.cue && [x.cue[v()]], i: 0, hi: text().hi });
    const { key } = phrase(line, clip, { label: 'Play this line' });
    foot.append(key, h('a.btn.hot.large', { href: `#/scene/${day.scenes[0].id}`, onclick: () => {
      store.set('setupDone', true);
      store.set('previewSeen', true); // the full sentence is on this page; the scene does not repeat it
      setLanding('play');
    } }, 'Start day 1'));
    off = onSettings((k) => {
      if (k !== 'variant') return;
      voice.stop(); line.set(text()); vn.textContent = aiVoice(x.voice[v()]);
      [...choice.children].forEach((b, i) => b.setAttribute('aria-pressed', String(v() === 'mf'[i])));
      prefetchStart(x);
    });
    onLeave(() => { off(); line.destroy(); });
    line.strum(1.2);
  };
  return cover;
}

function resumeCover(day, scene, heard, sum) {
  const say = h('div.hero-title', { 'aria-hidden': 'true' });
  const cover = h('section.cover.on-stock.print', { class: partOf(day.day).id, 'data-bleed': 'photo', 'data-sheet': '', 'aria-labelledby': 'start-title' },
    photo(scene.id, { eager: true, sizes: '(min-width:900px) 66vw, 100vw', cls: 'shade vt' }),
    h('h1#start-title', {}, heard ? 'Pick up where you left off' : `Start with day ${day.day}`),
    say, h('p.who', {}, h('span.sr-only', { lang: 'hi', 'data-hi-only': '' }, scene.title_hi), h('b.resume-t', {}, scene.title_en), h('span', {}, `Day ${day.day}: ${day.title_en}`)),
    h('p.hint', {}, sum), h('div.acts', {}, h('a.btn.hot.large', { href: `#/scene/${scene.id}` }, heard ? 'Continue' : 'Start listening')));
  cover.start = () => {
    // a title has no Roman spelling in the lesson data, so with "Roman only" the English title above stands alone
    const line = hang(say, { hi: scene.title_hi }, { silent: true, bars: false, max: innerWidth >= 900 ? 170 : 92, rows: innerWidth >= 900 ? 1 : 2, maxH: innerWidth >= 900 ? 260 : innerHeight * (innerHeight < 700 ? 0.2 : 0.26) });
    say.addEventListener('pointerdown', (e) => line.dip(line.near(e.clientX, e.clientY), 2));
    line.strum(1.2);
    onLeave(() => line.destroy());
  };
  return cover;
}

const prefetched = new Set();
/** Idle prefetch for the Start tap: day 1's lesson JSON and the chosen variant's first scene audio. Skipped under Save-Data. */
function prefetchStart(x) {
  if (navigator.connection?.saveData) return;
  const my = currentRoute();
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
  idle(() => {
    if (navigator.connection?.saveData || my !== currentRoute()) return;
    loadLesson(x.day).catch(() => {});
    const src = x.audio[settings.variant] || x.audio.m;
    if (!src || prefetched.has(src)) return;
    prefetched.add(src);
    fetch('media/' + src).then((r) => (r.ok ? r.blob() : Promise.reject())).catch(() => prefetched.delete(src));
  }, { timeout: 2000 });
}
