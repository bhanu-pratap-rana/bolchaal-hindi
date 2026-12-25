// Course page (home) and the small shared states: breadcrumb, loading, not found, load failed.
import { loadLesson } from './data.js';
import { dayProgress, lastPlace, onSettings, progress, setSetting, settings } from './state.js';
import { aiVoice, castColor, castMark, h, markEl, setTitle, speakerName, store, toast } from './util.js';
import { svg } from './icons.js';
import { currentRoute, onLeave, setLanding } from './route.js';

/** The existing preview sentence (top banner and, on home, under the Start button) */
export const previewNotice = () => [h('b', {}, 'Preview. '), 'Lessons drafted with AI help, still being checked by a Hindi teacher. Voices are AI-generated.'];
export const scenes = (n) => `${n} ${n === 1 ? 'scene' : 'scenes'}`;

/**
 * Where "Continue" goes: the last scene if it has not been heard to the end, else the next unheard scene of that day,
 * else the first unheard scene of the next unfinished day. Falls back to the last scene when the course is complete.
 */
export function resumeTarget(course, last) {
  const { days } = course;
  const at = days.findIndex((d) => d.id === last?.day);
  const unheard = (s) => !progress[s.id]?.heard;
  if (at >= 0) {
    const day = days[at];
    const i = day.scenes.findIndex((s) => s.id === last.scene);
    const scene = [...day.scenes.slice(Math.max(0, i)), ...day.scenes].find(unheard);
    if (scene) return { day, scene };
  }
  const day = [...days.slice(at + 1), ...days].find((d) => d.scenes.some(unheard)) || days[Math.max(0, at)];
  return { day, scene: day.scenes.find(unheard) || day.scenes.find((s) => s.id === last?.scene) || day.scenes[0] };
}

