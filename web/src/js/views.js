// Small shared pieces and states: preview notice, where Continue goes, search box, breadcrumb, loading, not found, load failed.
import { lastPlace, progress } from './state.js';
import { h, setTitle } from './util.js';

/** The existing preview sentence (top banner and home) */
export const previewNotice = () => [h('b', {}, 'Preview. '), 'Lessons drafted with AI help, still being checked by a Hindi teacher. Voices are AI-generated.'];
export const scenes = (n) => `${n} ${n === 1 ? 'scene' : 'scenes'}`;

/**
 * Where "Continue" goes: the last scene if it has not been heard to the end, else the next unheard scene of that day,
 * else the first unheard scene of the next unfinished day. Falls back to the last scene when the course is complete.
 */
export function resumeTarget(course, last) {
  const { days } = course;
  const at = days.findIndex((d) => d.id === last?.day);
  const unheard = (s) => !progress[s.id]?.heard;
  if (at >= 0) {
    const day = days[at];
    const i = day.scenes.findIndex((s) => s.id === last.scene);
    const scene = [...day.scenes.slice(Math.max(0, i)), ...day.scenes].find(unheard);
    if (scene) return { day, scene };
  }
  const day = [...days.slice(at + 1), ...days].find((d) => d.scenes.some(unheard)) || days[Math.max(0, at)];
  return { day, scene: day.scenes.find(unheard) || day.scenes.find((s) => s.id === last?.scene) || day.scenes[0] };
}

/** The search box of home and course: opens the Words page with the results */
export const searchForm = (id, label) => h('form.find', { role: 'search', onsubmit: (e) => { e.preventDefault(); const q = e.target.q.value.trim(); location.hash = q ? `#/words?q=${encodeURIComponent(q)}` : '#/words'; } },
  h('label', { for: id }, label),
  h('div.find-row', {}, h('input', { id, name: 'q', type: 'search', placeholder: 'Try: how much, restroom, ticket', autocomplete: 'off' }),
    h('button.btn', { type: 'submit' }, 'Find')));

/** crumbs([label, href], [label]): always starts at the course page; the last one is the page itself */
export function crumbs(...steps) {
  return h('nav.crumbs', { 'aria-label': 'Breadcrumb' }, h('a', { href: '#/course' }, 'Course'),
    steps.map(([label, href]) => [h('span', { 'aria-hidden': 'true' }, '/'), href ? h('a', { href }, label) : h('span', {}, label)]));
}

/** Ways out of a dead end: the scene the learner was in, and the course */
function wayBack() {
  const last = lastPlace();
  return [last?.scene ? h('a.btn', { href: `#/scene/${last.scene}` }, 'Go to your last scene') : null, h('a.btn', { href: '#/course' }, 'Go to the course')];
}
export function loading() { return h('div.state', { 'aria-busy': 'true' }, h('p', {}, 'Loading…')); }
export function notFound(main) {
  setTitle('Page not found');
  main.replaceChildren(crumbs(['Page not found']), h('div.state', {}, h('h1', {}, 'This page doesn\'t exist'),
    h('p', {}, 'The link may be old or mistyped. Pick a day from the course instead.'),
    h('div.acts', {}, wayBack())));
}
export function loadFailed(main, retry, what = 'The lesson') {
  setTitle(`${what} didn't load`);
  main.replaceChildren(crumbs([`${what} didn't load`]), h('div.state', { role: 'alert' }, h('h1', {}, `${what} didn't load`),
    h('p', {}, navigator.onLine ? 'Something went wrong fetching it. Try again.' : 'You\'re offline and this day isn\'t saved on this device.'),
    h('div.acts', {}, h('button.btn.hot', { type: 'button', onclick: retry }, 'Try again'), wayBack())));
}

/** Voice names and licences, from course.json (Settings and About) */
export const voiceItems = (course) => Object.values(course.voices).filter((v, i, a) => a.findIndex((x) => x.label === v.label) === i)
  .map((v) => h('li', {}, `${v.label} (${v.gender === 'm' ? 'male' : 'female'} voice): ${v.licence}${v.commercial ? '' : '. Not licensed for commercial use: demo only.'}`));
