// Pieces the pages share: a line that talks with all its keys, the strip of days, and where "Start" leads.
// The lines themselves come from the build (tools/home_lines.py): course.covers and data/home.json.
import { dayProgress, lastPlace, progress, settings } from './state.js';
import { resumeTarget } from './views.js';
import { aiVoice, h, store } from './util.js';
import { hang, holdable } from './line.js';
import { partOf } from './parts.js';
import { photo } from './photo.js';
import { rail } from './touch.js';
import { svg } from './icons.js';
import { holdKeys, playKey, voice } from './voice.js';

/** A line for the chosen learner */
export const words = (x) => (settings.variant === 'f' && x.f ? { ...x, ...x.f } : x);
export const voiceOf = (x) => aiVoice(x.voice[settings.variant]);
export const clipOf = (x) => { const v = settings.variant; return { src: x.audio[v], cues: [x.cue[v]], i: 0, hi: words(x).hi, words: Array.isArray(x.words) ? x.words : x.words?.[v] }; };

let more;
/** data/home.json: { rails, slow, days }; null when it cannot be fetched (the page then does without) */
export const loadLines = () => (more ||= fetch('data/home.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).catch(() => { more = null; return null; }));

/**
 * A hanging line with its voice and every key: talker(host, x, sizes, { cls, onRate }) → { line, keys: [play, repeat, slow], set() }.
 * Hold = Repeat, pull = Slow, tap = Play. set() redraws it for the other learner.
 */
export function talker(host, x, sizes, { cls = '', onRate } = {}) {
  const line = hang(host, words(x), sizes);
  let repeat = null, slow = null;
  const mark = (on) => repeat?.setAttribute('aria-pressed', String(on));
  const own = () => (slow?.getAttribute('aria-pressed') === 'true' ? 0.7 : null);
  const start = (o) => { voice.play(clipOf(x), { line, rate: own(), onStop: () => mark(false), ...o }); mark(!!o.loop); }; // play() first ends what was playing, which clears the mark
  const key = playKey(`Play: ${words(x).en}`, start, cls);
  const driver = { play: ({ loop }) => start({ key, loop }), loop: (on) => { voice.loop = on; mark(on); }, rate: (r) => voice.rate(r ?? own()) };
  holdable(line, driver, { onRate: (r) => onRate?.(r ?? own()) });
  [repeat, slow] = holdKeys(driver, { onRate });
  return { line, keys: [key, repeat, slow], set() { line.set(words(x)); key.setAttribute('aria-label', `Play: ${words(x).en}`); } };
}

/** The opening of day 1 is for the first visit; afterwards Start goes straight to the next scene */
export function startHref(course, day) {
  const p = dayProgress(day);
  if (course.open?.day === day.id && !p.heard && !store.get('setupDone', false)) return '#/start';
  return null;
}

/** The main action of home, course and passport */
export function goOn(course) {
  const { day, scene } = resumeTarget(course, lastPlace());
  return { day, scene, href: startHref(course, day) || `#/scene/${scene.id}`, label: `${Object.values(progress).some((p) => p.heard) ? 'Go on with' : 'Start'} day ${day.day}` };
}

/** The twenty days as a strip to throw, with their photos. at: the day to bring into view and mark; small: the low version */
export function dayStrip(course, { id, title, text, at, small = false, link } = {}) {
  const track = h('div.track', {}, course.days.map((d) => {
    const p = dayProgress(d);
    const a = photo(d.id, { tag: 'a', par: true, sizes: small ? '200px' : '300px', cls: `ticket shade ${partOf(d.day).id}`, attrs: { href: `#/day/${d.id}`, 'data-state': p.state, 'aria-current': small && d === at ? 'page' : null } });
    a.append(h('b.big', {}, h('span.sr-only', {}, 'Day '), d.day), h('span.ticket-t', {}, d.title_en,
      p.state === 'done' ? h('span.ticket-s', {}, svg('check'), 'Finished') : !small && d === at ? h('span.ticket-s', {}, 'Next') : null));
    return a;
  }));
  const box = h('div.rail', {}, track);
  let strip = null;
  const el = h('section.strip', { class: small ? 'small' : '', 'data-bleed': '', 'aria-labelledby': id },
    h('header', {}, h(`h2#${id}.big`, {}, title), text ? h('p', {}, text) : null, h('div.acts', {}, link || null, h('div.steps', {},
      h('button.tool', { type: 'button', 'aria-label': 'Earlier days', onclick: () => strip.step(-1) }, svg('prev')),
      h('button.tool', { type: 'button', 'aria-label': 'Later days', onclick: () => strip.step(1) }, svg('next'))))), box);
  return { el, start() { strip = rail(box); strip.to(Math.max(0, course.days.indexOf(at)), { jump: true }); }, stop() { strip?.destroy(); } };
}
