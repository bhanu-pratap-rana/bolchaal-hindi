// Sheets: every panel that comes up over a page (settings, a word, the list of lines, a report) is a native <dialog>,
// so Escape, focus and the backdrop work by themselves. On phones it can also be pulled down by its head to close it;
// the close button is always there. Also dresses the dialogs that are written in index.html.
import { h } from './util.js';
import { svg } from './icons.js';
import { follow, project, reduced, spring, tracker } from './physics.js';

/** Gestures and light dismiss for a <dialog class="sheet"> with a .sheet-head. Safe to call twice. */
export function dressSheet(dlg) {
  if (dlg.dataset.dressed) return dlg;
  dlg.dataset.dressed = '1';
  if (!('closedBy' in HTMLDialogElement.prototype)) dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  const y = spring(0, (v) => { dlg.style.transform = v ? `translate3d(0,${v.toFixed(1)}px,0)` : ''; }, { eps: 0.3 });
  dlg.addEventListener('close', () => y.set(0));
  const head = dlg.querySelector('.sheet-head');
  if (!head) return dlg;
  let y0 = 0, tr, on = false;
  follow(head, (e) => {
    if (e.target.closest('button, a, input') || !matchMedia('(max-width: 699px)').matches) return false;
    y0 = e.clientY - y.stop(); tr = tracker(); on = false;
  }, (e) => {
    const d = e.clientY - y0;
    if (!on) { if (Math.abs(d) < 6) return; on = true; try { head.setPointerCapture(e.pointerId); } catch { /* gone */ } }
    y.set(d < 0 ? d * 0.15 : d); tr.add(d, e.timeStamp);
  }, (e) => {
    if (!on) return;
    const v = e.type === 'pointerup' ? tr.get(e.timeStamp) : 0, H = dlg.offsetHeight;
    if (y.value + project(v, 0.995) > H * 0.4) { if (reduced()) dlg.close(); else y.to(H + 40, { z: 1, r: 0.28, v, onRest: () => dlg.close() }); } else y.to(0, { z: 0.85, r: 0.35, v });
  });
  return dlg;
}

/**
 * openSheet({ title, body, id, cls, onClose, keep }) → dialog, open and in the document.
 *   title: text or nodes for the heading; body: nodes. cls 'side' makes it a drawer on the right from 900 px.
 *   It is removed when it closes, unless keep is true (then call .showModal() again yourself). Focus returns to the opener.
 */
export function openSheet({ title, body, id = 'sheet', cls = '', onClose, keep = false }) {
  document.getElementById(id)?.remove();
  const dlg = h('dialog.sheet', { id, class: `sheet ${cls}`.trim(), 'aria-labelledby': `${id}-title`, closedby: 'any' },
    h('div.sheet-head', {}, h(`h2#${id}-title`, {}, title), h('button.tool', { type: 'button', 'aria-label': 'Close', onclick: () => dlg.close() }, svg('cross'))),
    h('div.sheet-body', {}, body));
  dlg.addEventListener('close', () => { onClose?.(); if (!keep) dlg.remove(); });
  document.body.append(dlg);
  dressSheet(dlg);
  dlg.showModal();
  return dlg;
}
