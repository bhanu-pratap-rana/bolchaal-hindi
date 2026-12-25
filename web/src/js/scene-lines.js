// Pieces of a scene that only draw: the two speaker tabs over the sheets, a row in the list of lines, and which words of a
// line are in the glossary. The scene controller (scene.js) owns state, audio and modes and passes everything in.
import { h, markEl } from './util.js';

/**
 * Speaker tabs: everybody else on the left, the learner always on the right, in the colour of their sheets.
 * Each says its name and "<voice>, AI voice". data-on marks whose sheet is on top, data-speaking who is heard now.
 */
export function castStrip(roles, { learner, colors, marks, name, voice }) {
  const items = {};
  const el = h('ul.cast', { 'aria-label': 'Who speaks in this scene' }, [...roles].sort((a, b) => (a === learner) - (b === learner)).map((r) => {
    const li = h('li.who', { class: r === learner ? 'you on-stock' : 'on-page', 'data-on': 'false', 'data-speaking': 'false', style: { '--c': colors[r] } },
      markEl(marks[r], r === learner), h('span.id', {}, h('span.nm', {}, name(r)), h('span.vn', {}, voice(r))));
    items[r] = li;
    return li;
  }));
  return { el, items };
}

/**
 * One line in the list: who, Hindi, Roman, English. The whole row is one button: play from here.
 * x: { i, t (lineText), you, color, mark, name, onPlay, extra (review tools) }
 */
export function lineRow({ i, t, you, color, mark, name, onPlay, extra }) {
  return h('li.ln', { class: you ? 'you' : '', style: { '--c': color }, 'data-you': String(you), 'data-i': String(i), 'data-active': 'false', 'data-hidden': 'false' },
    h('div.who-l', {}, markEl(mark, you), h('b', {}, name), t.fem ? h('span.fem', {}, 'woman\'s form') : null),
    h('p.t-hi', { lang: 'hi', 'data-hi-only': '' }, t.hi),
    h('p.t-ro', { 'data-ro-only': '' }, t.roman),
    h('p.t-en', {}, t.en),
    h('button.play-from', { type: 'button', 'aria-label': `Play from line ${i + 1}`, onclick: onPlay }),
    extra);
}

/** Shrink a hanging phrase until nothing spills out of the box it stands in */
export function fitInto(box, line) {
  for (let k = 0; k < 5; k++) {
    const over = box.scrollHeight - box.clientHeight;
    if (over <= 1) return;
    line.o.maxH = Math.max(34, line.p.offsetHeight - over); line.fit();
  }
}

/**
 * kind 'first' hides all three texts (listen first); 'turn' hides Hindi and Roman but keeps the English cue.
 * Hidden text is out of the accessibility tree too.
 */
export function setHidden(el, hidden, kind = 'first') {
  el.dataset.hidden = hidden ? kind : 'false';
  for (const t of el.querySelectorAll('.t-hi, .t-ro, .t-en')) {
    if (hidden && !(kind === 'turn' && t.matches('.t-en'))) t.setAttribute('aria-hidden', 'true'); else t.removeAttribute('aria-hidden');
  }
}

export const bare = (w) => w.replace(/[।॥,?!.:;"'“”‘’()]/g, '');
/** For every space-separated word of a Hindi line, the glossary entry it belongs to, or null. Longest entry first. */
export function glossary(hi, vocab) {
  const words = hi.trim().split(/\s+/).map(bare), out = words.map(() => null);
  for (const w of vocab) {
    const want = w.hi.trim().split(/\s+/).map(bare);
    for (let i = 0; i + want.length <= words.length; i++) {
      if (want.every((x, k) => x === words[i + k] && !out[i + k])) want.forEach((_, k) => { out[i + k] = w; });
    }
  }
  return out;
}
