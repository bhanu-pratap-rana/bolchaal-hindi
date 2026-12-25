// Day page, Words page, About page and photo credits. Imported on those routes only.
import { lineText, loadLesson } from './data.js';
import { dayProgress, onSettings, progress, setSetting, setWord, settings, words } from './state.js';
import { $$, aiVoice, h, markEl, roleColors, roleMarks, setTitle, speakerName, toast } from './util.js';
import { saveControl } from './offline.js';
import { exportCSV, reviewCounts, reviewOn } from './review.js';
import { currentRoute, onLeave } from './route.js';
import { playWord } from './gloss.js';
import { svg } from './icons.js';
import { hang } from './line.js';
import { partOf } from './parts.js';
import { creditLine, creditLink, loadCredits, photo } from './photo.js';
import { rail } from './touch.js';
import { playKey, voice } from './voice.js';
import { dayStrip, startHref } from './cards.js';
import { crumbs, loadFailed, loading, notFound, offlineNote, scenes, voiceItems } from './views.js';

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
  const sceneHref = (d) => startHref(course, d) || `#/scene/${(d.scenes.find((s) => !progress[s.id]?.heard) || d.scenes[0]).id}`;
  const say = h('div.day-hi', { 'aria-hidden': 'true', 'data-hi-only': '' });
  const pick = (value, label) => h('button', { type: 'button', 'data-as': value, 'aria-pressed': String(settings.variant === value), onclick: () => setSetting('variant', value) }, label);
  const list = lesson.scenes.length === 1 ? onlyScene(course, lesson) : sceneList(course, lesson);
  const wordRail = vocab.length ? h('div.rail', {}, h('div.track', {}, vocab.slice(0, 10).map((w, i) => wordCard(w, i)))) : null;
  const strip = dayStrip(course, { id: 'other-days', title: 'Other days', at: day, small: true });
  main.replaceChildren(
    h('header.day-top.on-stock.print', { class: `day-top on-stock print ${partOf(day.day).id}`, 'data-bleed': 'photo' },
      photo(day.id, { eager: true, sizes: '(min-width:900px) 58vw, 100vw', cls: 'vt', alt: true }),
      h('b.big.day-n', { 'aria-hidden': 'true' }, day.day),
      h('div.day-t', { 'data-sheet': '' }, say, h('p.sr-only', { lang: 'hi', 'data-hi-only': '' }, lesson.title_hi),
        h('h1', {}, h('span', {}, `Day ${day.day}. `), lesson.title_en)),
      h('div.day-go', {},
        done ? h('p.day-done', {}, h('img', { src: 'img/badge-s.webp', width: 240, height: 240, alt: '' }), `Day ${day.day} complete: you've heard every scene.`) : null,
        h('div.acts', {},
          done && nextDay ? [h('a.btn.hot.large', { href: sceneHref(nextDay) }, `Start day ${nextDay.day}`), h('a.btn', { href: `#/scene/${day.scenes[0].id}` }, 'Listen again')]
            : h('a.btn.hot.large', { href: done ? `#/scene/${day.scenes[0].id}` : sceneHref(day) }, done ? 'Listen again' : pr.heard ? 'Next scene' : `Start day ${day.day}`),
          h('div.choose', {}, h('span#day-as', {}, 'I speak as'), h('div.seg', { role: 'group', 'aria-labelledby': 'day-as' }, pick('m', 'A man'), pick('f', 'A woman')))),
        h('p.hint', {}, `${pr.heard} of ${scenes(pr.total)} heard. ${known} of ${vocab.length} words marked as known.`))),
    h('div.day-bar', {}, crumbs([`Day ${day.day}`]), offlineNote()),
    list,
    ...(vocab.length ? [h('section.day-words', { 'data-bleed': '', class: partOf(day.day).id, 'aria-labelledby': 'day-words' },
      h('header', {}, h('h2#day-words.big', {}, 'Words for this day'), h('p.ai', {}, 'Tap a word to hear it in an AI voice.'), h('a.btn', { href: `#/words/${dayId}` }, `All ${vocab.length} words`)), wordRail)] : []),
    h('div.day-extra', {}, h('div.save', {}, h('h2', {}, 'Take this day with you'), saveControl(lesson, course.version)),
      reviewOn() ? reviewPanel(lesson) : null, creditLink(day.id)),
    ...(nextDay ? [photo(nextDay.id, { tag: 'a', sizes: '100vw', cls: `next-day shade ${partOf(nextDay.day).id}`, attrs: { href: `#/day/${nextDay.id}`, 'data-bleed': '' } })] : []),
    strip.el);
  if (nextDay) main.querySelector('.next-day').append(h('span', {}, h('b.big', {}, `Day ${nextDay.day}`), nextDay.title_en));
  const line = hang(say, { hi: lesson.title_hi }, { silent: true, bars: false, max: innerWidth >= 900 ? 170 : 84, rows: innerWidth >= 900 ? 2 : 3, maxH: innerWidth >= 900 ? 340 : 1e4 });
  say.addEventListener('pointerdown', (e) => line.dip(line.near(e.clientX, e.clientY), 2));
  setTimeout(() => line.strum(1), 380);
  const wr = wordRail && rail(wordRail);
  strip.start();
  const off = onSettings((k) => {
    if (k !== 'variant') return;
    voice.stop();
    for (const b of $$('[data-as]', main)) b.setAttribute('aria-pressed', String(b.dataset.as === settings.variant));
    main.querySelector('.day-scenes').replaceWith(lesson.scenes.length === 1 ? onlyScene(course, lesson) : sceneList(course, lesson));
  });
  onLeave(() => { off(); voice.stop(); line.destroy(); wr?.destroy(); strip.stop(); });
}

