// Dialogue markup (plan 5 and 10): the cast strip, a line row with its speaker row, and glossary links inside the Hindi.
// Pure DOM builders: the scene controller (scene.js) owns state, audio and modes and passes everything in.
import { h, markEl } from './util.js';
import { svg } from './icons.js';

/** Cast strip: mark, name and the "<voice>, AI voice" label per role, the learner first. Returns the list and its rows. */
export function castStrip(roles, { learner, colors, marks, name, voice }) {
  const items = {};
  const el = h('ul.cast', { 'aria-label': 'Who speaks in this scene' }, roles.map((r) => {
    const li = h('li.who', { class: r === learner ? 'who you' : 'who', style: { '--c': colors[r] } },
      markEl(marks[r], r === learner), h('span.nm', {}, name(r)), h('span.vn', {}, voice(r)));
    items[r] = li;
    return li;
  }));
  return { el, items };
}

/**
 * One dialogue line as a ruled row: speaker row (mark, name, Hindi role, the woman's-form tag; play-line and report),
 * then Hindi (hanging from its rekha), Roman and English.
 * x: { i, t (lineText), you, role (lesson role), color, mark, name, roman (the rekha sits on the Roman line),
 *      words (Hindi text -> nodes with glossary links), onReplay, onReport, extra (nodes after the English) }
 */
export function lineRow(x) {
  const { i, t } = x;
  const li = h('li.ln', { style: { '--c': x.color }, 'data-you': String(x.you), 'data-i': String(i), 'data-hidden': 'false' },
    h('div.spk', {},
      h('div.who-l', {}, markEl(x.mark, x.you), h('span.nm', {}, h('b', {}, x.name), h('span.dot', { 'aria-hidden': 'true' }, ' · '),
        h('span.role', { lang: 'hi', 'data-hi-only': '' }, x.role.hi), t.fem ? h('span.fem', {}, 'woman\'s form') : null)),
      h('div.tools', {},
        h('button.icon-btn', { type: 'button', 'aria-label': `Play line ${i + 1}`, onclick: x.onReplay }, svg('play')),
        h('button.icon-btn.flag', { type: 'button', 'aria-label': `Report a problem with line ${i + 1}`, onclick: x.onReport }, svg('flag')))),
    h('div.txt', {},
      h('p.t-hi', { lang: 'hi', 'data-hi-only': '' }, h('span.rekha', { 'aria-hidden': 'true' }), x.words(t.hi.replace(/(\d)।/g, '$1 ।'))),
      h('p.t-ro', { 'data-ro-only': '' }, t.roman),
      h('p.t-en', {}, t.en),
      x.extra));
  if (x.roman) li.querySelector('.t-ro').prepend(h('span.rekha', { 'aria-hidden': 'true' }));
  return li;
}

/**
 * kind 'first' hides all three texts (listen first); 'turn' hides Hindi and Roman but keeps the English cue.
 * Hidden text is out of the accessibility tree and inert, so its glossary words cannot be focused or clicked either.
 */
export function setHidden(el, hidden, kind = 'first') {
  el.dataset.hidden = hidden ? kind : 'false';
  for (const t of el.querySelectorAll('.t-hi, .t-ro, .t-en')) {
    const off = hidden && !(kind === 'turn' && t.matches('.t-en'));
    t.inert = off;
    if (off) t.setAttribute('aria-hidden', 'true'); else t.removeAttribute('aria-hidden');
  }
}

/** Hindi text with glossary words as buttons. vocab is sorted longest first; a match must not sit inside a longer word. */
export function linkWords(text, vocab, onWord) {
  const out = [];
  let rest = text;
  const isLetter = (ch) => !!ch && /[ऀ-ॣ०-ॿ]/.test(ch);
  while (rest) {
    let best = null;
    for (const w of vocab) {
      let from = 0, at;
      while ((at = rest.indexOf(w.hi, from)) >= 0) {
        if (!isLetter(rest[at - 1]) && !isLetter(rest[at + w.hi.length])) break;
        from = at + 1;
      }
      if (at >= 0 && (!best || at < best.at)) best = { at, w };
    }
    if (!best) { out.push(rest); break; }
    if (best.at) out.push(rest.slice(0, best.at));
    const w = best.w;
    out.push(h('button.w', { type: 'button', lang: 'hi', 'aria-label': `${w.hi}: ${w.en}`, onclick: () => onWord(w) }, w.hi));
    rest = rest.slice(best.at + w.hi.length);
  }
  return out;
}
