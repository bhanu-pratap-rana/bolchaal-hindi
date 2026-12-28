// The people behind the course. The photographs were given by the team (see docs/LICENCES.md).
import { h } from '../js/util.js';
import { creditLine, loadCredits } from '../js/photo.js';
import { icon } from './icon.js';

const TEAM = [
  { name: 'Prof. Dhanji Prasad', photo: 'dhanji', hue: 0, role: 'Project Coordinator', did: 'The idea and direction of Bolchaal Hindi' },
  { name: 'Dr. Akash Bhadauria', photo: 'akash', hue: 2, role: 'Content Development', did: 'The conversations and words of the lessons' },
  { name: 'Bhanu Pratap Rana', photo: 'bhanu', hue: 1, role: 'Web App Development', did: 'The design and making of this web app' },
];
export const team = () => h('section.team', { 'aria-labelledby': 'team' }, h('h2#team', {}, 'The team'), h('p.sub', {}, 'The people who made Bolchaal Hindi'),
  h('ul', {}, TEAM.map((p) => h('li', { 'data-lit': true, 'data-hue': p.hue }, h('img.mark', { src: `img/team/${p.photo}.webp`, alt: '', width: 96, height: 96, decoding: 'async' }), h('b', {}, p.name), h('span.role', {}, p.role), h('p', {}, p.did)))));

const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
const fold = (name, ...kids) => h('details.credits', {}, h('summary', {}, name, icon('next')), ...kids);

export async function aboutPage({ course }) {
  const photos = await loadCredits().catch(() => []);
  return { title: 'About', el: h('div.page.about-page', {}, h('h1', { tabindex: '-1' }, 'About Bolchaal Hindi'),
    h('p.sub', {}, 'A course of spoken Hindi for visitors and students in India: 20 days of conversations you watch, speak and check.'),
    course.preview ? h('p.sub', {}, 'This is a preview. The lessons are still being checked by teachers.') : null, team(),
    h('h2', {}, 'How it is made'),
    fold('Voices and videos', h('p', {}, 'All voices and videos are made with AI. The people and places in the videos are not real.'),
      h('p', {}, 'The voices are made with ', out('https://huggingface.co/maya-research/maya2-native', 'Maya 2 Native'), ' by Maya Research (', out('https://www.apache.org/licenses/LICENSE-2.0', 'Apache-2.0'), '), which uses the ', out('https://huggingface.co/kyutai/mimi', 'Mimi'), ' audio codec by Kyutai (', out('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'), ').'),
      h('p', {}, 'The restaurant video is made with Z-Image-Turbo and Wan 2.2 (Apache-2.0). The auto-rickshaw is a 3D animation made for this course.')),
    photos.length ? fold('Photographs', h('ul', {}, photos.map((c) => h('li', {}, creditLine(c))))) : null,
    fold('Your recordings and progress', h('p', {}, 'Your voice recordings are never sent anywhere. Your progress is kept only in this browser.'))) };
}
