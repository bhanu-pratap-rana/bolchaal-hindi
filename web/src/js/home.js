// Home: a pile of magazine covers to throw, each a photo of a place with one real line of the course hanging on it, and one
// action under the pile that never moves: "Start day 1", or "Go on with day N" for someone who has begun. Below it three
// situations as strips of sheets that talk, the line that slows down, and the twenty days.
import { loadLesson } from './data.js';
import { dayProgress, lastPlace, onSettings, progress, setSetting, settings } from './state.js';
import { announce, h, store } from './util.js';
import { currentRoute, onLeave, setLanding } from './route.js';
import { svg } from './icons.js';
import { hang } from './line.js';
import { partOf } from './parts.js';
import { photo } from './photo.js';
import { deck, rail } from './touch.js';
import { voice } from './voice.js';
import { dayStrip, loadLines, startHref, talker, voiceOf, words } from './cards.js';
import { offlineNote, previewNotice, resumeTarget, scenes, searchForm } from './views.js';

const wide = () => innerWidth >= 900;
const sizes = () => (wide() ? { max: Math.min(180, innerWidth * 0.115), rows: 1, maxH: innerHeight * 0.26 } : innerWidth >= 700 ? { max: 160, rows: 2, maxH: innerHeight * 0.28 }
  : { max: 100, rows: 2, maxH: innerHeight * (innerHeight < 700 ? 0.17 : 0.235) });

