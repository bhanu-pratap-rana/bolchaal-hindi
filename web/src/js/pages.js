// Day page, Words page and About page. Imported on those routes only, so the course page stays small.
import { lineText, loadLesson } from './data.js';
import { dayProgress, onSettings, picturesHidden, progress, setWord, settings, words } from './state.js';
import { aiVoice, announce, h, markEl, roleColors, roleMarks, setTitle, speakerName, toast } from './util.js';
import { offlineSupported, removeDay, saveDay, savedDays } from './offline.js';
import { exportCSV, reviewCounts, reviewOn } from './review.js';
import { currentRoute, onLeave } from './route.js';
import { playWord } from './gloss.js';
import { svg } from './icons.js';
import { crumbs, loadFailed, loading, notFound, scenes, voiceItems } from './views.js';

// ---------- day ----------
export async function renderDay(main, course, dayId) {
  const day = course.days.find((d) => d.id === dayId);
  if (!day) return notFound(main);
  const my = currentRoute();
  main.replaceChildren(loading());
  let lesson;
  try { lesson = await loadLesson(dayId); } catch { if (my === currentRoute()) loadFailed(main, () => renderDay(main, course, dayId)); return; }
  if (my !== currentRoute()) return;
  setTitle(`Day ${day.day}`);
  const pr = dayProgress(day);
  const done = pr.state === 'done';
  const vocab = lesson.vocab || [];
  const known = vocab.filter((w) => words[w.hi] === 'known').length;
  const nextDay = course.days[course.days.indexOf(day) + 1];
  const sceneHref = (d) => `#/scene/${(d.scenes.find((s) => !progress[s.id]?.heard) || d.scenes[0]).id}`;
  main.replaceChildren(crumbs([`Day ${day.day}`]),
    h('div.day', {},
      h('header.day-head', {},
        h('p.day-hi', { lang: 'hi', 'data-hi-only': '' }, lesson.title_hi),
        h('h1', {}, `Day ${day.day}. ${lesson.title_en}`),
        done ? h('p.day-done', {}, `Day ${day.day} complete: you've heard every scene.`) : null,
        h('div.day-actions', {},
          done && nextDay ? [h('a.btn.primary', { href: sceneHref(nextDay) }, `Start day ${nextDay.day}`), h('a.btn', { href: `#/scene/${day.scenes[0].id}` }, 'Listen again')]
            : h('a.btn.primary', { href: sceneHref(day) }, done ? 'Listen again' : pr.heard ? 'Next scene' : `Start day ${day.day}`)),
        h('p.hint', {}, `${pr.heard} of ${scenes(pr.total)} heard. ${known} of ${vocab.length} words marked as known.`),
        h('span.meter', { 'aria-hidden': 'true', style: { '--v': `${(pr.heard / pr.total) * 100}%` } }, h('i'))),
      lesson.scenes.length === 1 ? onlyScene(course, lesson) : sceneList(lesson),
      h('div.day-side', {}, dayPicture(lesson),
        vocab.length ? h('section', { 'aria-labelledby': 'day-words' },
          h('h2#day-words', {}, 'Words for this day'),
          h('ul.day-words', {}, vocab.slice(0, 8).map((w) => h('li', {}, hearWord(w), h('span.dw', {},
            h('span.wh', { lang: 'hi', 'data-hi-only': '' }, w.hi), ' ', h('span.wr', { 'data-ro-only': '' }, w.roman), h('span.we', {}, w.en))))),
          h('a.more', { href: `#/words/${dayId}` }, `All ${vocab.length} words`)) : null,
        saveControl(course, day, lesson),
        reviewOn() ? reviewPanel(lesson) : null)));
}

function sceneList(lesson) {
  return h('section.day-scenes', { 'aria-labelledby': 'scenes-title' }, h('h2#scenes-title', {}, 'Scenes'),
    h('ol.scene-list', {}, lesson.scenes.map((s, i) => {
      const p = progress[s.id];
      return h('li', {}, h('a.scene-card', { href: `#/scene/${s.id}`, 'data-done': String(!!p?.heard) },
        h('span.scene-n', { 'aria-hidden': 'true' }, p?.heard ? svg('check') : i + 1),
        h('span.t-hi', { lang: 'hi', 'data-hi-only': '' }, s.title_hi),
        h('span.t-en', {}, s.title_en),
        h('span.t-meta', {}, `${s.lines.length} lines${p?.best != null ? `, best check ${p.best} of ${p.total}` : ''}`)));
    })));
}

