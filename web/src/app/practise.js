// Practise: five of the learner's own lines from conversations already watched. Say it first, then hear it.
import { h, announce, seeded, shuffle } from '../js/util.js';
import { lineText, loadLesson } from '../js/data.js';
import { ScenePlayer } from '../js/player.js';
import { Recorder, micErrorMessage, recordSupported } from '../js/record.js';
import { progress, settings } from '../js/state.js';
import { onLeave } from '../js/route.js';
import { icon } from './icon.js';
import { goOn } from './learn.js';

/** n of the learner's lines from watched conversations, from as many different ones as there are */
export function pickLines(done, lessons, n = 5, seed = Date.now()) {
  const pool = lessons.flatMap((L) => { const me = Object.keys(L.roles).find((r) => L.roles[r].learner); return L.scenes.filter((s) => done[s.id]?.heard).map((s) => s.lines.map((l, i) => ({ lesson: L, scene: s, line: i, me: l.role === me })).filter((x) => x.me)); });
  const rnd = seeded(seed), rows = shuffle(pool.map((r) => shuffle(r, rnd)), rnd), out = [];
  for (let k = 0; out.length < n && rows.some((r) => r[k]); k++) for (const r of rows) if (r[k] && out.length < n) out.push(r[k]);
  return out;
}

export async function practise({ course }) {
  const heard = course.days.filter((d) => d.scenes.some((s) => progress[s.id]?.heard)), first = !heard.length;
  // nothing watched yet: lines of the day to begin with, shown at once, to hear and repeat
  const days = first ? [goOn(course).day] : heard, done = first ? Object.fromEntries(days[0].scenes.map((s) => [s.id, { heard: true }])) : progress;
  const page = h('div.page.practise', {}, h('h1', { tabindex: '-1' }, 'Practise'));
  const lessons = await Promise.all(days.map((d) => loadLesson(d.id))), size = (x) => x.scene.lines[x.line].hi.length;
  const lines = first ? pickLines(done, lessons, 99).filter((x) => size(x) > 8).sort((a, b) => size(a) - size(b)).slice(0, 5) : pickLines(done, lessons); // short ones to begin with
  const player = new ScenePlayer(), rec = recordSupported ? new Recorder() : null, box = h('div.drill');
  player.setRate(settings.speed);
  onLeave(() => { player.destroy(); rec?.discard(); });
  let at = 0;
  const show = () => {
    rec?.discard(); player.pause();
    const x = lines[at];
    if (!x) { box.replaceChildren(h('div.empty', {}, h('span.tick', {}, icon('check')), h('h2', { tabindex: '-1' }, `${lines.length} lines practised`), h('p', {}, 'Come back tomorrow for others.'), h('a.btn.main', { href: '#/' }, 'Back to all days'))); box.querySelector('h2').focus(); return; }
    const t = lineText(x.scene.lines[x.line], settings.variant), snd = x.scene.variants[settings.variant] || x.scene.variants.m;
    player.load(`media/${snd.audio}`, snd.cues, { at: snd.cues[x.line][0] });
    const answer = h('div.phrase', { 'data-size': t.hi.length > 62 ? 'm' : 'l', hidden: !first }, settings.script === 'roman' ? null : h('p.hi', { lang: 'hi' }, t.hi), settings.script === 'hindi' ? null : h('p.ro', {}, t.roman));
    const hint = h('p.hint', { role: 'status' }), mine = h('button.btn', { type: 'button', hidden: true, onclick: () => { player.pause(); rec.play(); } }, icon('play'), 'Yours');
    const mic = h('button.big.mic', { type: 'button', 'aria-label': 'Record yourself', onclick: async () => {
      if (!rec) { hint.textContent = 'Say it aloud, then hear the model.'; return; }
      if (rec.active) { rec.stop(); return; }
      player.pause();
      try { await rec.start(); } catch (e) { hint.textContent = micErrorMessage(e); return; }
      mic.dataset.on = 'true'; mic.replaceChildren(icon('stop')); mic.setAttribute('aria-label', 'Stop recording');
      const url = await rec.done;
      mic.dataset.on = 'false'; mic.replaceChildren(icon('mic')); mic.setAttribute('aria-label', 'Record again'); mine.hidden = !url;
    } }, icon('mic'));
    box.replaceChildren(h('div.bar', { 'aria-hidden': 'true' }, h('i', { style: { width: `${((at + 1) / lines.length) * 100}%` } })), h('p.lead', {}, x.scene.title_en, h('span', {}, `${at + 1} of ${lines.length}`)),
      h('h2', { tabindex: '-1' }, t.en), answer, hint, h('div.drill-foot', {}, h('button.btn', { type: 'button', onclick: () => { answer.hidden = false; player.playLine(x.line); } }, icon('ear'), 'Hear it'), mic, mine,
        h('button.btn.main', { type: 'button', onclick: () => { at++; show(); } }, at + 1 < lines.length ? 'Next' : 'Finish')));
    announce(`${first ? 'Hear it and repeat' : 'Say in Hindi'}: ${t.en}`);
  };
  show();
  page.append(h('p.sub', {}, first ? 'Hear a line, then say it yourself.' : 'Say it in Hindi, then hear how it should sound.'), box);
  return { title: 'Practise', el: page };
}
