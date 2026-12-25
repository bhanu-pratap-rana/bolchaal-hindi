// The course: every day as a photograph with its number, printed on the colour of its part, with one line of the day to hear.
// The passport: the same twenty places. A place is a one-colour print until you have been there; then the picture is in
// colour, and when all of its scenes have been heard it carries the course stamp (the owner's badge, unaltered) and the date.
import { dayProgress, lastPlace, onSettings, progress, stampDate } from './state.js';
import { $$, h, setTitle, store } from './util.js';
import { onLeave, currentRoute } from './route.js';
import { svg } from './icons.js';
import { PARTS, partOf } from './parts.js';
import { photo } from './photo.js';
import { reduced, spring } from './physics.js';
import { playKey, voice } from './voice.js';
import { clipOf, loadLines, startHref, voiceOf, words } from './cards.js';
import { offlineNote, resumeTarget, scenes, searchForm } from './views.js';

const badge = (cls) => h('img', { class: cls, src: 'img/badge-s.webp', width: 240, height: 240, alt: '', draggable: 'false' });

/** "Start day 1" or "Go on with day N": the same words and the same place as on home */
function goOn(course) {
  const { day, scene } = resumeTarget(course, lastPlace());
  const any = Object.values(progress).some((p) => p.heard);
  return { day, el: h('a.btn.hot.large', { href: startHref(course, day) || `#/scene/${scene.id}` }, any ? `Go on with day ${day.day}` : `Start day ${day.day}`) };
}