/** A day with one scene: a list of one says nothing, so show the situation, who speaks and how the conversation opens */
function onlyScene(course, lesson) {
  const s = lesson.scenes[0];
  const colors = roleColors(lesson), marks = roleMarks(lesson), v = settings.variant;
  const who = (r) => [markEl(marks[r], lesson.roles[r].learner), h('span.nm', {}, speakerName(lesson.roles[r]))];
  return h('section.day-scenes.only', { 'aria-label': s.title_en },
    s.situation ? h('p.situation', {}, s.situation) : null,
    h('ul.cast', { 'aria-label': 'Who speaks in this scene' }, [...new Set(s.lines.map((l) => l.role))].map((r) => h('li.who', { style: { '--c': colors[r] } },
      who(r), h('span.vn', {}, aiVoice(course.voices[lesson.roles[r].voice[v]]?.label))))),
    h('ol.opening', {}, s.lines.slice(0, 2).map((ln) => {
      const t = lineText(ln, v);
      return h('li', { style: { '--c': colors[ln.role] } }, h('p.op-who', {}, who(ln.role)),
        h('p.t-hi', { lang: 'hi', 'data-hi-only': '' }, t.hi), h('p.t-ro', { 'data-ro-only': '' }, t.roman), h('p.t-en', {}, t.en));
    })),
    h('a.more', { href: `#/scene/${s.id}` }, `All ${s.lines.length} lines`));
}

/** One decorative picture per day (content/scene-settings.json), beside the scenes from 1280 px; never requested below that */
function dayPicture(lesson) {
  const name = lesson.scenes.find((s) => s.backdrop)?.backdrop;
  if (!name) return null;
  const box = h('div.day-art', { 'aria-hidden': 'true', hidden: true });
  const wide = matchMedia('(min-width: 1280px)');
  let url = null;
  const paint = () => {
    if (url) URL.revokeObjectURL(url);
    url = null;
    box.hidden = !wide.matches || picturesHidden();
    if (box.hidden) { box.replaceChildren(); return; }
    const img = h('img', { src: `art/${name}.svg`, alt: '', 'aria-hidden': 'true', width: '1600', height: '700', loading: 'lazy', decoding: 'async' });
    box.replaceChildren(img);
    // An <img> follows the system colour scheme, not a theme chosen in Settings. When they differ, restyle a copy.
    const { theme } = settings;
    if (theme === 'system' || (theme === 'dark') === matchMedia('(prefers-color-scheme: dark)').matches) return;
    fetch(img.src).then((r) => r.text()).then((text) => {
      if (!img.isConnected) return;
      const own = text.replace(/@media\s*\(prefers-color-scheme:\s*dark\)/g, theme === 'dark' ? '@media all' : '@media not all');
      img.src = url = URL.createObjectURL(new Blob([own], { type: 'image/svg+xml' }));
    }).catch(() => {});
  };
  paint();
  wide.addEventListener('change', paint);
  const off = onSettings((k) => { if (k === 'hidePictures' || k === 'theme') paint(); });
  onLeave(() => { wide.removeEventListener('change', paint); off(); if (url) URL.revokeObjectURL(url); });
  return box;
}

function saveControl(course, day, lesson) {
  if (!offlineSupported) return null;
  const pack = savedDays()[day.id];
  const stale = pack && pack.version !== course.version;
  const hint = h('p.hint#save-hint', { role: 'status' }, stale ? 'The lessons have changed since you saved this day.' : pack ? 'Saved on this device.' : '');
  const btn = h('button.btn', { type: 'button', 'aria-describedby': 'save-hint' }, stale ? 'Update offline copy' : pack ? 'Remove offline copy' : 'Save for offline');
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      if (savedDays()[day.id]?.version === course.version) {
        await removeDay(day.id);
        btn.textContent = 'Save for offline'; hint.textContent = ''; toast('Offline copy removed');
      } else {
        await saveDay(lesson, course.version, (f) => { hint.textContent = `Saving… ${Math.round(f * 100)}%`; });
        btn.textContent = 'Remove offline copy'; hint.textContent = 'Saved on this device.';
        toast(`Day ${day.day} saved for offline`); announce(`Day ${day.day} saved for offline use`);
      }
    } catch { hint.textContent = 'Couldn\'t save. Check your connection and try again.'; }
    btn.disabled = false;
  });
  return h('div.save', {}, btn, hint);
}