/** A word as a printed card in the strip: the whole card is the key */
const wordCard = (w, i) => h('button.wd', { type: 'button', class: `w${i % 3} ${i % 3 === 1 ? 'on-page' : 'on-stock'}`, 'data-press': '', disabled: !w.audio, onclick: () => playWord(w.audio) },
  h('span.big', { lang: 'hi', 'data-hi-only': '' }, w.hi), h('b', { 'data-ro-only': '' }, w.roman), h('span', {}, w.en));

/** The line of a scene that says most in one breath: the learner's own, of medium length */
function sample(lesson, s) {
  const cost = (l) => (lesson.roles[l.role].learner ? 0 : 60) + Math.abs(l.hi.length - 24) + (/thank/i.test(l.en) ? 40 : 0);
  return s.lines.reduce((m, l, i) => (cost(l) < cost(s.lines[m]) ? i : m), 0);
}

function sceneList(course, lesson) {
  const v = settings.variant;
  return h('section.day-scenes', { 'aria-labelledby': 'scenes-title' }, h('h2#scenes-title.sr-only', {}, 'Scenes'),
    h('ol.scene-list', {}, lesson.scenes.map((s) => {
      const p = progress[s.id], i = sample(lesson, s), t = lineText(s.lines[i], v), x = s.variants[v];
      const label = aiVoice(course.voices[lesson.roles[s.lines[i].role].voice[v]]?.label);
      return h('li', {}, playKey(`Play: ${t.en}`, (o) => voice.play({ src: x.audio, cues: x.cues, i, hi: t.hi }, o), 'sm'),
        h('div', {},
          h('a.scene-card', { href: `#/scene/${s.id}`, 'data-done': String(!!p?.heard) },
            h('span.big.t-title', { lang: 'hi', 'data-hi-only': '' }, s.title_hi),
            h('span.t-name', {}, s.title_en, p?.heard ? h('span.t-ok', {}, svg('check'), 'Heard') : null),
            s.situation ? h('span.t-sit', {}, s.situation) : null,
            h('span.t-meta', {}, `${s.lines.length} lines${p?.best != null ? `, best check ${p.best} of ${p.total}` : ''}`)),
          h('p.t-line', {}, h('q', {}, settings.script === 'hindi' ? t.en : t.roman), ' ', h('span.ai', {}, label))));
    })));
}