export async function renderHome(main, course) {
  document.title = 'Bolchaal Hindi: spoken Hindi for travellers';
  if (!course.days.length) {
    main.replaceChildren(h('div.state', {}, h('h1', {}, 'No lessons are published yet'),
      h('p', {}, 'Lessons appear here once a teacher has checked them.')));
    return;
  }
  const my = currentRoute();
  const { day: next, scene } = resumeTarget(course, lastPlace());
  const heard = Object.values(progress).filter((p) => p.heard).length;
  // First-visit state comes from localStorage synchronously, so the layout is known before anything else loads
  const first = !heard && !store.get('setupDone', false);
  // a build with only a few days may have no covers of its own: the first line of the course stands in
  const lines = course.covers?.length ? course.covers : course.hero ? [{ ...course.hero, title_en: course.days[0].scenes[0].title_en }] : [];
  const talkers = []; // everything that is spoken: redrawn when the learner changes
  const starts = [];  // what can only be measured in the page

  // ---------- the pile ----------
  const pages = lines.map((x, i) => cover(x, i === 0 && first));
  if (!first) pages.unshift(resumePage());
  const pile = h('div.pile', {}, pages);
  let dk = null;
  const turn = (d) => { if (d > 0) dk.next(); else dk.prev(); };
  const front = h('section.front.on-ink', { 'data-bleed': 'photo', 'data-first': String(first), 'aria-labelledby': 'home-title' },
    h('h1#home-title', {}, 'Spoken Hindi for real\u00a0life in India. ', h('span', {}, `${course.days.length} days of conversations, free.`)),
    pile, h('div.turns.on-stock', {}, h('button.tool', { type: 'button', 'aria-label': 'Previous cover', onclick: () => turn(-1) }, svg('prev')), h('button.tool', { type: 'button', 'aria-label': 'Next cover', onclick: () => turn(1) }, svg('next'))),
    first ? firstBand() : nextBand());

  const strip = dayStrip(course, { id: 'days-title', title: `${course.days.length === 20 ? 'Twenty' : course.days.length} days`, text: 'From the airport to a festival at a friend\'s home.', at: next, link: h('a.btn', { href: '#/course' }, 'See the whole course') });
  strip.el.prepend(photo('hero-3', { sizes: '(min-width:900px) 44vw, 100vw', cls: 'strip-ph' }));
  main.replaceChildren(front,
    h('div.after', {}, offlineNote(),
      h('p.lede', {}, 'Listen to a conversation, follow it line by line, then practise your side.'),
      course.preview ? h('p.preview-note', {}, previewNotice()) : null),
    strip.el, searchForm('home-q', 'Need a phrase right now?'));
  for (const f of starts) f();
  strip.start();
  // the promise stands at the foot of the photo that is on top
  const promise = () => { const box = pages[dk?.i || 0]?.querySelector('.ph'); if (box) front.style.setProperty('--shot', `${box.offsetHeight}px`); };
  promise();
  const ro = new ResizeObserver(promise);
  pages.forEach((p) => ro.observe(p.querySelector('.ph')));
  dk = deck(pile, pages, { loop: pages.length > 2, peek: wide() ? 16 : 12, onChange: (i, by) => {
    voice.stop(); promise();
    const l = pages[i].hangs;
    if (by !== 'hand') announce(l?.text.en ? `${l.text.en} ${pages[i].dataset.name}` : pages[i].dataset.name);
    setTimeout(() => l?.strum(0.5), 260);
  } });
  setTimeout(() => pages[0].hangs?.strum(1.3), 350);

  const off = onSettings((k) => {
    if (k !== 'variant') return;
    voice.stop();
    for (const t of talkers) { t.set(); t.label.textContent = voiceOf(t.x); }
    for (const b of front.querySelectorAll('[data-as]')) b.setAttribute('aria-pressed', String(b.dataset.as === settings.variant));
    if (first) prefetchStart(course);
  });
  const rails = [];
  onLeave(() => { off(); ro.disconnect(); voice.stop(); strip.stop(); dk.destroy(); rails.forEach((r) => r.destroy()); talkers.forEach((t) => t.line.destroy()); });
  if (first) prefetchStart(course);

  // ---------- below the first screen: situations and the slow line, when their lines have arrived ----------
  const rest = loadLines().then((more) => {
    if (!more || my !== currentRoute()) return;
    const at = starts.length;
    const parts = more.rails.map(situation);
    if (more.slow) parts.push(slowly(more.slow));
    strip.el.before(...parts);
    starts.slice(at).forEach((f) => f());
  });
  // coming back: the page has its full height before the router restores the scroll position
  await Promise.race([rest, new Promise((r) => { setTimeout(r, 40); })]);

  function speak(host, x, size, o) {
    const t = Object.assign(talker(host, x, size, o), { x, label: h('span.ai', {}, voiceOf(x)) });
    talkers.push(t);
    return t;
  }

  function cover(x, eager) {
    const say = h('div.say'), label = h('span.slot-ai'), row = h('div.line-keys');
    const page = h('article.cover.on-stock.print', { class: partOf(x.day).id, 'data-sheet': '', 'data-shot': '', 'data-name': x.title_en, 'aria-label': x.title_en },
      photo(x.scene, { tag: 'a', eager, sizes: '(min-width:900px) 67vw, 100vw', cls: `shade${eager ? ' vt' : ''}`, attrs: { href: `#/scene/${x.scene}`, tabindex: '-1', 'aria-hidden': 'true' } }),
      say, h('p.from', {}, h('a.go', { href: `#/scene/${x.scene}` }, x.title_en), label), row);
    starts.push(() => { const t = speak(say, x, sizes()); row.append(...t.keys); label.replaceWith(t.label); page.hangs = t.line; });
    return page;
  }

  /** Someone who has begun: the scene to go on with lies on top of the pile */
  function resumePage() {
    const say = h('div.say', { 'aria-hidden': 'true' });
    const page = h('article.cover.resume.on-stock.print', { class: partOf(next.day).id, 'data-sheet': '', 'data-shot': '', 'data-name': scene.title_en, 'aria-labelledby': 'next-title' },
      photo(scene.id, { tag: 'a', eager: true, sizes: '(min-width:900px) 67vw, 100vw', cls: 'shade vt', attrs: { href: `#/scene/${scene.id}`, tabindex: '-1', 'aria-hidden': 'true' } }),
      say, h('div.next-up', {}, h('span.sr-only', { lang: 'hi', 'data-hi-only': '' }, scene.title_hi), h('h2#next-title', {}, scene.title_en), h('p', {}, `Day ${next.day}: ${next.title_en}`)));
    starts.push(() => {
      // a title has no Roman spelling in the lesson data, so with "Roman only" the English title stands alone
      const line = hang(say, { hi: scene.title_hi }, { silent: true, bars: false, ...sizes(), maxH: innerHeight * 0.3 });
      say.addEventListener('pointerdown', (e) => line.dip(line.near(e.clientX, e.clientY), 2));
      page.hangs = line;
      onLeave(() => line.destroy());
    });
    return page;
  }

  // ---------- the action under the pile ----------
  function firstBand() {
    const pick = (value, label) => h('button', { type: 'button', 'data-as': value, 'aria-pressed': String(settings.variant === value), onclick: () => setSetting('variant', value) }, label);
    const day = course.days[0], desk = startHref(course, day);
    return h('div.band', {},
      h('div.choose', {}, h('p#learn-as', {}, 'I am learning as'),
        h('div.seg', { role: 'group', 'aria-labelledby': 'learn-as', 'aria-describedby': 'learn-why' }, pick('m', 'A man'), pick('f', 'A woman')),
        h('p.hint#learn-why', {}, 'Hindi verbs change with the speaker.')),
      h('a.btn.hot.large', { href: desk || `#/scene/${day.scenes[0].id}`, onclick: () => {
        store.set('setupDone', true);
        store.set('previewSeen', true); // the full sentence is on this page; the next one does not repeat it
        if (!desk) setLanding('play');
      } }, `Start day ${day.day}`));
  }
  function nextBand() {
    const p = dayProgress(next), done = course.days.filter((d) => dayProgress(d).state === 'done').length;
    return h('div.band', {}, h('p.sum', {}, h('b', {}, `${p.heard} of ${scenes(p.total)} heard`), h('a.go', { href: '#/passport' }, `Passport: ${done} of ${course.days.length}`)),
      h('a.btn.hot.large', { href: `#/scene/${scene.id}` }, heard ? `Go on with day ${next.day}` : `Start day ${next.day}`));
  }

  // ---------- a situation: the place, and sheets with what you would say there ----------
  function situation(r, ri) {
    const d = course.days.find((x) => x.id === r.day);
    const sheets = r.items.map((x, i) => {
      const say = h('div.say'), row = h('div.line-keys'), label = h('span.slot-ai');
      const el = h('article.slip.print', { class: `s${i % 4} ${i % 4 === 1 ? 'on-page' : i % 4 === 3 ? 'on-ink' : 'on-stock'}`, 'data-sheet': '', 'aria-label': x.title_en }, say, row, label, h('a.go', { href: `#/scene/${x.scene}` }, x.title_en));
      starts.push(() => { const t = speak(say, x, { max: wide() ? 84 : 58, rows: 3 }, { cls: 'sm' }); row.append(...t.keys); label.replaceWith(t.label); });
      return el;
    });
    const box = h('div.rail', {}, h('div.track', {}, photo(d.id, { tag: 'a', par: true, sizes: '(min-width:900px) 700px, 90vw', cls: 'pic shade', attrs: { href: `#/day/${d.id}` } }), sheets));
    box.querySelector('.pic').append(h('span', {}, `Day ${d.day}, ${scenes(d.scenes.length)}`));
    let strip_ = null;
    starts.push(() => { strip_ = rail(box); rails.push(strip_); });
    return h('section.situ', { class: `r${ri} ${partOf(d.day).id}`, 'data-bleed': '', 'aria-labelledby': `situ-${d.id}` },
      h('header', {}, h(`h2#situ-${d.id}`, {}, h('span.big', { lang: 'hi', 'data-hi-only': '' }, d.title_hi), h('span.situ-en', {}, d.title_en)),
        h('div.steps', {}, h('button.tool', { type: 'button', 'aria-label': `Back in: ${d.title_en}`, onclick: () => strip_.step(-1) }, svg('prev')),
          h('button.tool', { type: 'button', 'aria-label': `Forward in: ${d.title_en}`, onclick: () => strip_.step(1) }, svg('next')))), box);
  }

  function slowly(x) {
    const say = h('div.say'), row = h('div.line-keys'), label = h('span.slot-ai');
    const out = h('span.rate', { 'aria-hidden': 'true' }, '1.0\u00d7');
    starts.push(() => {
      const t = speak(say, x, { max: wide() ? 170 : innerWidth >= 700 ? 120 : 84, rows: wide() ? 2 : 4 }, { onRate: (r) => { out.textContent = `${(r ?? settings.speed).toFixed(1)}\u00d7`; } });
      row.append(...t.keys, out); label.replaceWith(t.label);
    });
    return h('section.slowly.on-ink.print', { 'data-bleed': '', 'data-sheet': '', 'aria-labelledby': 'slow-title' },
      photo('hero-1', { sizes: '(min-width:900px) 66vw, 100vw' }), say,
      h('div.slow-how', {}, h('h2#slow-title', {}, 'Hold any phrase and it repeats. Pull it down and it slows.'), row, label));
  }
}

const prefetched = new Set();
/** Idle prefetch for the Start tap: day 1's lesson JSON and the first audio it plays, for the chosen learner. Skipped under Save-Data. */
function prefetchStart(course) {
  if (navigator.connection?.saveData) return;
  const x = course.open || course.hero, my = currentRoute();
  if (!x) return;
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
