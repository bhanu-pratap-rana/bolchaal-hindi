// Words: every word of the course, by day. Progress: stamps, and the settings that change the lessons.
import { h, announce } from '../js/util.js';
import { loadLesson } from '../js/data.js';
import { playWord, stopWord } from '../js/gloss.js';
import { dayProgress, progress, setSetting, setWord, settings, words as known } from '../js/state.js';
import { onLeave } from '../js/route.js';
import { goOn } from './learn.js';
import { icon } from './icon.js';
import { wordCards } from './cards.js';

export async function words({ course }) {
  let day = goOn(course).day.id, view = 'cards';
  const body = h('div'), count = h('p.sub');
  const pick = h('select', { 'aria-label': 'Day', onchange: () => { day = pick.value; draw(); } }, course.days.map((d) => h('option', { value: d.id, selected: d.id === day }, `Day ${d.day}. ${d.title_en}`)));
  const draw = async () => {
    const my = day, L = await loadLesson(day);
    if (my !== day) return;
    const tally = () => { count.textContent = `${L.vocab.filter((w) => known[w.hi] === 'known').length} of ${L.vocab.length} words known`; };
    const k = course.days.findIndex((d) => d.id === my), after = course.days[k + 1];
    if (view === 'cards') body.replaceChildren(wordCards(L.vocab, { changed: tally, next: after ? { label: `Words of day ${after.day}`, go: async () => { day = pick.value = after.id; await draw(); body.querySelector('.card-word')?.focus({ preventScroll: true }); } } : null }));
    else body.replaceChildren(h('ul.word-list', {}, L.vocab.map((w) => {
      const b = h('button.know', { type: 'button', 'aria-pressed': String(known[w.hi] === 'known'), 'aria-label': `I know ${w.roman}`, onclick: () => { setWord(w.hi, 'known'); b.setAttribute('aria-pressed', String(known[w.hi] === 'known')); tally(); } }, icon('check'));
      return h('li', {}, h('button.word', { type: 'button', disabled: !w.audio, onclick: () => playWord(w.audio) }, icon('ear'), h('span', {}, h('b', { lang: 'hi' }, w.hi), h('small', {}, w.roman)), h('span.mean', {}, w.en)), b);
    })));
    tally();
  };
  const how = h('div.seg', { role: 'radiogroup', 'aria-label': 'Show words as' }, [['cards', 'Cards'], ['list', 'List']].map(([value, label]) => h('label', {}, h('input', { type: 'radio', name: 'word-view', checked: value === view, onchange: () => { view = value; stopWord(); draw(); announce(label); } }), h('span', {}, label))));
  onLeave(stopWord);
  await draw();
  return { title: 'Words', el: h('div.page.words-page', {}, h('h1', { tabindex: '-1' }, 'Words'), count, h('div.words-top', {}, pick, how), body) };
}

const choice = (name, key, options) => h('fieldset', {}, h('legend', {}, name), h('div.seg', {}, options.map(([value, label]) => h('label', {}, h('input', { type: 'radio', name: key, checked: settings[key] === value, onchange: () => { setSetting(key, value); announce(`${name}: ${label}`); } }), h('span', {}, label)))));

export function progressPage({ course }) {
  const all = course.days.flatMap((d) => d.scenes), n = (f) => all.filter((s) => progress[s.id] && f(progress[s.id])).length;
  return { title: 'Progress', el: h('div.page.progress', {}, h('h1', { tabindex: '-1' }, 'Progress'),
    h('ul.sums', {}, [['Watched', n((p) => p.heard)], ['Spoken', n((p) => p.spoke)], ['Checked', n((p) => p.best != null)]].map(([name, x]) => h('li', {}, h('span', {}, name), h('div.bar', { 'aria-hidden': 'true' }, h('i', { style: { width: `${(x / all.length) * 100}%` } })), h('b', {}, `${x} of ${all.length}`)))),
    h('h2', {}, 'Your stamps'), h('ol.stamps', {}, course.days.map((d) => { const p = dayProgress(d); return h('li', {}, h('a', { href: `#/day/${d.id}`, 'data-state': p.state, 'aria-label': `Day ${d.day}, ${d.title_en}, ${p.state === 'done' ? 'done' : `${p.heard} of ${p.total} watched`}` }, p.state === 'done' ? icon('check') : d.day)); })),
    h('h2', {}, 'Settings'), h('div.settings', {}, choice('I am learning as', 'variant', [['m', 'A man'], ['f', 'A woman']]), choice('Show Hindi as', 'script', [['both', 'Hindi and Roman'], ['roman', 'Roman only'], ['hindi', 'Hindi only']]),
      choice('English', 'english', [[true, 'Shown'], [false, 'Hidden']]), choice('Pictures and video', 'hidePictures', [[false, 'Shown'], [true, 'Hidden']])),
    h('a.btn.about-link', { href: '#/about' }, 'About the course and the team')) };
}
