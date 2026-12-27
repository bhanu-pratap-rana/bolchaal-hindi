// Learn: what to do next, and the 20 days as stops on one route. Day: its conversations and how far each one is.
import { h } from '../js/util.js';
import { loadLesson } from '../js/data.js';
import { PARTS } from '../js/parts.js';
import { photo } from '../js/photo.js';
import { dayProgress, lastPlace, progress } from '../js/state.js';
import { sceneSet } from './scene-video.js';
import { icon } from './icon.js';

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
  const fresh = !lastPlace();
  const card = h('section.go-on', { 'aria-labelledby': 'go-on' }, picture(videos, now.scene.id, { eager: true, sizes: '(min-width: 900px) 400px, 100vw' }),
    h('div.go-text', {}, h('h2#go-on', {}, now.scene.title_en), h('p', {}, `Day ${now.day.day}, conversation ${now.k + 1} of ${now.day.scenes.length}`),
      h('a.btn.main', { href: link(now.scene.id, step) }, fresh ? 'Start' : `Continue: ${STEP[step].toLowerCase()}`)));
  // days with moving pictures, for the two styles of this prototype
  const living = Object.keys(videos.sets || {}).map((id) => {
    const k = Object.keys(videos.scenes).find((x) => Object.values(videos.scenes[x]).includes(id)), day = course.days.find((d) => d.scenes.some((x) => x.id === k));
    return day && { day, s: day.scenes.find((x) => x.id === k), set: videos.sets[id] };
  }).filter(Boolean);
  const demo = living.length ? h('section.demo', {}, h('h2', {}, 'Conversations with video'), h('div.demo-row', {}, living.map(({ day, s, set }) => h('a.tile-card', { href: link(s.id) }, h('span.ph', {}, h('img', { src: set.still, alt: '', style: { objectPosition: set.focus || '50% 30%' } })), h('b', {}, s.title_en), h('small', {}, `Day ${day.day}, ${set.style}`))))) : null;

  let turn = 0;
  const parts = PARTS.map((part) => {
    const days = course.days.filter((d) => d.day >= part.from && d.day <= part.to);
    if (!days.length) return null;
    const stops = days.map((d) => ({ d, x: [26, 74][turn++ % 2] })), n = stops.length;
    const y = (k) => (k + 0.5) * 100;
    const path = stops.map(({ x }, k) => (k ? `C ${stops[k - 1].x} ${y(k) - 40} ${x} ${y(k) - 60} ${x} ${y(k)}` : `M ${x} ${y(k)}`)).join(' ');
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', `0 0 100 ${n * 100}`); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = `<path d="${path}"/>`;
    return h('section.part', {}, h('h2', {}, part.en), h('div.map', { style: { '--n': n } }, s, h('ol', {}, stops.map(({ d, x }) => {
      const pr = dayProgress(d), here = d.id === now.day.id;
      return h('li', { style: { '--x': `${x}%` }, 'data-side': x < 50 ? 'left' : 'right' }, h('a.stop', { href: `#/day/${d.id}`, 'data-state': pr.state, 'aria-current': here ? 'location' : null },
        h('span.disc', {}, dayPicture(videos, d, { sizes: '96px' }), pr.state === 'done' ? h('i', {}, icon('check')) : null),
        h('span.stop-text', {}, h('b', {}, d.title_en), h('small', {}, `Day ${d.day}${pr.state === 'done' ? ', done' : pr.heard ? `, ${pr.heard} of ${pr.total}` : here ? ', you are here' : ''}`))));
    }))));
  });
  return { title: 'Learn', el: h('div.page.learn', {}, h('header.top', {}, h('img', { src: 'img/badge-s.webp', width: 240, height: 240, alt: '' }), h('div', {}, h('h1', { tabindex: '-1' }, 'Your journey'), h('p', {}, done ? `${done} of ${course.days.length} days done` : `${course.days.length} days of spoken Hindi`))),
    h('div.learn-side', {}, card, demo), h('div.learn-map', {}, parts)) };
}

export async function dayPage({ course, videos, id }) {
  const day = course.days.find((d) => d.id === id);
  if (!day) throw new Error(`no day ${id}`);
  loadLesson(id).catch(() => {}); // ready before a conversation is opened
  const first = day.scenes.find((s) => nextStep(s.id));
  return { title: day.title_en, el: h('div.page.day', {},
    h('header.day-head', {}, dayPicture(videos, day, { eager: true, sizes: '(min-width: 900px) 480px, 100vw' }), h('a.round', { href: '#/', 'aria-label': 'Back to your journey' }, icon('prev')),
      h('div', {}, h('p.day-hi', { lang: 'hi' }, day.title_hi), h('h1', { tabindex: '-1' }, `Day ${day.day}. ${day.title_en}`))),
    h('ol.talks', {}, day.scenes.map((s, k) => {
      const step = nextStep(s.id), p = progress[s.id], said = [p?.heard && 'Watched', p?.spoke && 'spoken', p?.best != null && 'checked'].filter(Boolean).join(', ');
      return h('li', {}, h('a', { href: link(s.id, step), 'data-state': !step ? 'done' : s === first ? 'next' : '' },
        h('span.num', {}, step ? k + 1 : icon('check')), h('span', {}, h('b', {}, s.title_en), h('small', {}, said ? `${said}${step ? `. Next: ${STEP[step].toLowerCase()}` : ''}` : `${s.lines} lines${sceneSet(videos, s.id) ? ', with video' : ''}`))));
    }))) };
}
