// Boot, hash router, header, footer and settings sheet.
import { loadCourse, loadLesson } from './data.js';
import { applySettings, onSettings, settings, setSetting } from './state.js';
import { loadFailed, previewNotice, notFound, voiceItems } from './views.js';
import { initGloss } from './gloss.js';
import { registerSW, storageSummary } from './offline.js';
import { exportCourseCSV, reviewOn, reviewer, setReview, setReviewer } from './review.js';
import { $, $$, announce, h, largeText, loadStyle, store, toast, transition, useStyle } from './util.js';
import { setPart } from './parts.js';
import { usePhotos } from './photo.js';
import { initPress } from './physics.js';
import { dressSheet } from './sheet.js';
import { currentRoute, leaveView, nextRoute, takeLanding } from './route.js';

const main = document.getElementById('main');
let course;
let syncPreview = () => {};

// Every page is imported on its own route, so a visit only loads what it shows: home.js (with the voice and the hanging line),
// course.js, pages.js, and the scene (scene.js with the player, Speak, Check, recording and report, and css/scene.css).
// The service worker precaches all of them for later visits.
const pages = () => import('./pages.js'), courses = () => import('./course.js');
const ROUTES = {
  '': { load: () => import('./home.js'), draw: (m) => m.renderHome(main, course), nav: 'home' },
  start: { load: () => import('./start.js'), draw: (m) => m.renderStart(main, course), ink: true, nav: 'course' }, // the first visit of day 1
  course: { load: courses, draw: (m) => m.renderCourse(main, course), bar: 'stock' },
  passport: { load: courses, draw: (m) => m.renderPassport(main, course), bar: 'stock' },
  day: { load: pages, draw: (m, id) => m.renderDay(main, course, id), id: true, part: true, nav: 'course' },
  words: { load: pages, draw: (m, id) => m.renderWords(main, course, id), part: true },
  about: { load: pages, draw: (m) => m.renderAbout(main, course) },
  credits: { load: pages, draw: (m, id) => m.renderCredits(main, course, id), bar: 'stock' },
  scene: { load: () => Promise.all([import('./scene.js'), loadStyle('scene')]).then(([m]) => m), draw: (m, id) => m.renderScene(main, course, id), id: true, part: true, bar: 'small', ink: true, nav: 'course' },
};
let sceneMod = null;
const leaveScene = () => sceneMod?.leaveScene();

// Back and Forward return to where the learner was.
// Each history entry gets a key; the browser's own restoration runs before the page is drawn, so it is switched off.
history.scrollRestoration = 'manual';
const places = new Map();
let here = null, settled = null, entries = 0;
function enter() {
  if (here && settled === here) places.set(here, { y: scrollY });
  here = history.state?.k;
  if (!here) { here = `${Date.now()}.${++entries}`; history.replaceState({ k: here }, ''); }
  return places.get(here);
}

// A slow network answers a tap at once: after 250 ms a bar at the top edge, and one announcement
const waitBar = h('div.wait', { 'aria-hidden': 'true', hidden: true });
let waitTimer;
function waiting(on) {
  clearTimeout(waitTimer);
  main.toggleAttribute('aria-busy', false);
  waitBar.hidden = true;
  if (!on) return;
  main.setAttribute('aria-busy', 'true');
  waitTimer = setTimeout(() => { waitBar.hidden = false; announce('Loading…'); }, 250);
}

// The photograph travels: a link's picture (js/photo.js, data-photo) becomes the large one (.vt) of the page it opens, and back.
let pressed = null;
document.addEventListener('click', (e) => { pressed = e.target.closest?.('a[href^="#/"]'); }, true);
const nameIt = (el, name) => { el.style.viewTransitionName = name; el.dataset.vt = ''; };
const onScreen = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth; };
/** Call before the page changes; returns what to do right after it has been drawn */
function carryPhoto() {
  const a = pressed, main_ = $('main .vt[data-photo]');
  pressed = null;
  const from = a?.isConnected ? (a.matches('.ph') ? a : a.querySelector('.ph') || a.closest('[data-shot]')?.querySelector('.ph')) : null;
  const old = from && onScreen(from) ? from : main_ && onScreen(main_) ? main_ : null;
  if (old) nameIt(old, 'photo');
  const day = old?.dataset.photo.replace(/s\d+$/, '');
  return () => {
    if (!old) return;
    const big = $('main .vt[data-photo]') || $$(`main .ph[data-photo^="${day}"]`).find((el) => el.offsetWidth);
    if (big) nameIt(big, 'photo');
  };
}

