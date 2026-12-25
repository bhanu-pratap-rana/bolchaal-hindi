// Offline day packs: the service worker caches the app shell and played audio; this module saves a day on request.
// A pack is one day for one learner variant: scene audio, word clips, photos and the lesson JSON, in the cache bch-packs, plus a
// record `packs/<day>-<variant>.json` whose `complete` flag is written last. No flag: not saved, and saving again resumes.
import { lessonFiles } from './data.js';
import { onSettings, settings } from './state.js';
import { announce, h, store, toast } from './util.js';

const PACKS = 'bch-packs';
const PLAYED = 'bch-audio'; // filled by sw.js
const VARIANTS = ['m', 'f'];
export const offlineSupported = 'caches' in window && 'serviceWorker' in navigator;

export async function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  try { await navigator.serviceWorker.register('sw.js', { scope: './' }); } catch (e) { console.warn('service worker', e); }
}

const key = (id, v) => `packs/${id}-${v}.json`;
const json = (x) => new Response(JSON.stringify(x), { headers: { 'Content-Type': 'application/json' } });

let opened;
function openPacks() {
  return (opened ||= (async () => {
    const cache = await caches.open(PACKS);
    // Packs saved before records existed were listed in localStorage and always held both variants
    const old = store.get('packs', null);
    if (old) {
      for (const [day, p] of Object.entries(old)) {
        for (const v of VARIANTS) await cache.put(key(day, v), json({ day, variant: v, version: p.version, files: p.urls, bytes: p.bytes / 2, complete: true }));
      }
      store.remove('packs');
    }
    return cache;
  })().catch((e) => { opened = null; throw e; }));
}

async function record(id, v) {
  try { return await (await (await openPacks()).match(key(id, v)))?.json(); } catch { return undefined; }
}
/** The record of a completely saved pack, or null */
export async function savedPack(id, v) {
  const r = await record(id, v);
  return r?.complete ? r : null;
}
/** Offline with a scene that isn't saved for this learner: the other variant, if the day is saved for that one */
export async function otherSavedVariant(id) {
  const other = settings.variant === 'm' ? 'f' : 'm';
  return !navigator.onLine && !(await savedPack(id, settings.variant)) && (await savedPack(id, other)) ? other : null;
}

// sw.js lets 'reload' through to the network. A download that hangs must end, since others wait for it (see alone); saving again resumes.
const get = (url) => fetch(url, { cache: 'reload', signal: AbortSignal.timeout?.(18e4) });

/** Saves and removals run one at a time, in every tab: two saves would fetch each file twice, and a removal during a save
 *  would leave a "complete" pack with files missing. */
const alone = (fn) => (navigator.locks ? navigator.locks.request(PACKS, fn) : fn());

/** Delete the files no pack record lists any more (days share word clips) */
async function sweep(cache, files) {
  const used = new Set();
  for (const k of await cache.keys()) if (k.url.includes('/packs/')) for (const u of (await (await cache.match(k)).json()).files) used.add(u);
  for (const u of files) if (!used.has(u)) await cache.delete(u);
}

