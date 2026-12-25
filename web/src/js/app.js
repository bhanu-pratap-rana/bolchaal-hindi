// Boot, hash router, header, footer and settings sheet.
import { loadCourse, loadLesson } from './data.js';
import { applySettings, settings, setSetting } from './state.js';
import { loadFailed, previewNotice, renderHome, notFound, voiceItems } from './views.js';
import { initGloss } from './gloss.js';
import { registerSW, storageSummary } from './offline.js';
import { exportCourseCSV, reviewOn, reviewer, setReview, setReviewer } from './review.js';
import { $, $$, announce, h, store, toast, transition } from './util.js';
import { currentRoute, leaveView, nextRoute, takeLanding } from './route.js';

const main = document.getElementById('main');
let course;
let syncPreview = () => {};

// Everything but the course page is imported on its own route (plan step 12): the scene page (scene.js with the player,
// Speak, Check, recording and report) and the day, Words and About pages. The service worker precaches both for later visits.
const lazy = { scene: () => import('./scene.js'), day: () => import('./pages.js'), words: () => import('./pages.js'), about: () => import('./pages.js') };
let sceneMod = null;
const leaveScene = () => sceneMod?.leaveScene();

// Back and Forward return to where the learner was: scroll position and, on the course page, the open range of days.
// Each history entry gets a key; the browser's own restoration runs before the page is drawn, so it is switched off.
history.scrollRestoration = 'manual';
const places = new Map();
let here = null, settled = null, entries = 0;
function enter() {
  if (here && settled === here) places.set(here, { y: scrollY, group: $$('.grp').findIndex((g) => g.open) });
  here = history.state?.k;
  if (!here) { here = `${Date.now()}.${++entries}`; history.replaceState({ k: here }, ''); }
  return places.get(here);
}

// A slow network answers a tap at once: after 250 ms a bar under the header, and one announcement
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

async function route() {
  // An in-page anchor is not a route: keep the page that is there, or show the course if there is none yet
  const hash = location.hash.startsWith('#/') ? location.hash : '';
  if (location.hash.length > 1 && !hash && main.children.length) return;
  const back = enter();
  const [path] = hash.replace(/^#/, '').split('?');
  const my = nextRoute();
  const parts = path.split('/').filter(Boolean);
  const kind = parts[0];
  for (const a of $$('[data-nav]')) a.toggleAttribute('aria-current', false);
  const nav = kind === 'words' ? 'words' : kind === 'about' ? '' : 'home';
  $(`[data-nav="${nav}"]`)?.setAttribute('aria-current', 'page');
  // Fetch first, outside the view transition, so the animation only wraps a quick DOM swap
  // and a slow network can't hold up the next navigation.
  const lessonId = kind === 'day' || kind === 'scene' ? parts[1]?.replace(/s\d+$/, '') : null;
  let mod = null;
  if (lazy[kind]) {
    if (kind === 'scene') leaveScene();
    waiting(true);
    [mod] = await Promise.all([lazy[kind]().catch(() => null), lessonId && course.days.some((d) => d.id === lessonId) ? loadLesson(lessonId).catch(() => {}) : null]);
    if (my !== currentRoute()) return;
    if (kind === 'scene' && mod) sceneMod = mod;
  }
  waiting(false);
  const render = async () => {
    if (kind !== 'scene') leaveScene();
    leaveView();
    syncPreview(!kind);
    if (!kind) renderHome(main, course, { group: back?.group >= 0 ? back.group : null });
    // a browser remembers a failed module import for the life of the page, so only a reload can fetch it again
    else if (lazy[kind] && !mod) loadFailed(main, () => location.reload(), lessonId ? 'The lesson' : 'The page');
    else if (kind === 'day' && parts[1]) await mod.renderDay(main, course, parts[1]);
    else if (kind === 'scene' && parts[1]) await mod.renderScene(main, course, parts[1]);
    else if (kind === 'words') await mod.renderWords(main, course, parts[1]);
    else if (kind === 'about') mod.renderAbout(main, course);
    else notFound(main);
  };
  const land = takeLanding();
  await transition(render);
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
  };
  $('#open-settings').addEventListener('click', open);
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
    $('#top .brand').after(chip);
    b.replaceChildren(
      h('p', {}, previewNotice()),
      h('button.link-btn', { type: 'button', onclick: () => { opened = false; show(false); store.set('previewSeen', true); } }, 'Got it'));
    // Home carries the full notice under the Start button (plan 4.2), so there the top banner opens only on request;
    // on every other route it shows until "Got it", as before.
    syncPreview = (home) => show(opened || (!home && !store.get('previewSeen', false)));
  }
  if (reviewOn()) {
    const b = $('#review-banner');
    const name = h('input', { type: 'text', value: reviewer(), placeholder: 'Your name', 'aria-label': 'Reviewer name', onchange: (e) => setReviewer(e.target.value.trim()) });
    const vbtn = (v, label) => h('button', { type: 'button', 'aria-pressed': String(settings.variant === v), onclick: (e) => {
      setSetting('variant', v); for (const x of e.currentTarget.parentElement.children) x.setAttribute('aria-pressed', String(x === e.currentTarget));
    } }, label);
    const exportAll = h('button.btn.small', { type: 'button', onclick: async () => {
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
      h('p', {}, 'Check your connection, then reload the page.'), h('button.btn.primary', { type: 'button', onclick: () => location.reload() }, 'Reload')));
    return;
  }
  banners();
  $('#foot-report').hidden = !course.report_url;
  $('#foot-report a').href = course.report_url || '';
  $('.bar').after(waitBar);
  // Skip link: focus moves, the address does not, so reload and Back keep the page
  $('.skip').addEventListener('click', (e) => { e.preventDefault(); main.focus({ preventScroll: true }); main.scrollIntoView(); });
  addEventListener('hashchange', route);
  route();
  registerSW();
}

boot();
