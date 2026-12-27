// The app: four tabs along the bottom (a rail on a laptop) and one conversation screen without them.
import { h, setTitle, $ } from '../js/util.js';
import { loadCourse } from '../js/data.js';
import { usePhotos } from '../js/photo.js';
import { leaveView, nextRoute, currentRoute } from '../js/route.js';
import { applySettings } from '../js/state.js';
import { loadVideos } from './scene-video.js';
import { icon } from './icon.js';
import { learn, dayPage } from './learn.js';
import { practise } from './practise.js';
import { words, progressPage } from './pages.js';
import { conversation } from './scene.js';
import { aboutPage } from './team.js';
import { followPointer } from './light.js';

const TABS = [['', 'Learn', 'route'], ['practise', 'Practise', 'mic'], ['words', 'Words', 'word'], ['progress', 'Progress', 'bars']];
const main = $('#main'), tabs = $('#tabs');
tabs.append(h('a.brand', { href: '#/', 'aria-label': 'Bolchaal Hindi, home' }, h('img', { src: 'img/badge-s.webp', width: 240, height: 240, alt: '' })),
  ...TABS.map(([id, name, i]) => h('a.tab', { href: `#/${id}`, 'data-tab': id }, icon(i), h('span', {}, name))));

const VIEWS = { '': learn, day: dayPage, practise, words, progress: progressPage, about: aboutPage, scene: conversation };
let first = true;

async function route() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [view, id] = path.split('/');
  const draw = VIEWS[view] || learn, my = nextRoute();
  leaveView();
  const tab = view === 'day' ? '' : view === 'about' ? 'progress' : VIEWS[view] ? view : '';
  document.body.dataset.view = view || 'learn';
  tabs.hidden = view === 'scene';
  for (const a of tabs.querySelectorAll('.tab')) if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  try {
    const [course, videos] = await Promise.all([loadCourse(), loadVideos()]);
    if (my !== currentRoute()) return;
    usePhotos(course.photos);
    const page = await draw({ course, videos, id, query: new URLSearchParams(query) });
    if (my !== currentRoute()) { page.destroy?.(); return; }
    main.replaceChildren(page.el);
    setTitle(page.title);
    page.start?.();
  } catch (e) {
    if (my !== currentRoute()) return;
    console.error(e);
    main.replaceChildren(h('div.page', {}, h('h1', { tabindex: '-1' }, 'This didn\'t load'), h('p', {}, 'Check your connection, then try again.'),
      h('button.btn.main', { type: 'button', onclick: route }, 'Try again')));
  }
  scrollTo(0, 0);
  if (!first) (main.querySelector('h1') || main).focus({ preventScroll: true });
  first = false;
}

applySettings();
followPointer();
addEventListener('hashchange', route);
// offline: only where this app is the front page (build_web.py --front app)
if (document.documentElement.dataset.front) navigator.serviceWorker?.register('sw.js', { scope: './' }).catch((e) => console.warn('service worker', e));
$('.skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
route();
