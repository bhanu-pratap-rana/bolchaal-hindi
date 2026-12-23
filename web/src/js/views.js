// Course map (home), day page and the Words page.
import { lineText, loadLesson } from './data.js';
import { dayProgress, lastPlace, onSettings, progress, setSetting, setWord, settings, words } from './state.js';
import { aiVoice, announce, castColor, castMark, h, markEl, speakerName, store, toast } from './util.js';
import { offlineSupported, removeDay, saveDay, savedDays } from './offline.js';
import { exportCSV, reviewCounts, reviewOn } from './review.js';
import { currentRoute, setLanding } from './route.js';

/** Hindi text node that respects the script setting: Roman-only shows the Roman instead */
export function bi(hi, roman, cls = '') {
  return [
    h(`span${cls ? '.' + cls : ''}`, { lang: 'hi', 'data-hi-only': '' }, hi),
    roman ? h(`span${cls ? '.' + cls : ''}.ro`, { 'data-ro-only': '', 'data-hi-hidden': '' }, roman) : null,
  ];
}

/** The existing preview sentence (top banner and, on home, under the Start button) */
export const previewNotice = () => [h('b', {}, 'Preview. '), 'Lessons drafted with AI help, still being checked by a Hindi teacher. Voices are AI-generated.'];

let offHero = () => {};
export function renderHome(main, course) {
  offHero();
  if (!course.days.length) {
    main.replaceChildren(h('div.state', {}, h('h1', {}, 'No lessons are published yet'),
      h('p', {}, 'The lessons are still being reviewed by students and a Hindi teacher. Please check back soon.')));
    return;
  }
  const last = lastPlace();
  const lastDay = last && course.days.find((d) => d.id === last.day);
  const next = lastDay || course.days.find((d) => dayProgress(d).state !== 'done') || course.days[0];
  const totalScenes = course.days.reduce((n, d) => n + d.scenes.length, 0);
  const heard = Object.values(progress).filter((p) => p.heard).length;

  // The route: one vertical rekha, day rows hanging from it, days gathered in ranges of five (details[name]: one open at a time).
  // The group holding the day to continue is open. Group labels are ranges ("Days 1-5"), not new copy about content.
  const stopRow = (d) => {
    const pr = dayProgress(d);
    return h('li.stop', { 'data-state': pr.state },
      h('span.stop-dot', { 'aria-hidden': 'true' }, pr.state === 'done' ? '✓' : ''),
      h('a.stop-link', { href: `#/day/${d.id}` },
        h('div.stop-hi', { lang: 'hi', 'data-hi-only': '' }, d.title_hi),
        h('div.stop-en', {}, `Day ${d.day}. ${d.title_en}`),
        h('div.stop-meta', {}, `${d.scenes.length} ${d.scenes.length === 1 ? 'scene' : 'scenes'}, about ${Math.max(1, Math.round(d.minutes))} min of listening`,
          pr.heard ? `. ${pr.heard} of ${pr.total} heard` : ''),
        pr.heard ? h('span.meter', { style: { '--v': `${(pr.heard / pr.total) * 100}%` } }, h('i')) : null));
  };
  const GROUP = 5;
  const groups = [];
  for (let i = 0; i < course.days.length; i += GROUP) groups.push(course.days.slice(i, i + GROUP));
  const route = h('div.route', { role: 'group', 'aria-label': `The ${course.days.length} days of the course` }, groups.map((g) => {
    const first = g[0].day, lastN = g[g.length - 1].day;
    const heardIn = g.reduce((n, d) => n + dayProgress(d).heard, 0), totalIn = g.reduce((n, d) => n + dayProgress(d).total, 0);
    const label = g.length === 1 ? `Day ${first}` : `Days ${first}\u2013${lastN}`;
    return h('details.grp', { name: 'route-group', open: g.includes(next) },
      h('summary', {}, h('span.grp-dot', { 'aria-hidden': 'true' }), h('span.grp-name', {}, label),
        heardIn ? h('span.grp-meta', {}, `${heardIn} of ${totalIn} heard`) : null),
      h('ol.stops', {}, g.map(stopRow)));
  }));

  const daysDone = course.days.filter((d) => dayProgress(d).state === 'done').length;
  // First-visit state comes from localStorage synchronously, so the layout is known before anything else loads (plan 4.2)
  const firstVisit = !heard && !store.get('setupDone', false);
  const hero = firstVisit && course.hero ? heroLine(course.hero) : null;
  const choice = (name, value, label) => h('button', { type: 'button', 'aria-pressed': String(settings[name] === value),
    onclick: (e) => { setSetting(name, value); for (const b of e.currentTarget.parentElement.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } }, label);
  const lastScene = last?.scene && lastDay?.scenes.find((s) => s.id === last.scene);
  const start = firstVisit ? h('section.start.first', { 'aria-labelledby': 'start-title' },
    h('h2#start-title.sr-only', {}, 'Before you start'),
    h('div.choose-row', {},
      h('p.q#learn-as', {}, 'I am learning as'),
      h('div.seg.choose', { role: 'group', 'aria-labelledby': 'learn-as' }, choice('variant', 'm', 'A man'), choice('variant', 'f', 'A woman'))),
    h('a.btn.primary.big.go', { href: `#/scene/${course.days[0].scenes[0].id}`, onclick: () => {
      store.set('setupDone', true);
      store.set('previewSeen', true); // the full sentence is right under this button; the scene does not repeat it
      setLanding('play');
    } },
      playIcon(), 'Start day 1'))
    : h('section.start.back', { 'aria-labelledby': 'start-title' },
      h('h2#start-title', {}, heard ? 'Pick up where you left off' : `Start with day ${next.day}`),
      h('p.resume-day', {}, `Day ${next.day}: ${next.title_en}`),
      lastScene ? h('p.resume-scene', {}, h('span.t-hi', { lang: 'hi', 'data-hi-only': '' }, lastScene.title_hi), h('span.t-en', {}, lastScene.title_en)) : null,
      h('a.btn.primary.big.go', { href: last?.scene ? `#/scene/${last.scene}` : `#/day/${next.id}` }, playIcon(), heard ? 'Continue' : 'Start listening'),
      h('p.hint', {}, `${daysDone} of ${course.days.length} days complete, ${heard} of ${totalScenes} scenes heard.`));
  // Directly under the Start button, wording unchanged: the preview sentence, the gender hint and the intro (plan 4.2)
  const notes = h('div.after', {},
    course.preview ? h('p.preview-note', {}, previewNotice()) : null,
    firstVisit ? h('p.hint', {}, 'Hindi verbs change with the speaker, so your lines change too. ', 'You can change these any time in Settings.') : null,
    h('p.lede', {}, 'Twenty days of everyday situations in India, from the airport to a festival at a friend\'s home. Listen to each conversation, follow it line by line, then practise your side.'));
  const search = h('form.find', { role: 'search', onsubmit: (e) => { e.preventDefault(); const q = e.target.q.value.trim(); location.hash = q ? `#/words?q=${encodeURIComponent(q)}` : '#/words'; } },
    h('label', { for: 'home-q' }, 'Need a phrase right now?'),
    h('div.find-row', {}, h('input#home-q', { name: 'q', type: 'search', placeholder: 'Try: how much, toilet, ticket', autocomplete: 'off' }),
      h('button.btn', { type: 'submit' }, 'Find')));

  main.replaceChildren(h('div.home', { 'data-first': String(firstVisit) },
    h('div.intro', {},
      h('h1#home-title', {}, h('span.hi-ui', { lang: 'hi' }, 'बोलचाल की हिंदी'), h('span.headline', {}, 'Hindi for the conversations you will actually have'))),
    hero, start, notes,
    h('aside.side', { 'aria-label': 'How it works' },
      h('section.panel', {},
        h('h2', {}, 'How each scene works'),
        h('ol.how', {},
          h('li', {}, 'Listen: hear the conversation with each line lit as it is spoken.'),
          h('li', {}, 'Speak: the player stops before your lines so you can say them, and record yourself if you like.'),
          h('li', {}, 'Check: a few quick listening questions.'))),
      h('section.panel', {},
        h('h2', {}, 'Every voice is AI-generated'),
        h('p', {}, 'Each role has its own synthetic voice, so you can tell speakers apart. They are not recordings of people.'))),
    h('section.course', { 'aria-label': 'Course days' }, search, route)));
  if (hero) prefetchStart(course.hero);
}

/**
 * Concept A (plan 4.2): the first line of Day 1 Scene 1, as the scene will show it: rekha, speaker row with mark, name
 * and the "<voice>, AI voice" label, then Hindi, Roman and English. Text comes from course.json (built from the lesson).
 * The slot's height is reserved in CSS, so a late font cannot push the Start button. Follows the learner choice live.
 */
function heroLine(x) {
  const slot = h('figure.hero', { style: { '--c': castColor(x.cast) } });
  const paint = () => {
    const v = settings.variant;
    const fem = v === 'f' && !!x.f;
    slot.replaceChildren(
      h('span.rekha', { 'aria-hidden': 'true' }),
      h('div.spk', {},
        markEl(castMark(x.cast), x.learner),
        h('span.nm', {}, speakerName({ en: x.role_en, learner: x.learner })),
        fem ? h('span.fem', {}, 'woman\'s form') : null,
        h('span.vn', {}, aiVoice(x.voice[v]))),
      h('p.t-hi', { lang: 'hi', 'data-hi-only': '' }, fem ? x.f.hi : x.hi),
      h('p.t-ro', { 'data-ro-only': '' }, fem ? x.f.roman : x.roman),
      h('p.t-en', {}, x.en));
  };
  paint();
  const off = onSettings((k) => {
    if (!slot.isConnected) { off(); return; }
    if (k === 'variant') { paint(); prefetchStart(x); }
  });
  offHero = off;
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

export async function renderDay(main, course, dayId) {
  const day = course.days.find((d) => d.id === dayId);
  if (!day) return notFound(main);
  const my = currentRoute();
  main.replaceChildren(loading());
  let lesson;
  try { lesson = await loadLesson(dayId); } catch { if (my === currentRoute()) loadFailed(main, () => renderDay(main, course, dayId)); return; }
  if (my !== currentRoute()) return;
  const pr = dayProgress(day);
  const review = reviewOn();
  const packs = savedDays();
  const pack = packs[dayId];
  const stale = pack && pack.version !== course.version;
  const saveBtn = offlineSupported ? h('button.btn', { type: 'button', 'aria-describedby': 'save-hint' }, stale ? 'Update offline copy' : pack ? 'Remove offline copy' : 'Save for offline') : null;
  const saveHint = h('span.hint#save-hint', {}, stale ? 'The lessons have changed since you saved this day.' : pack ? 'Saved on this device.' : '');
  saveBtn?.addEventListener('click', async () => {
    saveBtn.disabled = true;
    try {
      if (savedDays()[dayId] && savedDays()[dayId].version === course.version) {
        await removeDay(dayId);
        saveBtn.textContent = 'Save for offline'; saveHint.textContent = ''; toast('Offline copy removed');
      } else {
        await saveDay(lesson, course.version, (f) => { saveHint.textContent = `Saving… ${Math.round(f * 100)}%`; });
        saveBtn.textContent = 'Remove offline copy'; saveHint.textContent = 'Saved on this device.';
        toast(`Day ${day.day} saved for offline`); announce(`Day ${day.day} saved for offline use`);
      }
    } catch { saveHint.textContent = 'Couldn\'t save. Check your connection and try again.'; }
    saveBtn.disabled = false;
  });

  const known = (lesson.vocab || []).filter((w) => words[w.hi] === 'known').length;
  main.replaceChildren(
    h('nav.crumbs', { 'aria-label': 'Breadcrumb' }, h('a', { href: '#/' }, 'Course'), h('span', { 'aria-hidden': 'true' }, '/'), h('span', {}, `Day ${day.day}`)),
    h('div.day', {}, h('header.day-head', {},
      h('p.day-hi', { lang: 'hi', 'data-hi-only': '' }, lesson.title_hi),
      h('h1', {}, `Day ${day.day}. ${lesson.title_en}`),
      pr.state === 'done' ? h('p.day-done', {}, `Day ${day.day} complete: you've heard every scene.`) : null,
      h('div.day-actions', {},
        h('a.btn.primary', { href: `#/scene/${(day.scenes.find((s) => !progress[s.id]?.heard) || day.scenes[0]).id}` }, pr.heard ? 'Next scene' : 'Start day ' + day.day))),
    h('div.day-side', {},
      h('p.hint', {}, `${pr.heard} of ${pr.total} scenes heard. ${known} of ${(lesson.vocab || []).length} words marked as known.`),
      h('span.meter', { 'aria-hidden': 'true', style: { '--v': `${(pr.heard / pr.total) * 100}%` } }, h('i')),
      h('div.day-actions', {},
        h('a.btn', { href: `#/words/${dayId}` }, 'Words for this day'),
        saveBtn, saveHint),
      review ? reviewPanel(lesson) : null),
    h('div.day-scenes', {}, h('h2.section-title', {}, 'Scenes'),
    h('ol.scene-list', {}, lesson.scenes.map((s, i) => h('li', {},
      h('a.scene-card', { href: `#/scene/${s.id}`, 'data-done': String(!!progress[s.id]?.heard) },
        h('span.scene-n', { 'aria-hidden': 'true' }, progress[s.id]?.heard ? '✓' : i + 1),
        h('span.t-hi', { lang: 'hi', 'data-hi-only': '' }, s.title_hi),
        h('span.t-en', {}, s.title_en),
        h('span.t-meta', {}, `${s.lines.length} lines${progress[s.id]?.best != null ? `, best check ${progress[s.id].best} of ${progress[s.id].total}` : ''}`))))))),
  );
}

function reviewPanel(lesson) {
  const c = reviewCounts(lesson);
  const status = h('p', {}, `Reviewed in this browser: ${c.ok} OK, ${c.fix} to fix, of ${c.total} line versions (each line is checked for a man and a woman learner).`);
  return h('section.panel', { 'aria-label': 'Reviewer tools' },
    h('h2', {}, 'Reviewer tools'), status,
    h('button.btn', { type: 'button', onclick: () => { const n = exportCSV(lesson); toast(`Exported ${n} rows`); } }, 'Export review CSV'));
}

export async function renderWords(main, course, dayId) {
  const days = dayId ? course.days.filter((d) => d.id === dayId) : course.days;
  const my = currentRoute();
  main.replaceChildren(loading());
  let lessons;
  try { lessons = await Promise.all(days.map((d) => loadLesson(d.id))); } catch { if (my === currentRoute()) loadFailed(main, () => renderWords(main, course, dayId)); return; }
  if (my !== currentRoute()) return;
  let filter = 'all';
  let query = new URLSearchParams(location.hash.split('?')[1] || '').get('q') || '';
  const norm = (x) => (x || '').toLowerCase().normalize('NFC');
  const list = h('ul.word-list');
  const phrases = h('ul.phrase-list');
  const phraseHead = h('h2.section-title', {}, 'Phrases from the conversations');
  const wordHead = h('h2.section-title', {}, 'Words');
  const count = h('p.hint', { role: 'status' });
  const allLines = lessons.flatMap((L) => L.scenes.flatMap((sc) => sc.lines.map((ln, i) => ({ L, sc, ln, i }))));
  const paint = () => {
    const q = norm(query.trim());
    const items = lessons.flatMap((L) => (L.vocab || []).map((w) => ({ ...w, day: L.day })))
      .filter((w) => filter === 'all' || (filter === 'known' ? words[w.hi] === 'known' : words[w.hi] !== 'known'))
      .filter((w) => !q || [w.hi, w.roman, w.en].some((x) => norm(x).includes(q)));
    const hits = q ? allLines.filter(({ ln }) => [ln.hi, ln.roman, ln.en, ln.f?.hi, ln.f?.roman].some((x) => norm(x).includes(q))).slice(0, 30) : [];
    count.textContent = q ? `${hits.length >= 30 ? '30+' : hits.length} phrases and ${items.length} words match “${query.trim()}”` : `${items.length} words`;
    phraseHead.hidden = phrases.hidden = !q;
    phrases.replaceChildren(...hits.map(({ L, sc, ln, i }) => {
      const t = lineText(ln, settings.variant);
      return h('li', {}, h('a.phrase', { href: `#/scene/${sc.id}?line=${i}` },
        h('span.ph-hi', { lang: 'hi', 'data-hi-only': '' }, t.hi),
        h('span.ph-ro', { 'data-ro-only': '' }, t.roman),
        h('span.ph-en', {}, t.en),
        h('span.ph-where', {}, `Day ${L.day}: ${sc.title_en}, line ${i + 1}`)));
    }));
    if (q && !hits.length && !items.length) phrases.replaceChildren(h('li.hint', {}, 'Nothing matches. Try a shorter word, in English or Roman letters.'));
    phraseHead.hidden = phrases.hidden = !q;
    wordHead.hidden = list.hidden = !items.length;
    list.replaceChildren(...items.map((w) => {
      const known = words[w.hi] === 'known';
      return h('li.word', { 'data-know': words[w.hi] || '' },
        w.audio ? h('button.icon-btn', { type: 'button', 'aria-label': `Hear ${w.roman}`, onclick: () => playWord(w.audio) }, speakerIcon()) : h('span'),
        h('div', {},
          h('div.wh', { lang: 'hi', 'data-hi-only': '' }, w.hi),
          h('div.wr', { 'data-ro-only': '' }, w.roman),
          h('div.we', {}, w.en)),
        h('button.know-btn', { type: 'button', 'aria-pressed': String(known), 'aria-label': `${w.roman}: I know it`,
          onclick: (e) => { setWord(w.hi, 'known'); paint(); document.querySelector(`[aria-label="${CSS.escape(`${w.roman}: I know it`)}"]`)?.focus(); } },
        known ? 'Known ✓' : 'I know it'));
    }));
  };
  const search = h('input', { type: 'search', value: query, placeholder: 'Search in English, Roman or Hindi', 'aria-label': 'Search words and phrases',
    oninput: (e) => { query = e.target.value; paint(); } });
  const sel = h('select', { 'aria-label': 'Show', onchange: (e) => { filter = e.target.value; paint(); } },
    h('option', { value: 'all' }, 'All words'), h('option', { value: 'learning' }, 'Still learning'), h('option', { value: 'known' }, 'Known'));
  const daySel = h('select', { 'aria-label': 'Day', onchange: (e) => { location.hash = e.target.value ? `#/words/${e.target.value}` : '#/words'; } },
    h('option', { value: '' }, 'Every day'), course.days.map((d) => h('option', { value: d.id, selected: d.id === dayId }, `Day ${d.day}: ${d.title_en}`)));
  main.replaceChildren(
    h('nav.crumbs', { 'aria-label': 'Breadcrumb' }, h('a', { href: '#/' }, 'Course'), h('span', { 'aria-hidden': 'true' }, '/'), h('span', {}, 'Words and phrases')),
    h('header.day-head', {}, h('h1', {}, dayId ? `Words for day ${days[0].day}` : 'Words and phrases'),
      h('p.hint', {}, 'Search every conversation and the course glossary. Words have an AI-generated voice; mark the ones you know.')),
    h('div.words-tools', {}, search, daySel, sel), count, phraseHead, phrases, wordHead, list);
  paint();
  if (query) search.focus();
}

let wordAudio;
export function playWord(src) {
  wordAudio ||= new Audio();
  wordAudio.src = 'media/' + src;
  wordAudio.play().catch(() => toast('Couldn\'t play this word. Check your connection.'));
}
function playIcon() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'glyph');
  s.innerHTML = '<path d="M8 5v14l11-7z"/>';
  return s;
}
export function speakerIcon() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<path d="M4 10v4h4l5 4V6L8 10H4z"/><path d="M16 9a4 4 0 0 1 0 6"/>';
  return s;
}

export function loading() { return h('div.state', { 'aria-busy': 'true' }, h('p', {}, 'Loading…')); }
export function notFound(main) {
  main.replaceChildren(h('div.state', {}, h('h1', {}, 'This page doesn\'t exist'), h('a.btn', { href: '#/' }, 'Go to the course')));
}
export function loadFailed(main, retry) {
  main.replaceChildren(h('div.state', { role: 'alert' }, h('h1', {}, 'The lesson didn\'t load'),
    h('p', {}, navigator.onLine ? 'Something went wrong fetching it. Try again.' : 'You\'re offline and this day isn\'t saved on this device.'),
    h('button.btn.primary', { type: 'button', onclick: retry }, 'Try again')));
}
export { settings };
