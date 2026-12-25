// Words: one player for every glossary word, and the popover with meaning, Roman, audio and "still learning / I know it".
import { setWord, words } from './state.js';
import { toast } from './util.js';

let current = null;
let audio;

/** Hear one word. 'bch:solo' lets a conversation that is playing pause first, so two voices never overlap. */
export function playWord(src) {
  document.dispatchEvent(new Event('bch:solo'));
  audio ||= new Audio();
  audio.src = 'media/' + src;
  audio.play().catch((e) => { if (e.name !== 'AbortError') toast('Couldn\'t play this word. Check your connection.'); });
}
export function stopWord() { audio?.pause(); }

export function openGloss(w) {
  const dlg = document.getElementById('gloss');
  current = w;
  dlg.querySelector('#gloss-word').textContent = w.hi;
  dlg.querySelector('#gloss-roman').textContent = w.roman;
  dlg.querySelector('#gloss-en').textContent = w.en;
  dlg.querySelector('#gloss-play').hidden = !w.audio;
  paint(dlg);
  if (!dlg.open) dlg.showModal();
}

function paint(dlg) {
  for (const b of dlg.querySelectorAll('[data-know]')) b.setAttribute('aria-pressed', String(words[current.hi] === b.dataset.know));
}

export function initGloss() {
  const dlg = document.getElementById('gloss');
  dlg.querySelector('#gloss-play').addEventListener('click', () => { if (current?.audio) playWord(current.audio); });
  for (const b of dlg.querySelectorAll('[data-know]')) {
    b.addEventListener('click', () => {
      setWord(current.hi, b.dataset.know);
      paint(dlg);
      for (const chip of document.querySelectorAll('.chip')) {
        if (chip.textContent.startsWith(current.hi)) chip.dataset.know = words[current.hi] || '';
      }
    });
  }
  // light dismiss where closedby isn't supported
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    for (const d of document.querySelectorAll('dialog[closedby="any"]')) {
      d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    }
  }
}