function reviewPanel(lesson) {
  const c = reviewCounts(lesson);
  return h('section.panel', { 'aria-label': 'Reviewer tools' },
    h('h2', {}, 'Reviewer tools'),
    h('p', {}, `Reviewed in this browser: ${c.ok} OK, ${c.fix} to fix, of ${c.total} line versions (each line is checked for a man and a woman learner).`),
    h('button.btn', { type: 'button', onclick: () => { const n = exportCSV(lesson); toast(`Exported ${n} rows`); } }, 'Export review CSV'));
}

const hearWord = (w) => (w.audio ? h('button.icon-btn', { type: 'button', 'aria-label': `Hear ${w.roman}`, onclick: () => playWord(w.audio) }, svg('play')) : h('span.icon-gap'));

// ---------- words ----------
const PAGE = 60; // rows drawn at first; a search or a day is usually shorter than this
// Words a traveller types that the course calls something else. Search only; the lesson text is not changed.
const ALIAS = [/\b(toilets?|bathrooms?|washrooms?|loo)\b/g, 'restroom'];
const norm = (x) => (x || '').toLowerCase().normalize('NFC');
/** Roman spellings without the course's long-vowel scheme: kahan finds kahaan, pani finds paanee, dhanyawad finds dhanyavaad */
export const foldRoman = (x) => norm(x).replace(/aa/g, 'a').replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/w/g, 'v').replace(/([a-z])\1/g, '$1');
/** (Hindi and English texts, Roman texts) -> 0 no match, 1 match by folded Roman, 2 literal match */
function matcher(query) {
  const q = norm(query.trim()).replace(...ALIAS);
  const loose = /^[a-z' ]+$/.test(q) ? foldRoman(q) : '';
  return (plain, roman) => ([...plain, ...roman].some((x) => norm(x).includes(q)) ? 2 : loose.length > 2 && roman.some((x) => foldRoman(x).includes(loose)) ? 1 : 0);
}

export async function renderWords(main, course, dayId) {
  const days = dayId ? course.days.filter((d) => d.id === dayId) : course.days;
  if (dayId && !days.length) return notFound(main);
  setTitle('Words');
  const my = currentRoute();
  let filter = 'all', limit = PAGE, loaded = [], missing = 0, waiting = days.length;
  let query = new URLSearchParams(location.hash.split('?')[1] || '').get('q') || '';
  const list = h('ul.word-list');
  const phrases = h('ul.phrase-list');
  const phraseHead = h('h2.section-title', { hidden: true }, 'Phrases from the conversations');
  const wordHead = h('h2.section-title', { hidden: true }, 'Words');
  const count = h('p.hint.count', { role: 'status' }, 'Loading…');
  const gone = h('p.hint', { hidden: true });
  const none = h('div.no-match', { hidden: true });
  const more = h('button.btn.more-btn', { type: 'button', hidden: true, onclick: () => { const at = list.children.length; limit = Infinity; paint(); list.children[at]?.querySelector('button')?.focus(); } });
  const row = (w) => {
    const known = words[w.hi] === 'known';
    return h('li.word', { 'data-know': words[w.hi] || '' }, hearWord(w),
      h('div', {},
        h('div.wh', { lang: 'hi', 'data-hi-only': '' }, w.hi),
        h('div.wr', { 'data-ro-only': '' }, w.roman),
        h('div.we', {}, w.en)),
      h('button.know-btn', { type: 'button', 'aria-pressed': String(known), 'aria-label': `${w.roman}: I know it`, onclick: (e) => {
        const at = [...list.children].indexOf(e.currentTarget.closest('.word'));
        setWord(w.hi, 'known'); paint();
        // the row leaves the list under "Still learning": the row now in its place takes the focus, else the last one, else the filter
        const rows = list.querySelectorAll('.know-btn');
        (rows[Math.min(at, rows.length - 1)] || sel).focus();
      } }, known ? [svg('check'), 'Known'] : 'I know it'));
  };
  const paint = () => {
    const q = query.trim();
    const match = matcher(query);
    const best = (all, score) => (q ? all.map((x) => [score(x), x]).filter(([n]) => n).sort((a, b) => b[0] - a[0]).map(([, x]) => x) : all);
    const items = best(loaded.flatMap((L) => L.vocab || [])
      .filter((w) => filter === 'all' || (filter === 'known') === (words[w.hi] === 'known')), (w) => match([w.hi, w.en], [w.roman]));
    const hits = q ? best(loaded.flatMap((L) => L.scenes.flatMap((sc) => sc.lines.map((ln, i) => ({ L, sc, ln, i })))),
      ({ ln }) => match([ln.hi, ln.en, ln.f?.hi], [ln.roman, ln.f?.roman])).slice(0, 30) : [];
    const empty = !waiting && q && !hits.length && !items.length;
    count.textContent = waiting && !loaded.length ? 'Loading…' : empty ? `No match for “${q}”`
      : q ? `${hits.length >= 30 ? '30+' : hits.length} ${hits.length === 1 ? 'phrase' : 'phrases'} and ${items.length} ${items.length === 1 ? 'word' : 'words'} match “${q}”` : `${items.length} words`;
    count.classList.toggle('sr-only', !!empty); // the sentence is shown at heading size below, and still announced from here
    none.hidden = !empty;
    if (empty) none.replaceChildren(h('h2', {}, `No match for “${q}”`), h('p', {}, 'Try a shorter word, in English or Roman letters. Or search for:'),
      h('p.examples', {}, ['how much', 'restroom', 'ticket'].map((x) => h('a', { href: `#/words?q=${encodeURIComponent(x)}` }, x))));
    phraseHead.hidden = phrases.hidden = !hits.length;
    phrases.replaceChildren(...hits.map(({ L, sc, ln, i }) => {
      const t = lineText(ln, settings.variant);
      return h('li', {}, h('a.phrase', { href: `#/scene/${sc.id}?line=${i}` },
        h('span.ph-hi', { lang: 'hi', 'data-hi-only': '' }, t.hi),
        h('span.ph-ro', { 'data-ro-only': '' }, t.roman),
        h('span.ph-en', {}, t.en),
        h('span.ph-where', {}, `Day ${L.day}: ${sc.title_en}, line ${i + 1}`)));
    }));
    wordHead.hidden = !q || !items.length; // the page title already says "Words" when there is nothing else on it
    list.hidden = !items.length;
    list.replaceChildren(...items.slice(0, limit).map(row));
    more.hidden = items.length <= limit;
    more.textContent = `Show all ${items.length} words`;
    gone.hidden = !missing;
    gone.textContent = `The words of ${missing} ${missing === 1 ? 'day' : 'days'} couldn't be loaded. ${navigator.onLine ? 'Check your connection, then reload the page.' : 'You\'re offline: only days saved on this device are searched.'}`;
  };
  // The search stays in the address, so Back returns to it
  const address = () => `#/words${dayId ? `/${dayId}` : ''}${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`;
  let timer;
  const keep = () => { clearTimeout(timer); if (my === currentRoute() && location.hash !== address()) history.replaceState(history.state, '', address()); };
  const search = h('input', { type: 'search', value: query, placeholder: 'Search in English, Roman or Hindi', 'aria-label': 'Search words and phrases',
    oninput: (e) => { query = e.target.value; limit = PAGE; paint(); clearTimeout(timer); timer = setTimeout(keep, 200); }, onchange: keep });
  const sel = h('select', { 'aria-label': 'Show', onchange: (e) => { filter = e.target.value; limit = PAGE; paint(); } },
    h('option', { value: 'all' }, 'All words'), h('option', { value: 'learning' }, 'Still learning'), h('option', { value: 'known' }, 'Known'));
  const daySel = h('select', { 'aria-label': 'Day', onchange: (e) => { dayId = e.target.value; clearTimeout(timer); location.hash = address(); } },
    h('option', { value: '' }, 'Every day'), course.days.map((d) => h('option', { value: d.id, selected: d.id === dayId }, `Day ${d.day}`)));
  main.replaceChildren(crumbs(['Words and phrases']),
    h('header.day-head', {}, h('h1', {}, dayId ? `Words for day ${days[0].day}` : 'Words and phrases'),
      h('p.hint', {}, 'Search every conversation and the course glossary. Words have an AI-generated voice; mark the ones you know.')),
    h('div.words-tools', {}, search, daySel, sel), count, gone, none, phraseHead, phrases, wordHead, list, more);
  onLeave(() => clearTimeout(timer));

  // The page is usable at once; lessons join as they arrive, and a day that can't be fetched doesn't take the others with it
  const got = new Array(days.length);
  let queued = false;
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; if (my === currentRoute()) paint(); }); };
  const all = Promise.all(days.map((d, k) => loadLesson(d.id).then((L) => { got[k] = L; }, () => { missing++; })
    .then(() => { waiting--; loaded = got.filter(Boolean); if (!waiting || loaded.length === 1) later(); }))).then(() => {
    if (my !== currentRoute()) return;
    if (loaded.length) paint(); else loadFailed(main, () => renderWords(main, course, dayId), days.length > 1 ? 'The words' : 'The lesson');
  });
  // Already loaded (coming back): draw the full list before the router restores the scroll position
  await Promise.race([all, new Promise((r) => { setTimeout(r, 60); })]);
}

