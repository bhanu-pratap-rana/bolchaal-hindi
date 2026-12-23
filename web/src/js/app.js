// Boot, hash router and settings sheet.
import { loadCourse, loadLesson } from './data.js';
import { applySettings, settings, setSetting } from './state.js';
import { loadFailed, previewNotice, renderDay, renderHome, renderWords, notFound } from './views.js';
import { initGloss } from './gloss.js';
import { registerSW, storageSummary } from './offline.js';
import { exportCourseCSV, reviewOn, reviewer, setReview, setReviewer } from './review.js';
import { $, $$, h, store, toast, transition } from './util.js';
import { currentRoute, nextRoute, takeLanding } from './route.js';

const main = document.getElementById('main');
let course;
let syncPreview = () => {};

// The scene page (scene.js with the player, Speak, Check, recording and report) is imported only on a scene route
// (plan step 12), so home parses about half the script. The service worker precaches it for later visits.
let sceneMod = null;
const loadSceneModule = () => import('./scene.js').then((m) => (sceneMod = m));
const leaveScene = () => sceneMod?.leaveScene();

async function route() {
  const hash = location.hash;
  // In-page anchors such as the skip link (#main) are not routes.
  if (hash && !hash.startsWith('#/')) return;
  const [path] = hash.replace(/^#/, '').split('?');
  const my = nextRoute();
  const parts = path.split('/').filter(Boolean);
  for (const a of $$('[data-nav]')) a.toggleAttribute('aria-current', false);
  const nav = (n) => $(`[data-nav="${n}"]`)?.setAttribute('aria-current', 'page');
  // Fetch the lesson first, outside the view transition, so the animation only wraps a quick DOM swap
  // and a slow network can't hold up the next navigation.
  const lessonId = parts[0] === 'day' ? parts[1] : parts[0] === 'scene' ? parts[1]?.replace(/s\d+$/, '') : null;
  let sceneView = null;
  if (lessonId) {
    if (parts[0] === 'scene') leaveScene();
    main.setAttribute('aria-busy', 'true');
    [, sceneView] = await Promise.all([loadLesson(lessonId).catch(() => {}),
      parts[0] === 'scene' ? loadSceneModule().catch(() => null) : null]);
    main.removeAttribute('aria-busy');
    if (my !== currentRoute()) return;
  }
  const render = async () => {
    if (parts[0] !== 'scene') leaveScene();
    syncPreview(!parts.length);
    if (!parts.length) { nav('home'); renderHome(main, course); document.title = 'Bolchaal Hindi: spoken Hindi for travellers'; }
    else if (parts[0] === 'day' && parts[1]) { nav('home'); await renderDay(main, course, parts[1]); document.title = `Day ${parseInt(parts[1].slice(1), 10) || ''}: Bolchaal Hindi`; }
    // a browser remembers a failed module import for the life of the page, so only a reload can fetch it again
    else if (parts[0] === 'scene' && parts[1] && !sceneView) { nav('home'); loadFailed(main, () => location.reload()); }
    else if (parts[0] === 'scene' && parts[1]) { nav('home'); await sceneView.renderScene(main, course, parts[1]); document.title = `${$('#scene-title')?.textContent || 'Scene'}: Bolchaal Hindi`; }
    else if (parts[0] === 'words') { nav('words'); await renderWords(main, course, parts[1]); document.title = 'Words: Bolchaal Hindi'; }
    else notFound(main);
  };
  const land = takeLanding();
  await transition(render);
  if (my !== currentRoute()) return;
  window.scrollTo(0, 0);
  const t = main.querySelector('h1') || main;
  if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
  // "Start day 1" lands play-ready: Play takes focus as soon as the audio can play (prefetched on home, so usually at once)
  const play = land === 'play' && parts[0] === 'scene' ? main.querySelector('.play') : null;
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
  $('#open-settings').addEventListener('click', async () => {
    sync();
    $('#voice-list').replaceChildren(...Object.values(course.voices).filter((v, i, a) => a.findIndex((x) => x.label === v.label) === i)
      .map((v) => h('li', {}, `${v.label} (${v.gender === 'm' ? 'male' : 'female'} voice): ${v.licence}${v.commercial ? '' : '. Not licensed for commercial use: demo only.'}`)));
    const s = await storageSummary();
    if (s) $('#storage-info').textContent = s;
    dlg.showModal();
  });
}

function banners() {
  if (course.preview) {
    const b = $('#preview-banner');
    let opened = false; // opened with the Preview control during this visit
    const show = (on) => { b.hidden = !on; chip.setAttribute('aria-expanded', String(on)); };
    const chip = h('button.preview-chip', { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'preview-banner', onclick: () => {
      opened = b.hidden; show(opened); store.set('previewSeen', !opened);
    } }, 'Preview');
    $('#top .bar-nav').before(chip);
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
        h('div.seg.mini', { role: 'group', 'aria-label': 'Learner version to review' }, vbtn('m', 'Man learner'), vbtn('f', 'Woman learner')),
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
  addEventListener('hashchange', route);
  route();
  registerSW();
}

boot();