export function renderHome(main, course, { group = null } = {}) {
  document.title = 'Bolchaal Hindi: spoken Hindi for travellers';
  if (!course.days.length) {
    main.replaceChildren(h('div.state', {}, h('h1', {}, 'No lessons are published yet'),
      h('p', {}, 'The lessons are still being reviewed by students and a Hindi teacher. Please check back soon.')));
    return;
  }
  const { day: next, scene: nextScene } = resumeTarget(course, lastPlace());
  const totalScenes = course.days.reduce((n, d) => n + d.scenes.length, 0);
  const heard = Object.values(progress).filter((p) => p.heard).length;
  const daysDone = course.days.filter((d) => dayProgress(d).state === 'done').length;
  // First-visit state comes from localStorage synchronously, so the layout is known before anything else loads (plan 4.2)
  const firstVisit = !heard && !store.get('setupDone', false);
  const hero = firstVisit && course.hero ? heroLine(course.hero) : null;
  const choice = (name, value, label) => h('button', { type: 'button', 'aria-pressed': String(settings[name] === value),
    onclick: (e) => { setSetting(name, value); for (const b of e.currentTarget.parentElement.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } }, label);
  const start = firstVisit ? h('section.start.first', { 'aria-labelledby': 'start-title' },
    h('h2#start-title.sr-only', {}, 'Before you start'),
    h('div.choose-row', {},
      h('p.q#learn-as', {}, 'I am learning as'),
      h('div.seg.choose', { role: 'group', 'aria-labelledby': 'learn-as', 'aria-describedby': 'learn-why' }, choice('variant', 'm', 'A man'), choice('variant', 'f', 'A woman')),
      h('p.hint#learn-why', {}, 'Hindi verbs change with the speaker, so your lines change too.')),
    h('a.btn.primary.big.go', { href: `#/scene/${course.days[0].scenes[0].id}`, onclick: () => {
      store.set('setupDone', true);
      store.set('previewSeen', true); // the full sentence is right under this button; the scene does not repeat it
      setLanding('play');
    } }, svg('play', true), 'Start day 1'))
    : h('section.start.back', { 'aria-labelledby': 'start-title' },
      h('h2#start-title', {}, heard ? 'Pick up where you left off' : `Start with day ${next.day}`),
      h('p.resume-day', {}, `Day ${next.day}: ${next.title_en}`),
      h('p.resume-scene', {}, h('span.t-hi', { lang: 'hi', 'data-hi-only': '' }, nextScene.title_hi), h('span.t-en', {}, nextScene.title_en)),
      h('a.btn.primary.big.go', { href: `#/scene/${nextScene.id}` }, svg('play', true), heard ? 'Continue' : 'Start listening'),
      h('p.hint', {}, `${daysDone} of ${course.days.length} days complete, ${heard} of ${totalScenes} scenes heard.`));
  const notes = h('div.after', {},
    h('p.lede', {}, 'Twenty days of everyday situations in India, from the airport to a festival at a friend\'s home. Listen to each conversation, follow it line by line, then practise your side.'),
    course.preview ? h('p.preview-note', {}, previewNotice()) : null);
  const search = h('form.find', { role: 'search', onsubmit: (e) => { e.preventDefault(); const q = e.target.q.value.trim(); location.hash = q ? `#/words?q=${encodeURIComponent(q)}` : '#/words'; } },
    h('label', { for: 'home-q' }, 'Need a phrase right now?'),
    h('div.find-row', {}, h('input#home-q', { name: 'q', type: 'search', placeholder: 'Try: how much, restroom, ticket', autocomplete: 'off' }),
      h('button.btn', { type: 'submit' }, 'Find')));
  const days = h('section.course', { 'aria-labelledby': 'days-title' }, h('h2#days-title', {}, `The ${course.days.length} days of the course`));

  // 1280 and up: every day at once, in three ruled columns read downwards. Below: ranges of five that open one at a time. Same rows in both.
  const wide = matchMedia('(min-width: 1280px)');
  const paintRoute = (open = null) => {
    days.querySelector('.route')?.remove();
    days.append(courseRoute(course, next, wide.matches, open));
  };
  const onWide = () => paintRoute();
  paintRoute(group);
  wide.addEventListener('change', onWide);
  onLeave(() => wide.removeEventListener('change', onWide));

  main.replaceChildren(h('div.home', { 'data-first': String(firstVisit) },
    h('div.intro', {},
      h('h1#home-title', {}, h('span.hi-ui', { lang: 'hi' }, 'बोलचाल की हिंदी'), h('span.headline', {}, 'Hindi for the conversations you will actually have'))),
    hero, start, notes,
    h('div.side', {}, search, h('section.how', { 'aria-labelledby': 'how-title' },
      h('h2#how-title', {}, 'How each scene works'),
      h('ol', {},
        h('li', {}, 'Listen: hear the conversation with each line lit as it is spoken.'),
        h('li', {}, 'Speak: the player stops before your lines so you can say them, and record yourself if you like.'),
        h('li', {}, 'Check: a few quick listening questions.')))),
    days));
  if (hero) prefetchStart(course.hero);
}

function courseRoute(course, next, flat, open) {
  const stop = (d) => {
    const pr = dayProgress(d);
    return h('li.stop', { 'data-state': pr.state },
      h('a.stop-link', { href: `#/day/${d.id}` },
        h('span.stop-n', { 'aria-hidden': 'true' }, pr.state === 'done' ? svg('check') : d.day),
        h('span.stop-t', {},
          h('span.stop-hi', { lang: 'hi', 'data-hi-only': '' }, d.title_hi),
          h('span.stop-en', {}, h('span.sr-only', {}, `Day ${d.day}. `), d.title_en)),
        h('span.stop-meta', {}, pr.heard ? `${pr.heard} of ${pr.total} heard` : scenes(d.scenes.length))));
  };
  if (flat) return h('div.route.flat', {}, h('ol.stops', { style: { '--rows': Math.ceil(course.days.length / 3) } }, course.days.map(stop)));
  const GROUP = 5;
  const groups = [];
  for (let i = 0; i < course.days.length; i += GROUP) groups.push(course.days.slice(i, i + GROUP));
  return h('div.route', {}, groups.map((g, k) => {
    const first = g[0], last = g.at(-1);
    const heardIn = g.reduce((n, d) => n + dayProgress(d).heard, 0), totalIn = g.reduce((n, d) => n + d.scenes.length, 0);
    return h('details.grp', { name: 'route-group', open: open == null ? g.includes(next) : k === open },
      h('summary', {}, h('span.grp-t', {},
        h('span.grp-name', {}, first === last ? `Day ${first.day}` : `Days ${first.day}\u2013${last.day}`),
        heardIn ? h('span.grp-meta', {}, `${heardIn} of ${totalIn} heard`) : null,
        h('span.grp-what', {}, first === last ? first.title_en : `${first.title_en} … ${last.title_en}`))),
      h('ol.stops', {}, g.map(stop)));
  }));
}

/**
 * Concept A (plan 4.2): the first line of Day 1 Scene 1, as the scene will show it, and playable here: the rekha fills with
 * the voice. Text comes from course.json (built from the lesson). The slot's height is reserved in CSS, so a late font
 * cannot push the Start button. The audio engine is imported only when the learner reaches for the button. Never autoplays.
 */
function heroLine(x) {
  const slot = h('figure.hero', { style: { '--c': castColor(x.cast) }, 'data-playing': 'false' });
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let engine = null, player = null;
  const warm = () => prepare().catch(() => {}); // a failure is reported when the button is pressed
  const btn = h('button.round.hero-play', { type: 'button', 'aria-label': 'Play this line', onpointerenter: warm, onfocus: warm, onclick: () => toggle() }, svg('play', true));
  const prepare = () => (engine ||= Promise.all([import('./player.js'), loadLesson(x.day)]).catch((e) => { engine = null; throw e; }));
  const fail = () => toast('Couldn\'t play this line. Check your connection.');
  const drop = () => { player?.destroy(); player = null; paintState(); };
  function paintState() {
    const on = !!player?.playing;
    slot.dataset.playing = String(on);
    btn.setAttribute('aria-label', on ? 'Pause' : 'Play this line');
    btn.replaceChildren(svg(on ? 'pause' : 'play', true));
  }
  async function toggle() {
    if (player) {
      if (player.playing) player.pause(); else if (player.stopAt != null) player.play(); else player.playLine(0);
      return;
    }
    const v = settings.variant, route = currentRoute();
    let mod, lesson;
    try { [mod, lesson] = await prepare(); } catch { fail(); return; }
    if (player || route !== currentRoute() || v !== settings.variant) return;
    const p = player = new mod.ScenePlayer();
    const rekha = slot.querySelector('.rekha');
    p.addEventListener('state', paintState);
    p.addEventListener('progress', ({ detail }) => { if (still.matches || detail.i > 0) return; rekha.style.setProperty('--p', detail.p.toFixed(3)); });
    p.addEventListener('stopped', () => rekha.style.removeProperty('--p'));
    p.addEventListener('blocked', () => toast('Tap play to start the audio'));
    p.addEventListener('error', () => { fail(); drop(); });
    p.setRate(settings.speed);
    p.load('media/' + x.audio[v], lesson.scenes[0].variants[v].cues);
    p.playLine(0);
  }
  const paint = () => {
    const v = settings.variant;
    const fem = v === 'f' && !!x.f;
    slot.replaceChildren(
      h('span.rekha', { 'aria-hidden': 'true' }),
      h('div.spk', {},
        markEl(castMark(x.cast), x.learner),
        h('span.nm', {}, speakerName({ en: x.role_en, learner: x.learner })),
        fem ? h('span.fem', {}, 'woman\'s form') : null,
        h('span.vn', {}, aiVoice(x.voice[v])),
        btn),
      h('p.t-hi', { lang: 'hi', 'data-hi-only': '' }, fem ? x.f.hi : x.hi),
      h('p.t-ro', { 'data-ro-only': '' }, fem ? x.f.roman : x.roman),
      h('p.t-en', {}, x.en));
  };
  paint();
  const off = onSettings((k) => { if (k === 'variant') { drop(); paint(); prefetchStart(x); } });
  onLeave(() => { off(); drop(); });
  return slot;
}

const prefetched = new Set();
/** Idle prefetch for the Start tap: day 1's lesson JSON and the chosen variant's first scene audio. Skipped under Save-Data. */
function prefetchStart(x) {
  if (navigator.connection?.saveData) return;
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
  idle(() => {
    if (navigator.connection?.saveData) return;
    loadLesson(x.day).catch(() => {});
    const src = x.audio[settings.variant] || x.audio.m;
    if (!src || prefetched.has(src)) return;
    prefetched.add(src);
    fetch('media/' + src).then((r) => (r.ok ? r.blob() : Promise.reject())).catch(() => prefetched.delete(src));
  }, { timeout: 2000 });
}

/** crumbs([label, href], [label]): always starts at the course; the last one is the page itself */
export function crumbs(...steps) {
  return h('nav.crumbs', { 'aria-label': 'Breadcrumb' }, h('a', { href: '#/' }, 'Course'),
    steps.map(([label, href]) => [h('span', { 'aria-hidden': 'true' }, '/'), href ? h('a', { href }, label) : h('span', {}, label)]));
}

/** Ways out of a dead end: the scene the learner was in, and the course */
function wayBack() {
  const last = lastPlace();
  return [last?.scene ? h('a.btn', { href: `#/scene/${last.scene}` }, 'Go to your last scene') : null, h('a.btn', { href: '#/' }, 'Go to the course')];
}
export function loading() { return h('div.state', { 'aria-busy': 'true' }, h('p', {}, 'Loading…')); }
export function notFound(main) {
  setTitle('Page not found');
  main.replaceChildren(crumbs(['Page not found']), h('div.state', {}, h('h1', {}, 'This page doesn\'t exist'),
    h('p', {}, 'The link may be old or mistyped. Pick a day from the course instead.'),
    h('div.day-actions', {}, wayBack())));
}
export function loadFailed(main, retry, what = 'The lesson') {
  setTitle(`${what} didn't load`);
  main.replaceChildren(crumbs([`${what} didn't load`]), h('div.state', { role: 'alert' }, h('h1', {}, `${what} didn't load`),
    h('p', {}, navigator.onLine ? 'Something went wrong fetching it. Try again.' : 'You\'re offline and this day isn\'t saved on this device.'),
    h('div.day-actions', {}, h('button.btn.primary', { type: 'button', onclick: retry }, 'Try again'), wayBack())));
}

/** Voice names and licences, from course.json (Settings and About) */
export const voiceItems = (course) => Object.values(course.voices).filter((v, i, a) => a.findIndex((x) => x.label === v.label) === i)
  .map((v) => h('li', {}, `${v.label} (${v.gender === 'm' ? 'male' : 'female'} voice): ${v.licence}${v.commercial ? '' : '. Not licensed for commercial use: demo only.'}`));
