// Word cards: hear a word, think of its meaning, turn the card, and say whether you knew it. A word you did not know comes back.
import { h, announce } from '../js/util.js';
import { playWord } from '../js/gloss.js';
import { setWord, settings, words as known } from '../js/state.js';
import { icon } from './icon.js';

/** The words still to learn, in the order of the lesson; all of them once every word is known */
export function deckOf(vocab, done) {
  const open = vocab.filter((w) => done[w.hi] !== 'known');
  return open.length ? open : [...vocab];
}

/** changed(): a word was marked. next: { label, go } for the button at the end, or null */
export function wordCards(vocab, { changed, next }) {
  const box = h('section.cards', { 'aria-label': 'Word cards' });
  let queue = deckOf(vocab, known), total = queue.length;
  const mark = (w, ok) => { if ((known[w.hi] === 'known') !== ok) setWord(w.hi, 'known'); changed(); }; // setWord switches the mark on and off
  const word = (w) => [settings.script === 'roman' ? null : h('b', { lang: 'hi' }, w.hi), settings.script === 'hindi' ? null : h('span', { lang: 'hi-Latn' }, w.roman)];

  const finish = () => {
    const n = vocab.filter((w) => known[w.hi] === 'known').length;
    const again = h('button.btn', { type: 'button', onclick: () => { queue = deckOf(vocab, {}); total = queue.length; show(true); } }, 'Go through them again');
    box.replaceChildren(h('div.card', {}, h('div.empty', {}, h('span.tick', {}, icon('check')), h('h2', { tabindex: '-1' }, `${n} of ${vocab.length} words known`), h('p', {}, 'Every card of this day is done.'),
      h('div.actions', {}, next ? h('button.btn.main', { type: 'button', onclick: next.go }, next.label) : null, again))));
    box.querySelector('h2').focus({ preventScroll: true });
  };

  const show = (focus) => {
    const w = queue[0];
    if (!w) { finish(); return; }
    const hear = h('button.round.warm-ear', { type: 'button', 'aria-label': 'Hear the word', disabled: !w.audio, onclick: () => playWord(w.audio) }, icon('ear'));
    const face = h('p.card-word', { tabindex: '-1' }, word(w)), mean = h('p.card-mean', { hidden: true }, w.en), foot = h('div.card-foot');
    const card = h('div.card', {}, h('p.lead', {}, 'What does it mean?', h('span', {}, `${total - queue.length + 1} of ${total}`)), hear, face, mean, foot);
    const answer = (ok) => { mark(w, ok); queue.shift(); if (!ok) { queue.push(w); } announce(ok ? 'Known' : 'It will come back'); show(true); };
    const turn = h('button.btn.main', { type: 'button', onclick: () => {
      card.dataset.turned = 'true'; mean.hidden = false; card.querySelector('.lead').firstChild.textContent = 'Did you know it?';
      const yes = h('button.btn.main', { type: 'button', onclick: () => answer(true) }, icon('check'), 'I knew it');
      foot.replaceChildren(h('button.btn', { type: 'button', onclick: () => answer(false) }, 'Not yet'), yes);
      announce(w.en); playWord(w.audio); yes.focus({ preventScroll: true });
    } }, 'Turn the card');
    foot.append(turn);
    box.replaceChildren(h('div.bar', { 'aria-hidden': 'true' }, h('i', { style: { width: `${((total - queue.length) / total) * 100}%` } })), card);
    if (focus) { playWord(w.audio); face.focus({ preventScroll: true }); }
  };
  show(false);
  return box;
}
