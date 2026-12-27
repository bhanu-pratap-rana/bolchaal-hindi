// Learn: what to do next, and the lessons as sets, one for each day, by topic. Day: all its lessons.
import { h } from '../js/util.js';
import { loadLesson } from '../js/data.js';
import { PARTS } from '../js/parts.js';
import { photo } from '../js/photo.js';
import { dayProgress, lastPlace, progress, settings } from '../js/state.js';
import { sceneSet } from './scene-video.js';
import { icon } from './icon.js';
import { dust, livePicture } from './light.js';

/** What is left to do in a conversation: 'listen', 'speak', 'check' or null when all three are done */
export const nextStep = (id) => { const p = progress[id]; return !p?.heard ? 'listen' : !p.spoke ? 'speak' : p.best == null ? 'check' : null; };
const STEP = { listen: 'Watch', speak: 'Speak', check: 'Check' };
const link = (id, step) => `#/scene/${id}${step && step !== 'listen' ? `?mode=${step}` : ''}`;
const picture = (videos, scene, o) => { const s = sceneSet(videos, scene); return s ? h('span.ph', {}, h('img', { src: s.still, alt: '', decoding: 'async', style: { objectPosition: s.focus || '50% 30%' } })) : photo(scene, o); };
const dayPicture = (videos, d, o) => picture(videos, d.scenes.find((s) => videos.scenes?.[s.id])?.id || d.scenes[0].id, o);

/** The conversation to go on with: the last one opened if unfinished, else the first unfinished one after it */
export function goOn(course) {
  const all = course.days.flatMap((day) => day.scenes.map((scene, k) => ({ day, scene, k })));
  const at = Math.max(0, all.findIndex((x) => x.scene.id === lastPlace()?.scene));
  return [...all.slice(at), ...all.slice(0, at)].find((x) => nextStep(x.scene.id)) || all[0];
}

let unit = null; // the group of days on the screen; kept while the app is open

export async function learn({ course, videos }) {
  const says = await loadSays(), now = goOn(course), step = nextStep(now.scene.id) || 'listen', done = course.days.filter((d) => dayProgress(d).state === 'done').length;
  const fresh = !lastPlace(), pic = (o) => picture(videos, now.scene.id, { sizes: '(min-width: 900px) 760px, 100vw', ...o });
  const hero = h('section.hero', { 'aria-labelledby': 'go-on' },
    h('div.stage', { 'data-lit': true }, pic({ eager: true }), dust(), h('div.hero-foot', {}, bubble(says[now.scene.id]),
      h('div.hero-text', {}, h('div', {}, h('h2#go-on', {}, now.scene.title_en), h('p', {}, `Day ${now.day.day}, lesson ${now.k + 1} of ${now.day.scenes.length}`)),
        h('a.btn.main', { href: link(now.scene.id, step) }, fresh ? 'Start' : `Continue: ${STEP[step].toLowerCase()}`)))),
    h('div.mirror', { 'aria-hidden': 'true' }, pic()));
  // lessons with moving pictures, one for each style of this prototype
  const living = Object.keys(videos.sets || {}).map((id) => {
    const k = Object.keys(videos.scenes).find((x) => Object.values(videos.scenes[x]).includes(id)), day = course.days.find((d) => d.scenes.some((x) => x.id === k));
    return day && { day, s: day.scenes.find((x) => x.id === k), set: videos.sets[id] };
  }).filter(Boolean);
  const demo = living.length ? h('section.demo', {}, h('h2', {}, 'Talk with someone'), h('div.demo-row', {}, living.map(({ day, s, set }) =>
    lesson({ s, say: says[s.id], pic: livePicture(set), note: `Day ${day.day}, ${set.style}` })))) : null;

  const units = PARTS.map((p) => ({ ...p, days: course.days.filter((d) => d.day >= p.from && d.day <= p.to) })).filter((p) => p.days.length);
  if (!units.some((u) => u.id === unit)) unit = units.find((u) => u.days.includes(now.day)).id;
  const sets = h('div.sets'), chips = h('div.chips', { role: 'group', 'aria-label': 'Topics' }, units.map((u) => h('button.chip', { type: 'button', 'data-unit': u.id, onclick: () => { unit = u.id; draw(); } }, u.en)));
  const draw = () => {
    for (const c of chips.children) c.setAttribute('aria-pressed', String(c.dataset.unit === unit));
    sets.replaceChildren(...units.find((u) => u.id === unit).days.map((d) => {
      const pr = dayProgress(d);
      return h('section.set', { 'aria-labelledby': `set-${d.id}` },
        h('a.set-head', { href: `#/day/${d.id}` }, h('span.num', { 'data-state': pr.state }, pr.state === 'done' ? icon('check') : d.day),
          h('span', {}, h(`h3#set-${d.id}`, {}, d.title_en), h('small', {}, `${count(d)}, ${Math.max(1, Math.round(d.minutes))} min`)),
          h('span.set-done', {}, `${pr.heard} of ${pr.total}`, icon('next'))),
        h('ol.shelf', {}, d.scenes.map((s, k) => h('li', {}, lesson({ s, k, say: says[s.id], pic: shot(videos, d, s, k), here: s === now.scene })))));
    }));
  };
  draw();
  return { title: 'Learn', el: h('div.page.learn', {}, h('div.glow', { 'aria-hidden': 'true' }, pic()),
    h('header.top', {}, h('img', { src: 'img/badge-s.webp', width: 240, height: 240, alt: '' }), h('div', {}, h('h1', { tabindex: '-1' }, 'Bolchaal Hindi'), h('p', {}, done ? `${done} of ${course.days.length} days done` : `${course.days.length} days of spoken Hindi`))),
    hero, demo, h('section.course', {}, h('h2', {}, 'Your lessons'), chips, sets)) };
}

