// Real photographs. The list comes from content/photos.json by way of the build: course.photos has what a page needs to
// draw them (focus point, subject), data/photos.json has the full credits. A box keeps its place and colour when pictures
// are off (Settings, Save-Data) or cannot load.
import { onSettings, picturesHidden } from './state.js';
import { h } from './util.js';

let list = {};
/** Called once by app.js with course.photos */
export const usePhotos = (photos) => { list = photos || {}; };

/** The photo for a scene, day or hero id: 'd07s3' falls back to 'd07' when that scene has no picture of its own */
export function photoId(id) { return list[id] ? id : list[String(id).replace(/s\d+$/, '')] ? String(id).replace(/s\d+$/, '') : null; }
/** What the picture shows, in English, for alt text or a caption */
export const photoSubject = (id) => list[photoId(id)]?.alt || '';

function image(id, { alt = '', sizes = '100vw', eager = false, par = false }) {
  const p = list[id];
  const img = h('img', { src: `photos/${p.s ? `${id}-s` : id}.webp`, sizes, alt, decoding: 'async', draggable: 'false',
    srcset: p.s ? `photos/${id}-s.webp ${p.s}w, photos/${id}.webp ${p.w}w` : null,
    loading: eager ? null : 'lazy', fetchpriority: eager ? 'high' : null, 'data-par': par, style: { objectPosition: p.focus } });
  // offline the large file may be missing while the small one is saved
  img.addEventListener('error', () => { if (img.srcset && p.s) { img.removeAttribute('srcset'); img.src = `photos/${id}-s.webp`; } else img.remove(); });
  return img;
}

const boxes = new WeakMap();
/**
 * photo(id, opt) → <span class="ph" data-photo="id"><img></span>. The box needs a size from CSS; the picture fills it.
 *   opt: alt    '' (default) for decoration; true for the photo's own subject; or your text
 *        sizes  as in <img sizes>, e.g. '(min-width:900px) 50vw, 100vw'. Give the real width: it decides which file is loaded
 *        eager  true for the one picture in the first view
 *        par    drifts inside a rail (js/touch.js)
 *        cls    more classes; 'vt' marks the picture that travels between pages (js/app.js)
 *        tag    'span' | 'a' (with href) …, attrs: more attributes
 */
export function photo(id, { cls = '', tag = 'span', attrs = {}, ...o } = {}) {
  const real = photoId(id);
  const box = h(`${tag}.ph`, { ...attrs, class: `ph ${cls}`.trim(), 'data-photo': id });
  if (!real) return box;
  if (o.alt === true) o.alt = photoSubject(id);
  boxes.set(box, () => image(real, o));
  if (!picturesHidden()) box.append(boxes.get(box)());
  return box;
}
onSettings((k) => {
  if (k !== 'hidePictures') return;
  const off = picturesHidden();
  for (const box of document.querySelectorAll('.ph')) {
    const img = box.querySelector('img');
    if (off) img?.remove(); else if (!img && boxes.has(box)) box.prepend(boxes.get(box)());
  }
});

let credits;
/** Full credits: [{ file, small, subject, title, author, licence, licence_url, source, focus, changes }] */
export const loadCredits = () => (credits ||= fetch('data/photos.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).catch((e) => { credits = null; throw e; }));
/** "Photo credit" link to the entry on the credits page */
export const creditLink = (id, text = 'Photo credit') => { const p = photoId(id); return p ? h('a.credit', { href: `#/credits/${p}` }, text) : null; };
/** One credit as nodes: subject, author, licence (linked), source (linked), changes */
export function creditLine(c) {
  const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  return [h('b', {}, c.subject), h('span', {}, `By ${c.author}. `, out(c.licence_url, c.licence), ', ', out(c.source, 'source'), '. '), h('span', {}, `Changes: ${c.changes}.`)];
}