export async function renderCourse(main, course) {
  setTitle('Course');
  const my = currentRoute();
  const { day: next, el: go } = goOn(course);
  const parts = PARTS.map((p) => ({ ...p, days: course.days.filter((d) => partOf(d.day) === p) })).filter((p) => p.days.length);
  const done = course.days.filter((d) => dayProgress(d).state === 'done').length;
  const hear = new Map();
  const stop = (d, i) => {
    const pr = dayProgress(d), isNext = d === next, line = h('div.hear');
    hear.set(d.id, line);
    return h('li.stop', { class: `t${i}`, 'data-state': pr.state, 'data-next': isNext },
      h('a.stop-link', { href: `#/day/${d.id}` },
        h('span.shot', {}, photo(d.id, { sizes: `(min-width:700px) 60vw, ${i % 3 ? 44 : 100}vw` }), h('b.big.stop-n', { 'aria-hidden': 'true' }, d.day),
          isNext ? h('span.next-flag', {}, 'Next') : null, pr.state === 'done' ? badge('stamp') : null),
        h('span.big.stop-hi', { lang: 'hi', 'data-hi-only': '' }, d.title_hi),
        h('span.stop-en', {}, h('span.sr-only', {}, `Day ${d.day}. `), d.title_en),
        h('span.stop-meta', {}, pr.state === 'done' ? [svg('check'), 'All heard'] : pr.heard ? `${pr.heard} of ${pr.total} heard` : scenes(d.scenes.length))),
      line);
  };
  const tabs = parts.map((p) => h('button.tab', { type: 'button', class: `tab ${p.id}`, onclick: () => jump(p.id) }, p.en));
  const jump = (id) => { const t = document.getElementById(`part-${id}`); t.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' }); t.focus({ preventScroll: true }); };
  const bar = h('nav.switcher', { 'data-bleed': '', 'aria-label': 'Parts of the course' }, h('div', {}, tabs));
  main.replaceChildren(
    h('header.top.on-stock', { 'data-bleed': '', class: `top on-stock ${parts[0]?.id}` }, h('h1.big', {}, 'The course'),
      h('div.top-side', {}, h('p', {}, done ? `${done} of ${course.days.length} days finished.` : `${course.days.length} days, from the airport to a festival at a friend's home.`), go, offlineNote())),
    bar,
    ...parts.map((p) => h('section.part.on-stock', { class: `part on-stock ${p.id}`, 'data-bleed': '', 'aria-labelledby': `part-${p.id}` },
      h('header', {}, h(`h2#part-${p.id}.big`, { tabindex: '-1' }, p.en), h('p.part-days', {}, `Days ${p.days[0].day} to ${p.days.at(-1).day}`)),
      h('ol.stops.route', {}, p.days.map(stop)))),
    searchForm('course-q', 'Need a phrase right now?'));

  // the tab of the part that is on screen
  const seen = new IntersectionObserver((all) => {
    for (const e of all) if (e.isIntersecting) {
      const k = parts.findIndex((p) => e.target.classList.contains(p.id));
      tabs.forEach((t, i) => { if (i === k) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
      const box = bar.firstChild, t = tabs[k];
      box.scrollTo({ left: t.offsetLeft - (box.clientWidth - t.offsetWidth) / 2, behavior: reduced() ? 'auto' : 'smooth' });
    }
  }, { rootMargin: '-30% 0px -69% 0px' });
  $$('.part', main).forEach((s) => seen.observe(s));

  const drawn = [];
  const off = onSettings((k) => { if (k === 'variant') { voice.stop(); drawn.forEach((f) => f()); } });
  onLeave(() => { off(); seen.disconnect(); voice.stop(); });
  const rest = loadLines().then((more) => {
    if (!more || my !== currentRoute()) return;
    for (const [id, box] of hear) {
      const x = more.days[id];
      if (!x) continue;
      const ro = h('b.t-roman'), en = h('span'), ai = h('span.ai');
      const key = playKey('', (o) => voice.play(clipOf(x), o), 'sm');
      const fill = () => { const w = words(x); ro.textContent = w.roman; en.textContent = w.en; ai.textContent = voiceOf(x); key.setAttribute('aria-label', `Play: ${w.en}`); };
      fill(); drawn.push(fill);
      box.append(key, h('p', {}, ro, en, ai));
    }
  });
  await Promise.race([rest, new Promise((r) => { setTimeout(r, 40); })]);
}

// ---------- passport ----------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dateOf(d) { // 'YYYY-MM-DD' is the learner's own calendar day, so it is written out, never converted
  const [y, m, n] = (stampDate(d) || '').split('-').map(Number);
  return y ? h('time', { datetime: stampDate(d) }, `${n} ${MONTHS[m - 1]} ${y}`) : null;
}

export function renderPassport(main, course) {
  setTitle('Passport');
  const { el: go } = goOn(course);
  const state = course.days.map((d) => ({ d, ...dayProgress(d) }));
  const done = state.filter((x) => x.state === 'done');
  const heard = Object.values(progress).filter((p) => p.heard).length;
  const before = store.get('stampsSeen', []);
  const fresh = [];
  main.replaceChildren(
    h('header.top.on-stock.pass-top', { 'data-bleed': '', class: 'top on-stock move' }, h('h1.big', {}, 'Passport'),
      h('p.pass-count', {}, h('b.big', {}, done.length), ' ', h('span', {}, `of ${course.days.length} places stamped. ${heard ? `${scenes(heard)} heard so far.` : 'Nothing heard yet.'}`)),
      h('div.top-side', {}, h('p', {}, 'Hear every scene of a day and its place is stamped with the date.'), go)),
    ...PARTS.map((p) => {
      const here = state.filter((x) => partOf(x.d.day) === p);
      return here.length ? h('section.leaf.on-stock.print', { class: p.id, 'data-bleed': '', 'aria-labelledby': `leaf-${p.id}` }, h(`h2#leaf-${p.id}`, {}, p.en),
        h('ol.places', {}, here.map(({ d, state: s, heard: n, total }) => {
          const stamp = s === 'done' ? badge('stamp') : null;
          if (stamp && !before.includes(d.id)) fresh.push(stamp);
          return h('li.place', { class: `p${d.day % 5}`, 'data-state': s }, h('a.place-link', { href: `#/day/${d.id}` },
            h('span.shot', {}, photo(d.id, { sizes: '(min-width:900px) 300px, 44vw' }), h('b.big.place-n', { 'aria-hidden': 'true' }, d.day), stamp),
            h('span.place-t', {}, h('b', {}, h('span.sr-only', {}, `Day ${d.day}. `), d.title_en),
              h('span.place-s', {}, s === 'done' ? [h('span.sr-only', {}, 'Stamped '), dateOf(d) || 'Stamped'] : n ? `${n} of ${total} scenes heard` : 'Not visited yet'))));
        }))) : null;
    }).filter(Boolean));
  store.set('stampsSeen', done.map((x) => x.d.id));
  // a stamp you have not seen yet comes down when its place is on the screen
  if (!fresh.length || reduced()) return;
  const falls = [];
  fresh.forEach((s) => { s.style.opacity = 0; });
  const land = new IntersectionObserver((all) => { for (const e of all) if (e.isIntersecting) {
    land.unobserve(e.target);
    const s = e.target, fall = spring(1, (v) => { s.style.transform = `rotate(${(-14 - v * 20).toFixed(1)}deg) scale(${(1 + v * 1.1).toFixed(3)})`; s.style.opacity = v > 0.94 ? 0 : 1; });
    falls.push(fall);
    setTimeout(() => fall.to(0, { z: 0.62, r: 0.34, onRest: () => { s.style.transform = s.style.opacity = ''; } }), 260);
  } }, { threshold: 0.6 });
  fresh.forEach((s) => land.observe(s));
  onLeave(() => { land.disconnect(); falls.forEach((f) => f.stop()); });
}