export async function dayPage({ course, videos, id }) {
  const day = course.days.find((d) => d.id === id);
  if (!day) throw new Error(`no day ${id}`);
  loadLesson(id).catch(() => {}); // ready before a lesson is opened
  const says = await loadSays(), first = day.scenes.find((s) => nextStep(s.id)), pr = dayProgress(day);
  return { title: day.title_en, el: h('div.page.day', {},
    h('header.day-head', {}, dayPicture(videos, day, { eager: true, sizes: '(min-width: 900px) 480px, 100vw' }), h('a.round', { href: '#/', 'aria-label': 'Back to all days' }, icon('prev')),
      h('div', {}, h('p.day-hi', { lang: 'hi' }, day.title_hi), h('h1', { tabindex: '-1' }, `Day ${day.day}. ${day.title_en}`), h('p.day-sum', {}, `${count(day)}, ${pr.heard} watched`))),
    h('ol.talks', {}, day.scenes.map((s, k) => h('li', {}, lesson({ s, k, say: says[s.id], pic: shot(videos, day, s, k), here: s === first }))))) };
}
const count = (d) => `${d.scenes.length} ${d.scenes.length === 1 ? 'lesson' : 'lessons'}`;

let says;
/** data/say.json: { sceneId: { hi, roman, f? } }, one sentence the learner says in each lesson */
const loadSays = () => (says ||= fetch('data/say.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => { says = null; return {}; }));

/** What you will say, as a speech bubble */
function bubble(x) {
  if (!x?.hi) return null;
  const t = settings.variant === 'f' && x.f ? x.f : x;
  return h('span.bubble', {}, h('span.sr-only', {}, 'You say: '), settings.script === 'roman' ? null : h('b', { lang: 'hi' }, t.hi), settings.script === 'hindi' ? null : h('small', { lang: 'hi-Latn' }, t.roman));
}
/** The picture of one lesson. A day has one photograph, so each lesson shows its own part of it in its own light; the person is shown on the first lesson they are in. */
function shot(videos, day, s, k) {
  const person = sceneSet(videos, s.id) && day.scenes.find((x) => sceneSet(videos, x.id)) === s;
  const box = person ? picture(videos, s.id) : photo(day.id, { sizes: '480px' });
  if (!person) { box.style.setProperty('--zoom', [1.05, 1.7, 1.35, 2, 1.5][k % 5]); box.style.setProperty('--at', ['50% 50%', '15% 40%', '85% 60%', '60% 35%', '30% 85%', '75% 20%', '45% 70%'][k % 7]); }
  return box;
}
/** One lesson: a picture that opens it, what you will say, how long it takes, and how far you are (watched, spoken, checked) */
function lesson({ s, k, say, pic, note, here }) {
  const p = progress[s.id] || {}, step = nextStep(s.id), did = [p.heard, p.spoke, p.best != null], t = Math.round(s.duration);
  return h('a.lesson', { href: link(s.id, step), 'data-lit': true, 'data-hue': (k ?? 0) % 5, 'aria-current': here ? 'true' : null },
    h('span.shot', {}, pic, bubble(say), h('span.play', {}, icon(step ? 'play' : 'check')), h('span.time', { 'aria-hidden': 'true' }, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`)),
    h('span.lesson-text', {}, h('b', {}, k == null ? s.title_en : `${k + 1}. ${s.title_en}`), note ? h('small', {}, note) : null),
    k == null ? null : h('span.trio', {}, did.map((x) => h('i', { 'data-on': x ? 'true' : null })), h('span.sr-only', {}, `${did.filter(Boolean).length} of 3 steps done`)));
}
