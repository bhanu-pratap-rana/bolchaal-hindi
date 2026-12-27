// One small question on the first page: hear a line you will say in today's lesson and tap what it means.
import { h, announce, seeded, shuffle } from '../js/util.js';
import { lineText } from '../js/data.js';
import { ScenePlayer } from '../js/player.js';
import { settings } from '../js/state.js';
import { onLeave } from '../js/route.js';
import { icon } from './icon.js';

const LONG = 48;
/** Lines for the question: the learner's own short lines, those of this lesson first, each with a different English meaning */
export function warmupLines(lesson, sceneId, v) {
  const me = Object.keys(lesson.roles).find((r) => lesson.roles[r].learner), seen = new Set();
  const all = lesson.scenes.flatMap((s) => s.lines.map((l, i) => ({ scene: s, i, me: l.role === me, ...lineText(l, v) })));
  return all.filter((x) => x.me && x.hi.length <= LONG && x.hi.length >= 10 && !seen.has(x.en) && seen.add(x.en))
    .sort((a, b) => (b.scene.id === sceneId) - (a.scene.id === sceneId));
}

/** shown: a sentence already on the page; its line comes last */
export function warmup(lesson, sceneId, shown = '') {
  const all = warmupLines(lesson, sceneId, settings.variant), said = (x) => !!shown && x.hi.includes(shown), lines = [...all.filter((x) => !said(x)), ...all.filter(said)];
  if (lines.length < 3) return null;
  const box = h('section.warm', { 'aria-labelledby': 'warm' }), player = new ScenePlayer();
  player.setRate(settings.speed); onLeave(() => player.destroy());
  let at = 0;
  const ask = (focus) => {
    const x = lines[at % lines.length], snd = x.scene.variants[settings.variant] || x.scene.variants.m, rnd = seeded(`${x.scene.id}:${x.i}`);
    const wrong = shuffle(lines.filter((l) => l !== x), rnd).slice(0, 2), options = shuffle([x, ...wrong], rnd);
    player.pause(); player.load(`media/${snd.audio}`, snd.cues, { at: snd.cues[x.i][0] });
    const foot = h('div.warm-foot', {}, h('p.sub', {}, 'Hear it, then tap the meaning.')), hear = h('button.round.warm-ear', { type: 'button', 'aria-label': 'Hear the line', onclick: () => player.playLine(x.i) }, icon('ear'));
    const btns = options.map((o) => h('button.option', { type: 'button', onclick: () => {
      const ok = o === x;
      options.forEach((y, k) => { btns[k].disabled = true; if (y === x) btns[k].dataset.ok = 'true'; else if (y === o) btns[k].dataset.ok = 'false'; });
      const go = h('button.small', { type: 'button', onclick: () => { at++; ask(true); } }, 'Another one', icon('next'));
      foot.replaceChildren(h('p', { 'data-ok': String(ok) }, ok ? 'Correct' : 'Not quite, the right one is marked'), go);
      announce(ok ? 'Correct' : `Not quite. It means: ${x.en}`); player.playLine(x.i); go.focus({ preventScroll: true });
    } }, o.en));
    box.replaceChildren(h('h2#warm', { tabindex: '-1' }, 'What does this mean?'),
      h('div.warm-line', {}, hear, h('p', {}, settings.script === 'roman' ? null : h('b', { lang: 'hi' }, x.hi), settings.script === 'hindi' ? null : h('span', { lang: 'hi-Latn' }, x.roman))),
      h('div.options', {}, btns), foot);
    if (focus) box.querySelector('h2').focus({ preventScroll: true });
  };
  ask();
  return box;
}
