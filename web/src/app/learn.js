// Learn: what to do next, and the 20 days as cards, grouped by subject. Day: its conversations and how far each one is.
import { h } from '../js/util.js';
import { loadLesson } from '../js/data.js';
import { PARTS } from '../js/parts.js';
import { photo } from '../js/photo.js';
import { dayProgress, lastPlace, progress } from '../js/state.js';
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

export function learn({ course, videos }) {
  const now = goOn(course), step = nextStep(now.scene.id) || 'listen', done = course.days.filter((d) => dayProgress(d).state === 'done').length;
  const fresh = !lastPlace(), pic = (o) => picture(videos, now.scene.id, { sizes: '(min-width: 900px) 760px, 100vw', ...o });
  const hero = h('section.hero', { 'aria-labelledby': 'go-on' },
    h('div.stage', { 'data-lit': true }, pic({ eager: true }), dust(),
      h('div.hero-text', {}, h('div', {}, h('h2#go-on', {}, now.scene.title_en), h('p', {}, `Day ${now.day.day}, conversation ${now.k + 1} of ${now.day.scenes.length}`)),
        h('a.btn.main', { href: link(now.scene.id, step) }, fresh ? 'Start' : `Continue: ${STEP[step].toLowerCase()}`))),
    h('div.mirror', { 'aria-hidden': 'true' }, pic()));
  // conversations with moving pictures, one for each style of this prototype
  const living = Object.keys(videos.sets || {}).map((id) => {
    const k = Object.keys(videos.scenes).find((x) => Object.values(videos.scenes[x]).includes(id)), day = course.days.find((d) => d.scenes.some((x) => x.id === k));
    return day && { day, s: day.scenes.find((x) => x.id === k), set: videos.sets[id] };
  }).filter(Boolean);
  const demo = living.length ? h('section.demo', {}, h('h2', {}, 'Talk with someone'), h('div.demo-row', {}, living.map(({ day, s, set }) => card({ href: link(s.id), pic: livePicture(set), title: s.title_en, note: `Day ${day.day}, ${set.style}` })))) : null;

  const parts = PARTS.map((part) => {
    const days = course.days.filter((d) => d.day >= part.from && d.day <= part.to);
    return days.length ? h('section.part', {}, h('h2', {}, part.en), h('ol.days', {}, days.map((d) => {
      const pr = dayProgress(d), here = d.id === now.day.id;
      return h('li', {}, card({ href: `#/day/${d.id}`, state: pr.state, here, pic: dayPicture(videos, d, { sizes: '(min-width: 900px) 240px, 50vw' }), title: d.title_en,
        note: `Day ${d.day}${pr.state === 'done' ? ', done' : pr.heard ? `, ${pr.heard} of ${pr.total}` : here ? ', you are here' : ''}`, part: pr.heard / pr.total }));
    }))) : null;
  });
  return { title: 'Learn', el: h('div.page.learn', {}, h('div.glow', { 'aria-hidden': 'true' }, pic()),
    h('header.top', {}, h('img', { src: 'img/badge-s.webp', width: 240, height: 240, alt: '' }), h('div', {}, h('h1', { tabindex: '-1' }, 'Bolchaal Hindi'), h('p', {}, done ? `${done} of ${course.days.length} days done` : `${course.days.length} days of spoken Hindi`))),
    hero, demo, parts) };
}

/** A picture, a name and one quiet line; used for days and for conversations with video */
function card({ href, pic, title, note, state, here, part }) {
  return h('a.card', { href, 'data-lit': true, 'data-state': state, 'aria-current': here ? 'location' : null }, pic,
    h('span.card-text', {}, h('b', {}, title), h('small', {}, note)),
    state === 'done' ? h('i.card-done', {}, icon('check')) : null, part > 0 && state !== 'done' ? h('i.card-bar', {}, h('i', { style: { width: `${part * 100}%` } })) : null);
}

export async function dayPage({ course, videos, id }) {
  const day = course.days.find((d) => d.id === id);
  if (!day) throw new Error(`no day ${id}`);
  loadLesson(id).catch(() => {}); // ready before a conversation is opened
  const first = day.scenes.find((s) => nextStep(s.id));
  return { title: day.title_en, el: h('div.page.day', {},
    h('header.day-head', {}, dayPicture(videos, day, { eager: true, sizes: '(min-width: 900px) 480px, 100vw' }), h('a.round', { href: '#/', 'aria-label': 'Back to all days' }, icon('prev')),
      h('div', {}, h('p.day-hi', { lang: 'hi' }, day.title_hi), h('h1', { tabindex: '-1' }, `Day ${day.day}. ${day.title_en}`))),
    h('ol.talks', {}, day.scenes.map((s, k) => {
      const step = nextStep(s.id), p = progress[s.id], said = [p?.heard && 'Watched', p?.spoke && 'spoken', p?.best != null && 'checked'].filter(Boolean).join(', ');
      return h('li', {}, h('a', { href: link(s.id, step), 'data-state': !step ? 'done' : s === first ? 'next' : '' },
        h('span.num', {}, step ? k + 1 : icon('check')), h('span', {}, h('b', {}, s.title_en), h('small', {}, said ? `${said}${step ? `. Next: ${STEP[step].toLowerCase()}` : ''}` : `${s.lines} lines${sceneSet(videos, s.id) ? ', with video' : ''}`))));
    }))) };
}
