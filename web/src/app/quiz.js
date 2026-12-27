// Check: five listening questions, one on the screen at a time (js/check.js makes them from the scene's own lines).
import { h, announce } from '../js/util.js';
import { buildQuestions } from '../js/check.js';
import { settings } from '../js/state.js';
import { icon } from './icon.js';

const TITLE = { meaning: 'What does it mean?', gap: 'Which word is missing?', spot: 'Which word did you hear?', build: 'Put the words in order' };
const same = (a, b) => a.map((w) => w.hi).join(' ') === b.map((w) => w.hi).join(' ');
const word = (w) => (settings.script === 'roman' ? [h('b', {}, w.roman)] : settings.script === 'hindi' ? [h('b', { lang: 'hi' }, w.hi)] : [h('b', { lang: 'hi' }, w.hi), h('small', {}, w.roman)]);

let attempt = 0;
export function quiz({ lesson, scene, v, host, play, onDone }) {
  const qs = buildQuestions(lesson, scene, v, attempt++);
  let at = 0, right = 0;
  const ask = () => {
    const q = qs[at];
    if (!q) { onDone(right, qs.length); return; }
    const head = h('h2', { tabindex: '-1' }, TITLE[q.kind]), body = h('div.options', { 'data-kind': q.kind }), foot = h('div.foot.verdict');
    const answer = (ok, text) => {
      if (ok) right++;
      foot.dataset.ok = String(ok);
      const go = h('button.btn.main', { type: 'button', onclick: () => { at++; ask(); } }, at + 1 < qs.length ? 'Next question' : 'See result');
      foot.replaceChildren(h('p', {}, h('b', {}, ok ? 'Correct' : 'Not quite'), ok ? null : h('span', {}, text)), go);
      announce(ok ? 'Correct' : `Not quite. ${text}`); go.focus({ preventScroll: true });
    };
    if (q.kind === 'build') {
      const picked = [], line = h('div.build', { 'aria-label': 'Your sentence', role: 'group' }), bank = h('div.bank', { role: 'group', 'aria-label': 'Words' });
      let over = false;
      const draw = () => {
        line.replaceChildren(...picked.map((k) => h('button.tile', { type: 'button', onclick: () => { if (!over) { picked.splice(picked.indexOf(k), 1); draw(); } } }, word(q.tiles[k]))));
        bank.replaceChildren(...q.tiles.map((w, k) => h('button.tile', { type: 'button', disabled: picked.includes(k), onclick: () => { if (!over) { picked.push(k); draw(); } } }, word(w))));
        foot.replaceChildren(h('button.btn.main', { type: 'button', disabled: picked.length < q.words.length, onclick: () => {
          over = true;
          const ok = same(picked.map((k) => q.tiles[k]), q.words);
          line.dataset.ok = String(ok); answer(ok, q.words.map((w) => (settings.script === 'hindi' ? w.hi : w.roman)).join(' '));
        } }, 'Check'));
      };
      draw(); body.append(line, bank);
    } else {
      if (q.kind === 'gap') body.append(h('p.gap', {}, settings.script === 'roman' ? null : h('span', { lang: 'hi' }, q.masked.replace('\u0000', '_____')), settings.script === 'hindi' ? null : h('small', {}, q.maskedRoman)));
      const value = (o) => (typeof o === 'string' ? o : o.hi);
      const btns = q.options.map((o) => h('button.option', { type: 'button', onclick: () => {
        const ok = value(o) === q.answer;
        q.options.forEach((x, k) => { btns[k].disabled = true; if (value(x) === q.answer) btns[k].dataset.ok = 'true'; else if (x === o) btns[k].dataset.ok = 'false'; });
        const a = q.options.find((x) => value(x) === q.answer);
        answer(ok, typeof a === 'string' ? a : a.roman);
      } }, typeof o === 'string' ? o : word(o)));
      body.append(...btns);
    }
    host.replaceChildren(h('div.bar', { 'aria-hidden': 'true' }, h('i', { style: { width: `${((at + 1) / qs.length) * 100}%` } })),
      h('div.words.ask', {}, h('p.lead', {}, 'Question', h('span', {}, `${at + 1} of ${qs.length}`)), head,
        h('button.btn.hear', { type: 'button', onclick: () => play(q.line) }, icon('ear'), 'Hear the line'), body), foot);
    head.focus({ preventScroll: true });
    if (at || navigator.userActivation?.hasBeenActive) play(q.line);
  };
  ask();
}