/** Call inside the tap: the browser may only grant persistent storage there. Throws 'space' when the day doesn't fit. */
export function savePack({ id }, v, version, onProgress) {
  navigator.storage?.persist?.().catch(() => {}); // best effort; the answer changes nothing here
  return alone(() => save(id, v, version, onProgress));
}
async function save(id, v, version, onProgress) {
  // The lesson on screen may be an old copy (slow network); storing that under the new version would hide the update
  const r = await get(`data/lessons/${id}.json`);
  if (!r.ok) throw new Error(`${id}.json: ${r.status}`);
  const lesson = await r.json();
  const cache = await openPacks();
  const old = await record(id, v);
  const files = lessonFiles(lesson, v);
  const there = await Promise.all(files.map((u) => cache.match(u)));
  const todo = files.filter((_, i) => !there[i]);
  if (todo.length && lesson.pack) {
    const e = await navigator.storage?.estimate?.().catch(() => null);
    if (e?.quota && e.quota - e.usage < lesson.pack[v] * (todo.length / files.length)) throw new Error('space');
  }
  // keeps the old list too, so files an unfinished update leaves behind are still removed later
  await cache.put(key(id, v), json({ day: id, variant: v, version, files: [...new Set([...files, ...(old?.files || [])])], complete: false }));
  const played = await caches.open(PLAYED);
  let done = files.length - todo.length;
  const next = async () => {
    for (let url = todo.shift(); url; url = todo.shift()) {
      const have = await played.match(url);
      const res = have || await get(url);
      if (!res.ok) { todo.length = 0; throw new Error(`${url}: ${res.status}`); }
      const blob = await res.blob();
      await cache.put(url, new Response(blob, { headers: { 'Content-Type': url.endsWith('.webp') ? 'image/webp' : 'audio/mpeg', 'Content-Length': String(blob.size) } }));
      if (have) await played.delete(url); // moved, not stored twice
      onProgress?.(++done / files.length);
    }
  };
  const lanes = await Promise.allSettled([next(), next(), next(), next()]);
  const failed = lanes.find((x) => x.status === 'rejected');
  if (failed) throw failed.reason;
  await cache.put(`data/lessons/${id}.json`, json(lesson)); // the lesson that matches this audio
  await cache.put(key(id, v), json({ day: id, variant: v, version, files, bytes: lesson.pack?.[v], complete: true, at: Date.now() }));
  // an update leaves files behind that nothing uses any more
  await sweep(cache, (old?.files || []).filter((u) => /^(media|photos)\//.test(u)));
}

/** Remove a day: both variants */
export const removePack = (id) => alone(async () => {
  const cache = await openPacks();
  const files = [`data/lessons/${id}.json`];
  for (const v of VARIANTS) {
    files.push(...((await record(id, v))?.files || []));
    await cache.delete(key(id, v));
  }
  await sweep(cache, files);
});

export async function storageSummary() {
  const days = new Set();
  try {
    const cache = await openPacks();
    for (const k of await cache.keys()) {
      const r = k.url.includes('/packs/') ? await (await cache.match(k)).json() : null;
      if (r?.complete) days.add(r.day);
    }
  } catch { /* no storage */ }
  if (!days.size) return 'Nothing saved yet. Open a day and choose "Save for offline".';
  let est = '';
  try {
    const e = await navigator.storage?.estimate?.();
    if (e?.usage) est = ` About ${(e.usage / 1e6).toFixed(1)} MB is stored for this site.`;
  } catch { /* unsupported */ }
  return `${days.size} day${days.size > 1 ? 's' : ''} saved for offline use.${est} Browsers can clear saved data for sites you haven't opened in a while.`;
}

/** The day page's save button and the hint beside it, for the current learner variant */
export function saveControl(lesson, version) {
  if (!offlineSupported) return [];
  const hint = h('span.hint#save-hint');
  let pack = null, busy = false;
  const btn = h('button.btn', { type: 'button', 'aria-describedby': 'save-hint', onclick: async () => {
    const v = settings.variant;
    const remove = pack?.version === version;
    busy = btn.disabled = true;
    let problem = '';
    try {
      if (remove) { await removePack(lesson.id); toast('Offline copy removed'); } else {
        await savePack(lesson, v, version, (f) => { hint.textContent = `Saving… ${Math.round(f * 100)}%`; });
        toast(`Day ${lesson.day} saved for offline`); announce(`Day ${lesson.day} saved for offline use`);
      }
    } catch (e) {
      const full = e.message === 'space' || e.name === 'QuotaExceededError';
      problem = full ? 'Not enough space on this device to save this day.' : 'Couldn\'t save. Check your connection and try again.';
    }
    busy = btn.disabled = false;
    await paint();
    if (problem) hint.textContent = problem;
  } }, 'Save for offline');
  const paint = async () => {
    const v = settings.variant;
    const p = await savedPack(lesson.id, v);
    if (busy || v !== settings.variant) return;
    pack = p;
    const stale = p && p.version !== version;
    const size = lesson.pack ? `About ${(lesson.pack[v] / 1e6).toFixed(1)} MB` : '';
    btn.textContent = stale ? 'Update offline copy' : p ? 'Remove offline copy' : 'Save for offline';
    hint.textContent = stale ? 'The lessons have changed since you saved this day.' : p ? 'Saved on this device.' : size;
  };
  paint();
  const off = onSettings((k) => { if (!btn.isConnected) off(); else if (k === 'variant') paint(); });
  return [btn, hint];
}