async function route() {
  // An in-page anchor is not a route: keep the page that is there, or show the course if there is none yet
  const hash = location.hash.startsWith('#/') ? location.hash : '';
  if (location.hash.length > 1 && !hash && main.children.length) return;
  const back = enter();
  const [path] = hash.replace(/^#/, '').split('?');
  const my = nextRoute();
  const parts = path.split('/').filter(Boolean);
  const kind = parts[0];
  const id = parts[1];
  const r = kind == null ? ROUTES[''] : Object.hasOwn(ROUTES, kind) && (id || !ROUTES[kind].id) ? ROUTES[kind] : null;
  for (const a of $$('[data-nav]')) a.toggleAttribute('aria-current', false);
  $(`[data-nav="${r?.nav ?? kind}"]`)?.setAttribute('aria-current', 'page');
  // Fetch first, outside the view transition, so the animation only wraps a quick DOM swap
  // and a slow network can't hold up the next navigation.
  const lessonId = kind === 'day' || kind === 'scene' ? id?.replace(/s\d+$/, '') : kind === 'start' ? course.open?.day : null;
  let mod = null;
  if (r) {
    if (kind === 'scene') leaveScene();
    waiting(true);
    [mod] = await Promise.all([r.load().catch(() => null), lessonId && course.days.some((d) => d.id === lessonId) ? loadLesson(lessonId).catch(() => {}) : null]);
    if (my !== currentRoute()) return;
    if (kind === 'scene' && mod) sceneMod = mod;
  }
  waiting(false);
  const render = async () => {
    if (kind !== 'scene') leaveScene();
    leaveView();
    useStyle('scene', kind === 'scene');
    syncPreview(!kind || kind === 'start'); // these two carry the notice themselves
    // the frame: which page this is, its part colour, and how the masthead sits on it
    const { body } = document;
    body.dataset.route = !kind ? 'home' : r ? kind : 'none';
    setPart(r?.part && /^d\d+/.test(id || '') ? id : null);
    body.dataset.bar = r?.bar || '';
    body.classList.toggle('on-ink', !!r?.ink);
    $('#top').classList.toggle('on-stock', r?.bar === 'stock');
    if (!r) notFound(main);
    // a browser remembers a failed module import for the life of the page, so only a reload can fetch it again
    else if (!mod) loadFailed(main, () => location.reload(), lessonId ? 'The lesson' : 'The page');
    else {
      try { await r.draw(mod, id); } catch (err) { // never an empty page
        console.error(err);
        loadFailed(main, () => location.reload(), 'The page');
        $('main .acts').append(h('button.btn', { type: 'button', onclick: () => { if (confirm('Clear your progress, saved words and settings on this device?')) { store.clear(); location.reload(); } } }, 'Reset saved data'));
      }
    }
    arrive();
  };
  const land = takeLanding();
  const arrive = carryPhoto();
  await transition(render, () => { for (const el of $$('[data-vt]')) { el.style.viewTransitionName = ''; delete el.dataset.vt; } });
  if (my !== currentRoute()) return;
  $('#foot').hidden = false; // after the first page is drawn, so it never shifts
  window.scrollTo(0, back?.y || 0);
  settled = here;
  const t = main.querySelector('h1') || main;
  if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
  // "Start day 1" lands play-ready: Play takes focus as soon as the audio can play (prefetched on home, so usually at once)
  const play = land === 'play' && kind === 'scene' ? main.querySelector('.play') : null;
  if (play && !play.disabled) { play.focus({ preventScroll: true }); return; }
  t.focus({ preventScroll: true });
  if (play) whenEnabled(play).then(() => { if (my === currentRoute() && document.activeElement === t) play.focus({ preventScroll: true }); });
}

function whenEnabled(btn, wait = 8000) {
  return new Promise((done) => {
    const mo = new MutationObserver(() => { if (!btn.disabled) finish(); });
    const timer = setTimeout(finish, wait);
    function finish() { mo.disconnect(); clearTimeout(timer); done(); }
    mo.observe(btn, { attributes: true, attributeFilter: ['disabled'] });
  });
}

function initSettings() {
  const dlg = $('#settings');
  const form = $('#settings-form');
  const sync = () => {
    for (const k of ['variant', 'script', 'theme']) {
      const el = form.querySelector(`input[name="${k}"][value="${settings[k]}"]`);
      if (el) el.checked = true;
    }
    form.english.checked = settings.english;
    form.listenFirst.checked = settings.listenFirst;
    form.hidePictures.checked = settings.hidePictures;
  };
  form.addEventListener('change', (e) => {
    const t = e.target;
    setSetting(t.name, t.type === 'checkbox' ? t.checked : t.value);
  });
  const open = async () => {
    sync();
    $('#voice-list').replaceChildren(...voiceItems(course));
    $('#storage-info').textContent = await storageSummary() || 'Nothing saved yet. Open a day and choose "Save for offline".';
    dlg.showModal();
    tryLine();
  };
  // A real line on top of the sheet shows and says what the choices below do. It is fetched when the sheet opens.
  const tryLine = async () => {
    const box = $('#settings-try'), x = course?.covers?.[0] || course?.hero;
    if (!x || location.hash.startsWith('#/scene/')) return; // on a scene the lesson behind the sheet shows it, and may be playing
    try {
      const [{ talker, voiceOf }, { voice }] = await Promise.all([import('./cards.js'), import('./voice.js')]);
      if (!dlg.open) return;
      voice.stop();
      const say = h('div.say'), ai = h('span.ai', {}, voiceOf(x)), keys = h('div.line-keys');
      box.replaceChildren(say, keys);
      box.hidden = false;
      const t = talker(say, x, { max: 56, rows: 2 }, { cls: 'sm' });
      keys.append(...t.keys, ai);
      const off = onSettings((k) => { if (k === 'variant') { voice.stop(); t.set(); ai.textContent = voiceOf(x); } });
      dlg.addEventListener('close', () => { off(); voice.stop(); t.line.destroy(); box.hidden = true; box.replaceChildren(); }, { once: true });
    } catch { box.hidden = true; } // offline and not cached: the settings work without it
  };
  $('#open-settings').addEventListener('click', open);
  for (const d of $$('dialog.sheet')) dressSheet(d);
  $('#foot-voices').addEventListener('click', async () => {
    await open();
    const d = $('.about-voices details');
    d.open = true;
    d.querySelector('summary').focus();
    d.closest('.about-voices').scrollIntoView({ block: 'start' });
  });
}

function banners() {
  if (course.preview) {
    const b = $('#preview-banner');
    let opened = false; // opened with the Preview control during this visit
    const show = (on) => { b.hidden = !on; chip.setAttribute('aria-expanded', String(on)); };
    const chip = h('button.preview-chip', { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'preview-banner', onclick: () => {
      opened = b.hidden; show(opened); store.set('previewSeen', !opened);
    } }, h('span', {}, 'Preview'));
    $('#open-settings').after(chip);
    b.replaceChildren(
      h('p', {}, previewNotice()),
      h('button.link-btn', { type: 'button', onclick: () => { opened = false; show(false); store.set('previewSeen', true); } }, 'Got it'));
    // Home carries the full notice itself, so there the top banner opens only on request;
    // on every other route it shows until "Got it".
    syncPreview = (home) => show(opened || (!home && !store.get('previewSeen', false)));
  }
  if (reviewOn()) {
    const b = $('#review-banner');
    const name = h('input', { type: 'text', value: reviewer(), placeholder: 'Your name', 'aria-label': 'Reviewer name', onchange: (e) => setReviewer(e.target.value.trim()) });
    const vbtn = (v, label) => h('button', { type: 'button', 'aria-pressed': String(settings.variant === v), onclick: (e) => {
      setSetting('variant', v); for (const x of e.currentTarget.parentElement.children) x.setAttribute('aria-pressed', String(x === e.currentTarget));
    } }, label);
    const exportAll = h('button.btn', { type: 'button', onclick: async () => {
      exportAll.disabled = true;
      try { const all = await Promise.all(course.days.map((d) => loadLesson(d.id))); const n = exportCourseCSV(all); toast(`Exported ${n} rows for ${all.length} days`); }
      catch { toast('Couldn\'t load every day. Check your connection.'); }
      exportAll.disabled = false;
    } }, 'Export all days');
    b.replaceChildren(
      h('p', {}, h('b', {}, 'Reviewer mode. '), 'Mark each line OK or Fix. Lines that are the same for both learners are marked once.'),
      h('div.review-tools', {}, name,
        h('div.seg', { role: 'group', 'aria-label': 'Learner version to review' }, vbtn('m', 'Man learner'), vbtn('f', 'Woman learner')),
        exportAll,
        h('button.link-btn', { type: 'button', onclick: () => { setReview(false); location.href = location.pathname + location.hash; } }, 'Turn off')));
    b.hidden = false;
  }
}

async function boot() {
  applySettings();
  initSettings();
  initGloss();
  try {
    course = await loadCourse();
  } catch {
    main.replaceChildren(h('div.state', { role: 'alert' }, h('h1', {}, 'The course didn\'t load'),
      h('p', {}, 'Check your connection, then reload the page.'), h('button.btn.hot', { type: 'button', onclick: () => location.reload() }, 'Reload')));
    return;
  }
  banners();
  $('#foot-report').hidden = !course.report_url;
  $('#foot-report a').href = course.report_url || '';
  document.body.append(waitBar);
  usePhotos(course.photos);
  initPress();
  const size = () => document.documentElement.toggleAttribute('data-large', largeText()); // css/base.css: the masthead wraps
  new ResizeObserver(size).observe($('.bar-nav'));
  addEventListener('resize', size);
  size();
  // Skip link: focus moves, the address does not, so reload and Back keep the page
  $('.skip').addEventListener('click', (e) => { e.preventDefault(); main.focus({ preventScroll: true }); main.scrollIntoView(); });
  addEventListener('hashchange', route);
  route();
  registerSW();
}

boot();
