// The first visit of day 1 opens at the immigration desk: the officer asks for your passport, and you hand it over.
// Throw it, drag it, or press the button beside it. You answer, the officer asks the next question, and the conversation
// goes on in the scene itself. Everything said here is read from the lesson (course.open names the scene).
import { lineText, loadLesson } from './data.js';
import { settings } from './state.js';
import { aiVoice, announce, h, setTitle, speakerName, store } from './util.js';
import { currentRoute, onLeave, setLanding } from './route.js';
import { buzz, clamp, drag, spring } from './physics.js';
import { photo } from './photo.js';
import { deck } from './touch.js';
import { talker } from './cards.js';
import { leaveDesk, passportBook } from './scene-hand.js';
import { voice } from './voice.js';
import { loadFailed, loading, notFound, previewNotice } from './views.js';

export async function renderStart(main, course) {
  const open = course.open;
  if (!open) return notFound(main);
  const my = currentRoute();
  main.replaceChildren(loading());
  let lesson;
  try { lesson = await loadLesson(open.day); } catch { if (my === currentRoute()) loadFailed(main, () => renderStart(main, course)); return; }
  if (my !== currentRoute()) return;
  setTitle('At the immigration desk');
  const scene = lesson.scenes.find((s) => s.id === open.scene), v = settings.variant, big = innerWidth >= 900;
  // the first three lines as talking lines: asked, answered, asked again
  const lines = scene.lines.slice(0, 3).map((ln, i) => {
    const t = lineText(ln, v), role = lesson.roles[ln.role], x = scene.variants[v];
    return { ...t, role, voice: { [v]: course.voices[role.voice[v]]?.label }, audio: { [v]: x.audio }, cue: { [v]: x.cues[i] }, words: ln.words };
  });
  const officer = speakerName(lines[0].role).toLowerCase();
  const says = [], talks = [];
  const pages = lines.map((x) => {
    const say = h('div.say'), keys = h('div.line-keys');
    says.push([say, keys]);
    return h('article.desk-page.print', { class: x.role.learner ? 'on-stock' : 'on-page', 'data-sheet': '', 'data-nodrag': '' },
      h('p.who', {}, h('b.nm', {}, speakerName(x.role)), h('span.ai', {}, aiVoice(x.voice[v]))), say, keys);
  });
  const pile = h('div.pile', {}, pages);
  const pass = passportBook();
  const ask = h('p#desk-ask', {}, `The ${officer} wants your passport. Throw it over the desk.`);
  const give = h('button.btn.hot.large', { type: 'button', onclick: () => hand(0, -900) }, 'Hand it over');
  const cue = h('div.desk-cue', {}, ask, h('div.acts', {}, give));
  const act = h('div.desk-act', {}, cue, pass);
  const root = h('section.desk.on-ink', { class: 'move', 'data-bleed': 'photo', 'aria-labelledby': 'desk-title' },
    photo(open.photo, { eager: true, sizes: '(min-width:900px) 50vw, 100vw', cls: 'shade vt' }),
    h('header', {}, h('h1#desk-title', {}, scene.title_en), h('a.go', { href: `#/scene/${course.days.find((d) => d.id === open.day).scenes[0].id}` }, 'Skip this')),
    pile, act, course.preview ? h('p.preview-note', {}, previewNotice()) : null);
  main.replaceChildren(root);

  let gone = false, given = false, told = 0; // told: lines heard to the end; the scene goes on after them
  const dk = deck(pile, pages, { peek: 12 });
  says.forEach(([say, keys], i) => { const t = talker(say, lines[i], { max: big ? 104 : 76, rows: big ? 2 : 3, maxH: innerHeight * (innerHeight < 700 ? 0.17 : 0.2) }); keys.append(...t.keys); talks.push(t); });
  const speak = (i, then) => {
    let over = false;
    const end = () => { if (!over) { over = true; told = Math.max(told, i + 1); if (!gone) then?.(); } };
    // the browser only lets a page speak after a tap; opened from its address, the desk waits for the play key
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    voice.play(clip(i), { line: talks[i].line, key: talks[i].keys[0], onEnd: end });
  };
  const clip = (i) => ({ src: lines[i].audio[v], cues: [lines[i].cue[v]], i: 0, hi: lines[i].hi, words: Array.isArray(lines[i].words) ? lines[i].words : lines[i].words?.[v] });

  // ---------- the passport: paper weight, leans into the pull, gets smaller as it crosses the desk ----------
  let vx = 0, lastX = 0, lastT = 0, tilt = 0, held = false, nudge = 0;
  const at = { x: 0, y: 0 };
  const draw = () => {
    const up = clamp(-at.y / Math.max(240, root.clientHeight * 0.45), 0, 1.1);
    pass.style.transform = `translate3d(${at.x.toFixed(1)}px,${(at.y - nudge * 16).toFixed(1)}px,0) rotate(${(8 - nudge * 3 + tilt - up * 16).toFixed(2)}deg) scale(${(1 + (held ? 0.04 : 0) - up * 0.46).toFixed(3)})`;
  };
  const lean = spring(0, (x) => { tilt = x; draw(); }, { z: 0.6, r: 0.3, eps: 0.02 });
  const rest = spring(0, (x) => { nudge = x; draw(); }, { eps: 0.001 });
  /** Where it comes to lie: on the photo, on the officer's side of the desk */
  const there = () => {
    const a = root.querySelector('.ph').getBoundingClientRect(), b = act.getBoundingClientRect(), w = pass.offsetWidth, H = pass.offsetHeight;
    return { x: a.left + a.width * (big ? 0.62 : 0.72) - (b.left + pass.offsetLeft) - w / 2, y: a.top + a.height * (big ? 0.6 : 0.5) - (b.top + pass.offsetTop) - H / 2 };
  };
  const hold = drag(pass, { axis: 'xy', decel: 0.9965, spring: { z: 0.78, r: 0.46 },
    render: (x, y, on) => {
      const now = performance.now();
      if (now - lastT > 6) { vx = (x - lastX) / (now - lastT) * 1000; lastX = x; lastT = now; }
      if (on !== held) { held = on; pass.classList.toggle('held', on); if (on) buzz(8); }
      at.x = x; at.y = y;
      if (on) lean.to(clamp(vx * 0.012, -14, 14), { z: 0.7, r: 0.25 });
      draw();
    },
    snap: (p, w) => (given || p.y < -root.clientHeight * 0.2 || w.y < -700 ? there() : { x: 0, y: 0 }),
    onEnd: (to) => { held = false; pass.classList.remove('held'); lean.to(0, { z: 0.4, r: 0.4 }); if (to.y < -40) accept(); } });
  function hand(x, y) { if (given) return; hold.to(there(), { x, y }, { z: 0.82, r: 0.55 }); accept(); }
  pass.addEventListener('click', () => hand(0, -900));

  function accept() {
    if (given) return;
    given = true;
    store.set('handed', true); // the scene does not ask for it again
    setTimeout(() => buzz(16), 380);
    act.classList.add('given');
    const go = h('a.btn.hot.large', { href: `#/scene/${open.scene}`, onclick: () => { setLanding('play'); leaveDesk(open.scene, Math.max(1, told)); } }, 'Go on with the conversation');
    const focus = document.activeElement === give;
    ask.textContent = `The ${officer} has your passport.`;
    announce(`You handed over your passport. The ${officer} has another question.`);
    give.replaceWith(go);
    if (focus) go.focus();
    dk.go(1);
    speak(1, () => setTimeout(() => { if (gone) return; dk.go(2); setTimeout(() => !gone && speak(2, () => { ask.textContent = `The ${officer} is waiting for your answer.`; }), 380); }, 260));
  }

  draw();
  setTimeout(() => { if (!gone && !given) { talks[0].line.strum(1.2); speak(0, () => { if (!given) rest.to(1, { z: 0.45, r: 0.5 }); }); } }, 420);
  onLeave(() => { gone = true; voice.stop(); hold.destroy(); lean.stop(); rest.stop(); dk.destroy(); talks.forEach((t) => t.line.destroy()); });
}