// ---------- about ----------
export function renderAbout(main, course) {
  setTitle('About');
  const part = (id, title, ...kids) => h('section', { 'aria-labelledby': id }, h(`h2#${id}`, {}, title), kids);
  const p = (...kids) => h('p', {}, kids);
  const sceneCount = course.days.reduce((n, d) => n + d.scenes.length, 0);
  main.replaceChildren(crumbs(['About']), h('article.about', {},
    h('header.day-head', {}, h('h1', {}, 'About this course'),
      h('p.lede', {}, 'Spoken Hindi for travellers and international students. You hear short everyday conversations, follow them line by line, then practise your side.')),
    part('about-course', 'What is in it',
      p(`${course.days.length} days, ${sceneCount} scenes. Each line is shown in Hindi, in Roman letters and in English. Hindi verbs change with the speaker, so the course has a version for a man and one for a woman.`)),
    part('about-voices', 'The voices are AI-generated',
      p('Every voice in this course is AI-generated text-to-speech, not a recording of a person. Each role has its own voice, so you can tell speakers apart. A word may sound slightly off.'),
      h('ul', {}, voiceItems(course))),
    part('about-review', 'How the lessons are checked',
      course.preview ? h('p', {}, 'This is a preview. ', 'The lessons were drafted with AI help and are still under review by students and a Hindi teacher.') : null,
      p('A lesson is published only after a teacher has signed off every scene.')),
    part('about-privacy', 'What stays on your device',
      p('Your progress and settings stay in this browser. Recordings you make in Speak mode stay on your device: they are never uploaded, and they are gone when you leave the line.')),
    part('about-report', 'Report a mistake',
      p('Use the flag next to a line to describe what is wrong with it, then share or copy the report. Nothing is sent automatically.'),
      course.report_url ? p(h('a', { href: course.report_url }, 'Open a GitHub issue'), ' for anything else.') : null),
    part('about-fonts', 'Fonts',
      p('Dialogue is set in Tiro Devanagari Hindi by Tiro Typeworks, and the interface in Mukta by Ek Type. Both are used under the SIL Open Font License 1.1.'),
      licence('Tiro Devanagari Hindi licence', 'fonts/OFL-Tiro-Devanagari-Hindi.txt'), licence('Mukta licence', 'fonts/OFL-Mukta.txt'))));
}

/** The licence text opens in place (a plain link would be answered by the service worker with the app itself) */
function licence(label, src) {
  const text = h('pre', {}, 'Loading…');
  return h('details.licence', { ontoggle: async (e) => {
    if (!e.target.open || text.dataset.ok) return;
    try { const r = await fetch(src); if (!r.ok) throw new Error(String(r.status)); text.textContent = await r.text(); text.dataset.ok = '1'; }
    catch { text.textContent = 'Couldn\'t load the licence. Check your connection and try again.'; }
  } }, h('summary', {}, label), text);
}
