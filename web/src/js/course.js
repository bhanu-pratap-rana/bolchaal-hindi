// Course page and Passport page: all days by part of the course, and which places have been heard.
// TEMPORARY LAYOUT for both: complete and working; the unequal photo mosaic and the stamped passport are still to be built.
import { dayProgress, lastPlace, progress, stampDate } from './state.js';
import { h, setTitle } from './util.js';
import { svg } from './icons.js';
import { PARTS, partOf } from './parts.js';
import { photo } from './photo.js';
import { resumeTarget, scenes, searchForm } from './views.js';

export function renderCourse(main, course) {
  setTitle('Course');
  const next = resumeTarget(course, lastPlace()).day;
  const parts = PARTS.map((p) => ({ ...p, days: course.days.filter((d) => partOf(d.day) === p) })).filter((p) => p.days.length);
  const stop = (d) => {
    const pr = dayProgress(d);
    return h('li.stop', { 'data-state': pr.state, 'data-next': d === next },
      h('a.stop-link', { href: `#/day/${d.id}` }, photo(d.id, { sizes: '(min-width:700px) 220px, 120px' }),
        h('span.big.stop-n', { 'aria-hidden': 'true' }, d.day),
        h('span.stop-t', {},
          h('span.big.stop-hi', { lang: 'hi', 'data-hi-only': '' }, d.title_hi),
          h('span.stop-en', {}, h('span.sr-only', {}, `Day ${d.day}. `), d.title_en),
          h('span.stop-meta', {}, pr.state === 'done' ? [svg('check'), 'All heard'] : pr.heard ? `${pr.heard} of ${pr.total} heard` : scenes(d.scenes.length)))));
  };
  const go = (id) => { const t = document.getElementById(`part-${id}`); t.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); t.focus({ preventScroll: true }); };
  main.replaceChildren(
    h('header.top.on-stock', { 'data-bleed': '', class: `top on-stock ${parts[0]?.id}` }, h('h1.big', {}, 'The course'),
      h('nav.switcher', { 'aria-label': 'Parts of the course' }, parts.map((p) => h('button.tab', { type: 'button', onclick: () => go(p.id) }, p.en)))),
    ...parts.map((p) => h('section.part.on-stock', { class: `part on-stock ${p.id}`, 'data-bleed': '', 'aria-labelledby': `part-${p.id}` },
      h(`h2#part-${p.id}.big`, { tabindex: '-1' }, p.en), h('p.part-days', {}, `Days ${p.days[0].day} to ${p.days.at(-1).day}`),
      h('ol.stops.route', {}, p.days.map(stop)))),
    searchForm('course-q', 'Need a phrase right now?'));
}

export function renderPassport(main, course) {
  setTitle('Passport');
  const done = course.days.filter((d) => dayProgress(d).state === 'done').length;
  const heard = Object.values(progress).filter((p) => p.heard).length;
  const date = (d) => { const x = stampDate(d); return x ? `Heard on ${new Date(`${x}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Heard'; };
  main.replaceChildren(h('header.top.on-stock', { 'data-bleed': '' }, h('h1.big', {}, 'Passport'),
    h('p.lede', {}, `${done} of ${course.days.length} places stamped, ${heard} scenes heard. A place is stamped when you have heard all of its scenes.`)),
  h('ol.places', {}, course.days.map((d) => {
    const pr = dayProgress(d);
    return h('li.place', { 'data-state': pr.state, class: `place ${partOf(d.day).id}` }, h('a.place-link', { href: `#/day/${d.id}` }, photo(d.id, { sizes: '(min-width:700px) 240px, 45vw' }),
      h('span.place-t', {}, h('b', {}, `Day ${d.day}. ${d.title_en}`), h('span', {}, pr.state === 'done' ? [svg('check'), date(d)] : pr.heard ? `${pr.heard} of ${pr.total} heard` : 'Not visited yet'))));
  })));
}