/** A day with one scene: a list of one says nothing, so show the situation, who speaks and how the conversation opens */
function onlyScene(course, lesson) {
  const s = lesson.scenes[0];
  const colors = roleColors(lesson), marks = roleMarks(lesson), v = settings.variant;
  const who = (r) => [markEl(marks[r], lesson.roles[r].learner), h('span.nm', {}, speakerName(lesson.roles[r]))];
  const label = (r) => aiVoice(course.voices[lesson.roles[r].voice[v]]?.label);
  return h('section.day-scenes.only', { 'aria-label': s.title_en },
    s.situation ? h('p.situation', {}, s.situation) : null,
    h('ul.cast', { 'aria-label': 'Who speaks in this scene' }, [...new Set(s.lines.map((l) => l.role))].map((r) => h('li.who', { style: { '--c': colors[r] } },
      who(r), h('span.vn', {}, label(r))))),
    h('ol.opening', {}, s.lines.slice(0, 2).map((ln, i) => {
      const t = lineText(ln, v), x = s.variants[v];
      return h('li', { style: { '--c': colors[ln.role] } }, playKey(`Play: ${t.en}`, (o) => voice.play({ src: x.audio, cues: x.cues, i, hi: t.hi }, o), 'sm'),
        h('div', {}, h('p.op-who', {}, who(ln.role), h('span.ai', {}, label(ln.role))),
          h('p.big.op-hi', { lang: 'hi', 'data-hi-only': '' }, t.hi), h('p.t-ro', { 'data-ro-only': '' }, t.roman), h('p.t-en', {}, t.en)));
    })),
    h('a.go', { href: `#/scene/${s.id}` }, `All ${s.lines.length} lines`));
}

function reviewPanel(lesson) {
  const c = reviewCounts(lesson);
  return h('section.panel', { 'aria-label': 'Reviewer tools' },
    h('h2', {}, 'Reviewer tools'),
    h('p', {}, `Reviewed in this browser: ${c.ok} OK, ${c.fix} to fix, of ${c.total} line versions (each line is checked for a man and a woman learner).`),
    h('button.btn', { type: 'button', onclick: () => { const n = exportCSV(lesson); toast(`Exported ${n} rows`); } }, 'Export review CSV'));
}

