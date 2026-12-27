// Learn: today's lesson as three steps, one quick question, and the path of the day. Day: the path alone.
import { h } from '../js/util.js';
import { loadLesson } from '../js/data.js';
import { photo } from '../js/photo.js';
import { dayProgress, lastPlace, progress, settings } from '../js/state.js';
import { sceneSet } from './scene-video.js';
import { icon, topicIcon } from './icon.js';
import { livePicture } from './light.js';
import { warmup } from './warmup.js';
import { team } from './team.js';

/** What is left to do in a lesson: 'listen', 'speak', 'check' or null when all three are done */
export const nextStep = (id) => { const p = progress[id]; return !p?.heard ? 'listen' : !p.spoke ? 'speak' : p.best == null ? 'check' : null; };
const STEPS = [['listen', 'Watch', 'eye'], ['speak', 'Speak', 'mic'], ['check', 'Check', 'check']];
const link = (id, step) => `#/scene/${id}${step && step !== 'listen' ? `?mode=${step}` : ''}`;
const did = (id) => { const p = progress[id] || {}; return [!!p.heard, !!p.spoke, p.best != null]; };

/** The lesson to go on with: the last one opened if unfinished, else the first unfinished one after it */
export function goOn(course) {
  const all = course.days.flatMap((day) => day.scenes.map((scene, k) => ({ day, scene, k })));
  const at = Math.max(0, all.findIndex((x) => x.scene.id === lastPlace()?.scene));
  return [...all.slice(at), ...all.slice(0, at)].find((x) => nextStep(x.scene.id)) || all[0];
}

