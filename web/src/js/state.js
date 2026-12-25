// Settings and progress, kept in this browser only.
import { store } from './util.js';

const DEFAULTS = { variant: 'm', script: 'both', english: true, listenFirst: false, theme: 'system', speed: 1, hidePictures: false };

/** The three speeds of the course. A speed saved by an earlier version (0.6, 0.8, 1.2) still plays; the key moves on from it. */
export const SPEEDS = [1, 0.85, 0.7];
/** The next speed on the speed key: the nearest slower one, then back to normal */
export const nextSpeed = (cur) => SPEEDS.find((s) => s < cur - 0.001) ?? SPEEDS[0];

export const settings = { ...DEFAULTS };
for (const [k, v] of Object.entries(store.map('settings'))) if (typeof v === typeof DEFAULTS[k]) settings[k] = v;
if (!(settings.speed >= 0.5 && settings.speed <= 1.5)) settings.speed = 1;
if (!'mf'.includes(settings.variant) || settings.variant.length !== 1) settings.variant = 'm';
if (!['both', 'roman', 'hindi'].includes(settings.script)) settings.script = 'both';
const listeners = new Set();

export function setSetting(key, value) {
  if (settings[key] === value) return;
  settings[key] = value;
  store.set('settings', settings);
  applySettings();
  for (const fn of listeners) fn(key, value);
}
export function onSettings(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function applySettings() {
  const root = document.documentElement;
  if (settings.theme === 'system') root.removeAttribute('data-theme'); else root.dataset.theme = settings.theme;
  document.body.dataset.script = settings.script;
  document.body.dataset.english = String(settings.english);
  document.body.dataset.pictures = picturesHidden() ? 'off' : 'on';
}

/** Decorative scene pictures are off when the learner hid them or the browser asks to save data */
export function picturesHidden() {
  return settings.hidePictures || !!navigator.connection?.saveData;
}

// progress: { [sceneId]: { heard: true, spoke: true, best: 4, total: 5 } }
export const progress = Object.fromEntries(Object.entries(store.map('progress')).filter(([, p]) => p && typeof p === 'object'));
export function markScene(sceneId, patch) {
  const isNew = patch.heard && !progress[sceneId]?.heard;
  progress[sceneId] = { ...(progress[sceneId] || {}), ...patch };
  store.set('progress', progress);
  if (isNew) { // the passport (js/course.js) dates its stamps: { [sceneId]: 'YYYY-MM-DD' }, the learner's own calendar day
    const now = new Date(), at = store.map('heardOn');
    at[sceneId] = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    store.set('heardOn', at);
  }
}
/** The date a day was completed ('YYYY-MM-DD'): that of its last scene. Null if not complete, or heard before dates were kept. */
export function stampDate(day) {
  if (dayProgress(day).state !== 'done') return null;
  const at = store.map('heardOn');
  return day.scenes.map((s) => at[s.id]).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort().at(-1) || null;
}
export function dayProgress(day) {
  const ids = day.scenes.map((s) => s.id);
  const heard = ids.filter((id) => progress[id]?.heard).length;
  return { heard, total: ids.length, state: heard === 0 ? 'new' : heard === ids.length ? 'done' : 'started' };
}

// word status: { [hindiWord]: 'known' | 'learning' }
export const words = store.map('words');
export function setWord(hi, status) {
  if (words[hi] === status) delete words[hi]; else words[hi] = status;
  store.set('words', words);
}

export function lastPlace() { const p = store.map('last'); return typeof p.scene === 'string' ? p : null; }
export function setLastPlace(place) { store.set('last', place); }