const hearWord = (w) => (w.audio ? h('button.key.sm', { type: 'button', 'aria-label': `Hear ${w.roman}`, onclick: () => playWord(w.audio) }, svg('play')) : h('span.icon-gap'));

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
    count.textContent = waiting && !loaded.length ? 'Loading…' : waiting && q && !hits.length && !items.length ? 'Searching…' : empty ? `No match for “${q}”`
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
  const search = h('input', { type: 'search', value: query, placeholder: 'Search', 'aria-label': 'Search words and phrases',
    oninput: (e) => { query = e.target.value; limit = PAGE; paint(); clearTimeout(timer); timer = setTimeout(keep, 200); }, onchange: keep });
  const sel = h('select', { 'aria-label': 'Show', onchange: (e) => { filter = e.target.value; limit = PAGE; paint(); } },
    h('option', { value: 'all' }, 'All words'), h('option', { value: 'learning' }, 'Still learning'), h('option', { value: 'known' }, 'Known'));
  // the days as a strip of numbers to throw; a search stays when you change the day
  const dayLink = (d) => h('a', { href: `#/words${d ? `/${d.id}` : ''}`, 'aria-current': (d?.id || '') === (dayId || '') ? 'page' : null, class: d ? partOf(d.day).id : '',
    onclick: (e) => { if (query.trim()) e.currentTarget.href = `#/words${d ? `/${d.id}` : ''}?q=${encodeURIComponent(query.trim())}`; } }, d ? [h('b.big', {}, h('span.sr-only', {}, 'Day '), d.day), ' ', d.title_en] : h('b.big', {}, 'Every day'));
  const dayRail = h('div.rail', {}, h('div.track', {}, dayLink(null), course.days.map(dayLink)));
  main.replaceChildren(
    h('header.words-top.on-stock.print', { 'data-bleed': 'photo', 'data-search': query.trim() ? '' : null, class: `words-top on-stock print ${partOf(dayId || 'd01').id}` }, photo(dayId || 'd09', { eager: true, sizes: '(min-width:900px) 50vw, 100vw', cls: 'vt' }),
      h('div', {}, h('h1.big', {}, dayId ? `Words for day ${days[0].day}` : 'Words and phrases'),
        h('p', {}, 'Search every conversation and the glossary in English, Roman or Hindi. Words have an AI-generated voice; mark the ones you know.'))),
    h('div.words-tools', {}, search, sel),
    h('nav.word-days', { 'data-bleed': '', 'aria-label': 'Words by day' }, dayRail),
    count, gone, none, phraseHead, phrases, wordHead, list, more);
  const strip = rail(dayRail);
  strip.to(dayId ? course.days.findIndex((d) => d.id === dayId) : 0, { jump: true });
  onLeave(() => { clearTimeout(timer); strip.destroy(); });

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
  const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const sceneCount = course.days.reduce((n, d) => n + d.scenes.length, 0);
  main.replaceChildren(
    h('header.about-top.on-stock.print', { 'data-bleed': 'photo', class: 'about-top on-stock print folk' }, photo('hero-2', { eager: true, sizes: '100vw', cls: 'vt', alt: true }),
      h('div', {}, h('h1.big', {}, 'About this course'),
        h('p.lede', {}, 'Spoken Hindi for travellers and international students. You hear short everyday conversations, follow them line by line, then practise your side.'))),
    h('article.about', {},
    part('about-course', 'What is in it',
      p(`${course.days.length} days, ${sceneCount} scenes. Each line is shown in Hindi, in Roman letters and in English. Hindi verbs change with the speaker, so the course has a version for a man and one for a woman.`),
      h('dl.three', {}, [['Listen', 'Hear the conversation. Each word is marked as it is spoken. Hold a phrase to repeat it, pull it down to slow it, or use the keys beside it.'],
        ['Speak', 'The voice stops before your lines, so you can say them and record yourself.'],
        ['Check', 'A few quick listening questions.']].map(([a, b]) => h('div', {}, h('dt.big', {}, a), h('dd', {}, b))))),
    part('about-voices', 'The voices are AI-generated',
      p('Every voice in this course is AI-generated text-to-speech, not a recording of a person. Each role has its own voice, so you can tell speakers apart. A word may sound slightly off.'),
      p('The voices are made with ', out('https://huggingface.co/maya-research/maya2-native', 'Maya 2 Native'), ' by Maya Research (', out('https://www.apache.org/licenses/LICENSE-2.0', 'Apache-2.0'), '), which uses the ', out('https://huggingface.co/kyutai/mimi', 'Mimi'), ' audio codec by Kyutai (', out('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'), ').'),
      h('ul', {}, voiceItems(course))),
    part('about-review', 'How the lessons are checked',
      course.preview ? h('p', {}, 'This is a preview. ', 'The lessons were drafted with AI help and are still under review by students and a Hindi teacher.') : null,
      p('A lesson is published only after a teacher has signed off every scene.')),
    part('about-privacy', 'What stays on your device',
      p('Your progress and settings stay in this browser. Recordings you make in Speak mode stay on your device: they are never uploaded, and they are gone when you leave the line.')),
    part('about-report', 'Report a mistake',
      p('Use the flag next to a line to describe what is wrong with it, then share or copy the report. Nothing is sent automatically.'),
      course.report_url ? p(h('a', { href: course.report_url }, 'Open a GitHub issue'), ' for anything else.') : null),
    part('about-photos', 'Photographs',
      p('Every photograph shows a real place in India, used under a free licence. The people in them have nothing to do with the course or its voices.'),
      p(h('a', { href: '#/credits' }, 'Photo credits'))),
    part('about-fonts', 'Fonts',
      p('Everything is set in Anek Devanagari and Anek Latin by Ek Type, used under the SIL Open Font License 1.1.'),
      licence('Anek licence', 'fonts/OFL-Anek-Devanagari.txt'))));
}

// ---------- photo credits ----------
export async function renderCredits(main, course, id) {
  setTitle('Photo credits');
  const my = currentRoute();
  let list;
  try { list = await loadCredits(); } catch { if (my === currentRoute()) loadFailed(main, () => renderCredits(main, course, id), 'The credits'); return; }
  if (my !== currentRoute()) return;
  main.replaceChildren(h('header.top.on-stock', { 'data-bleed': '', class: 'top on-stock move' }, h('h1.big', {}, 'Photo credits'),
    h('p.lede', {}, 'Every photograph shows a real place in India and is used under its licence.')),
  h('ul.credits', {}, list.map((c, i) => { const pid = c.file.replace(/\.webp$/, ''); return h('li', { id: `credit-${pid}`, class: `c${i % 5}`, 'data-here': pid === id },
    photo(pid, { sizes: '(min-width:900px) 420px, 92vw' }), h('p', {}, creditLine(c))); })));
  if (id) requestAnimationFrame(() => document.getElementById(`credit-${id}`)?.scrollIntoView({ block: 'center' }));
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