let says;
/** data/say.json: { sceneId: { hi, roman, f? } }, one sentence the learner says in each lesson */
const loadSays = () => (says ||= fetch('data/say.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => { says = null; return {}; }));
/** What you will say, as a speech bubble */
function bubble(x) {
  if (!x?.hi) return null;
  const t = settings.variant === 'f' && x.f ? x.f : x;
  return h('span.bubble', {}, h('span.sr-only', {}, 'You say: '), settings.script === 'roman' ? null : h('b', { lang: 'hi' }, t.hi), settings.script === 'hindi' ? null : h('small', { lang: 'hi-Latn' }, t.roman));
}
const portrait = (videos, scene) => { const set = sceneSet(videos, scene); return set ? livePicture(set) : photo(scene, { sizes: '160px', eager: true }); };

export async function learn({ course, videos }) {
  const now = goOn(course), id = now.scene.id, step = nextStep(id) || 'listen', fresh = !lastPlace();
  const [say, L] = await Promise.all([loadSays(), loadLesson(now.day.id).catch(() => null)]);
  const scene = L?.scenes.find((s) => s.id === id), me = L && Object.keys(L.roles).find((r) => L.roles[r].learner);
  const mine = scene?.lines.filter((l) => l.role === me).length, notes = [`${Math.round(now.scene.duration)} seconds`, mine ? `${mine} ${mine === 1 ? 'line' : 'lines'} to say` : 'your lines', 'five questions'];
  const done = did(id), all = course.days.flatMap((d) => d.scenes), finished = all.filter((s) => !nextStep(s.id)).length;
  const today = h('section.today', { 'aria-labelledby': 'go-on' },
    h('div.today-head', {}, h('span.face', {}, portrait(videos, id)), h('div', {}, h('p.sub', {}, `Day ${now.day.day}, lesson ${now.k + 1} of ${now.day.scenes.length}`), h('h2#go-on', {}, now.scene.title_en))),
    bubble(say[id]),
    h('ol.todo', {}, STEPS.map(([m, name, pic], k) => h('li', {}, h('a', { href: link(id, m), 'data-done': done[k] ? 'true' : null, 'aria-current': m === step ? 'step' : null },
      h('span.todo-i', {}, icon(done[k] ? 'check' : pic)), h('b', {}, name), h('small', {}, done[k] ? 'done' : notes[k]))))),
    h('a.btn.main', { href: link(id, step) }, fresh ? 'Start' : `Continue: ${STEPS.find(([m]) => m === step)[1].toLowerCase()}`));
  return { title: 'Learn', el: h('div.page.learn', {},
    h('header.top', {}, h('img', { src: 'img/badge-s.webp', width: 240, height: 240, alt: '' }), h('div', {}, h('h1', { tabindex: '-1' }, 'Bolchaal Hindi'), h('p', {}, fresh ? 'Learn to speak Hindi in 20 days' : `${finished} of ${all.length} lessons finished`))),
    h('div.cols', {}, beside(h('div.home-now', {}, today, L ? warmup(L, id, say[id]?.hi) : null)), path({ course, videos, say, id: now.day.id, now: id })), team()) };
}

/** On a wide screen the cards stay beside a long path. They may be taller than the screen, so app.css needs their height. */
function beside(el) {
  new ResizeObserver(() => el.style.setProperty('--h', `${el.offsetHeight}px`)).observe(el);
  return el;
}

export async function dayPage({ course, videos, id }) {
  const day = course.days.find((d) => d.id === id);
  if (!day) throw new Error(`no day ${id}`);
  loadLesson(id).catch(() => {}); // ready before a lesson is opened
  const next = day.scenes.find((s) => nextStep(s.id));
  return { title: day.title_en, el: h('div.page.day', {}, h('header.top', {}, h('a.round.back', { href: '#/', 'aria-label': 'Back to today' }, icon('prev')), h('h1', { tabindex: '-1' }, 'Your path')),
    path({ course, videos, say: await loadSays(), id, now: next?.id })) };
}

/** The 20 days as a row of numbers, and the lessons of one day as steps to walk along, with a stamp at the end */
function path({ course, videos, say, id, now }) {
  const box = h('section.path', { 'aria-label': 'Your path' }), days = h('ol.day-row'), way = h('div.way');
  const pick = (d) => {
    for (const li of days.children) li.firstChild.setAttribute('aria-pressed', String(li.firstChild.dataset.day === d.id));
    const pr = dayProgress(d), here = d.scenes.find((s) => s.id === now) || d.scenes.find((s) => nextStep(s.id)), shown = new Set();
    const steps = d.scenes.map((s, k) => {
      const set = sceneSet(videos, s.id), person = set && !shown.has(set.still) && shown.add(set.still), three = did(s.id), n = three.filter(Boolean).length, cur = s === here;
      return h('li.stop', { style: { '--o': [0, 1, 1.5, 1, 0, -1, -1.5, -1][k % 8] }, 'data-here': cur ? 'true' : null }, cur ? bubble(say[s.id]) : null,
        h('a', { href: link(s.id, nextStep(s.id)), 'aria-current': cur ? 'step' : null },
          h('span.coin', { 'data-n': n, 'data-person': person ? 'true' : null }, person ? livePicture(set) : icon(n === 3 ? 'check' : topicIcon(s.title_en))),
          h('b', {}, s.title_en), h('span.sr-only', {}, `, lesson ${k + 1}, ${n} of 3 steps done`)));
    });
    way.replaceChildren(h('header.way-head', {}, photo(d.id, { sizes: '(min-width: 900px) 700px, 100vw' }), h('div', {}, h('p', {}, `Day ${d.day}`), h('h2', {}, d.title_en), h('p', { lang: 'hi' }, d.title_hi)),
      h('span.way-n', {}, h('b', {}, pr.heard), ` of ${pr.total}`)),
    h('div.walk', {}, line, h('ol.stops', {}, steps)), h('p.stamp', { 'data-done': pr.state === 'done' ? 'true' : null }, icon(pr.state === 'done' ? 'check' : 'flag'), h('span', {}, pr.state === 'done' ? `Day ${d.day} done` : `Day ${d.day} stamp`)));
  };
  // one line through the middle of the steps; the walked part is green
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  line.setAttribute('class', 'walk-line'); line.setAttribute('aria-hidden', 'true');
  const trace = () => {
    const r = line.getBoundingClientRect(), at = [...way.querySelectorAll('.coin')].map((c) => { const b = c.getBoundingClientRect(); return { x: b.left - r.left + b.width / 2, y: b.top - r.top + b.height / 2, done: c.dataset.n === '3' }; });
    const curve = (list) => list.map((p, k) => { if (!k) return `M${p.x} ${p.y}`; const q = list[k - 1], m = (p.y - q.y) / 2; return `C${q.x} ${q.y + m} ${p.x} ${p.y - m} ${p.x} ${p.y}`; }).join('');
    let n = 0; while (at[n]?.done) n++;
    line.innerHTML = `<path d="${curve(at)}"/>${n ? `<path class="walked" d="${curve(at.slice(0, n + 1))}"/>` : ''}`;
  };
  new ResizeObserver(trace).observe(way);
  days.append(...course.days.map((d) => { const s = dayProgress(d).state; return h('li', {}, h('button', { type: 'button', 'data-day': d.id, 'data-state': s, 'aria-label': `Day ${d.day}, ${d.title_en}${s === 'done' ? ', done' : ''}`, onclick: () => pick(d) }, d.day)); }));
  pick(course.days.find((d) => d.id === id));
  // the chosen day is in view in the row of days
  requestAnimationFrame(() => { const b = days.querySelector('[aria-pressed=true]'); if (b) days.scrollLeft = b.offsetLeft - days.clientWidth / 2 + 24; });
  box.append(h('h2.path-title', {}, 'Your path'), days, way);
  return box;
}
