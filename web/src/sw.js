// Service worker. The build replaces __VERSION__ and __SHELL__. Design: docs/redesign-plan.md section 9.
// - App shell: precached per version (bypassing the HTTP cache), served cache-first. Fonts are the exception: the page has just
//   fetched them, so they come from the HTTP cache instead of a second download. A changed font needs a new file name.
// - Lesson JSON and course.json: network first, so a redeploy is picked up at once; one retry, and the cached copy after 3 s.
// - Audio: from a cache (offline day packs, played audio) first. On a miss the page hears the file while it downloads and the
//   same download fills bch-audio, so nothing waits for the whole file and nothing is fetched twice.
//   File names carry a content hash, so cached audio never goes stale.
// - Photos: not part of the install. From a cache (a saved day, or seen before) first, else the network, and then kept in
//   bch-runtime. js/photo.js falls back to the small file, then to a flat colour, when neither is there.
// Old shell and runtime caches are deleted when a new version activates (a shell that an open tab still runs on, at the next
// update after that); bch-packs and bch-audio are kept.
const VERSION = '__VERSION__';
const SHELL = `bch-shell-${VERSION}`;
const RUNTIME = `bch-runtime-${VERSION}`;
const PACKS = 'bch-packs'; // written by js/offline.js
const AUDIO = 'bch-audio';
const SHELL_FILES = __SHELL__;
const DATA_WAIT = 3000;        // ms before a cached lesson is shown instead of waiting for the network
const RETRY_WAIT = 400;        // ms before the one retry
const STALL_WAIT = 10000;      // ms of silence before an audio download is given up and opened again
const AUDIO_CAP = 12e6;        // bytes of played audio to keep; the oldest files leave first
const SEEK_WAIT = 128 * 1024;  // a seek at most this far past what has arrived waits for it; further ahead asks the network

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL)
    .then((c) => c.addAll(['./', ...SHELL_FILES].map((u) => new Request(u, { cache: u.endsWith('.woff2') ? 'default' : 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    old = olderTabs(); // also for requests that arrive before this is done
    const names = await caches.keys(), tabs = await old, keep = Object.values(tabs);
    if (keep.length) await (await caches.open(TABS)).put('tabs', new Response(JSON.stringify(tabs))); else await caches.delete(TABS);
    for (const k of names) {
      if ((k.startsWith('bch-shell-') && k !== SHELL && !keep.includes(k)) || (k.startsWith('bch-runtime') && k !== RUNTIME)) await caches.delete(k);
    }
    await self.clients.claim();
    await tidy();
    // A page of the earlier site loads the app that has replaced it, once. Not awaited: the page's request waits for this to end.
    if (SHELL_FILES.includes('app/main.js')) for (const c of await self.clients.matchAll({ type: 'window' })) {
      const was = tabs[c.id];
      if (was && !c.url.includes('/classic.html') && !await caches.match('app/main.js', { cacheName: was })) c.navigate('./').catch(() => {});
    }
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const path = url.pathname;
  // js/offline.js saves a pack with cache: 'reload': straight to the network, no cached lesson and no second copy in bch-audio
  if (req.cache === 'reload' && /\/(media|data|photos)\//.test(path)) return;
  if (path.includes('/media/')) { e.respondWith(media(e, url.origin + path)); return; }
  if (path.includes('/data/')) { e.respondWith(networkFirst(e)); return; }
  if (path.includes('/photos/')) { e.respondWith(photo(e)); return; }
  if (req.mode === 'navigate' && path.endsWith('/classic.html')) return; // the earlier site, kept for reviewers, is not stored
  if (req.mode === 'navigate') { fresh.add(e.resultingClientId); e.respondWith(caches.match('./', { cacheName: SHELL }).then((r) => r || fetch(req))); return; }
  e.respondWith((async () => {
    const shell = !fresh.has(e.clientId) && (await oldTabs())[e.clientId];
    return (shell && await caches.match(req, { ignoreSearch: true, cacheName: shell })) || await caches.match(req, { ignoreSearch: true, cacheName: SHELL }) || await caches.match(req, { ignoreSearch: true }) || fetch(req);
  })());
});

// Tabs that still run an older version keep that version's files until they are closed or load a page again: a new module among
// old ones would break them. { client id: shell cache }, kept in bch-tabs and read once each time the worker starts.
const TABS = 'bch-tabs';
const fresh = new Set(); // pages this worker has answered itself
let old = null;
const savedTabs = () => caches.match('tabs', { cacheName: TABS }).then((r) => (r ? r.json() : {})).catch(() => ({}));
// Chromium sends requests to a worker that is still activating, so the first of them may have to work the list out
const oldTabs = () => (old ||= self.serviceWorker?.state === 'activating' ? olderTabs() : savedTabs());
async function olderTabs() {
  const names = await caches.keys(), last = names.filter((k) => k.startsWith('bch-shell-') && k !== SHELL).at(-1);
  if (!last) return {};
  const was = await savedTabs(), open = (await self.clients.matchAll({ type: 'window' })).filter((c) => !fresh.has(c.id));
  return Object.fromEntries(open.map((c) => [c.id, names.includes(was[c.id]) ? was[c.id] : last]));
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** fetch with one retry after a network error or a 5xx answer. Throws, or returns the last answer. */
async function fetchRetry(req, init, get = fetch) {
  try {
    const res = await get(req, init);
    if (res.status < 500) return res;
  } catch (err) {
    if (!navigator.onLine) throw err;
  }
  await sleep(RETRY_WAIT);
  return get(req, init);
}

/** fetch that gives up when no answer has begun after STALL_WAIT. The body is not limited: see read(). */
async function fetchSoon(req, init) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), STALL_WAIT);
  try { return await fetch(req, { ...init, signal: ac.signal }); } finally { clearTimeout(t); }
}

/** One part of a file straight from the network. Rebuilt, because Chromium stops an audio element that gets some parts from
 *  the network and some from a worker (js/player.js avoids that with crossOrigin; a page of an older version does not). */
async function part(req) {
  const res = await fetch(req);
  return res.status === 206 ? new Response(res.body, { status: 206, headers: res.headers }) : res;
}

// ---------- lesson data ----------
async function networkFirst(e) {
  const req = e.request;
  const net = (async () => {
    const res = await fetchRetry(req, { cache: 'no-cache' });
    if (res.ok) {
      await res.clone().arrayBuffer(); // the whole body counts towards the time limit, not just the headers
      try { await (await caches.open(RUNTIME)).put(req, res.clone()); } catch { /* storage full or blocked: still answer */ }
    }
    return res;
  })();
  e.waitUntil(net.catch(() => {})); // a late answer still refreshes the cache
  // A saved day comes first: its lesson matches the audio saved with it
  const saved = (name) => caches.match(req, { ignoreSearch: true, cacheName: name });
  const copy = (await saved(PACKS)) || (await saved(RUNTIME)) || (await caches.match(req, { ignoreSearch: true }));
  if (!copy) return net.catch(() => Response.error());
  const res = await Promise.race([net.catch(() => null), sleep(DATA_WAIT)]);
  return res && res.status < 500 ? res : copy;
}

// ---------- photos ----------
async function photo(e) {
  const req = e.request;
  const hit = await caches.match(req.url).catch(() => null);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(RUNTIME).then((c) => c.put(req.url, copy)).catch(() => {})); }
  return res;
}

// ---------- audio ----------
// One download per file, shared by every request for it. `buf` holds the first `got` bytes; readers take them as they come.
const fills = new Map();

async function media(e, url) {
  const req = e.request;
  let f = fills.get(url), first = false;
  if (!f) {
    const hit = await caches.match(url).catch(() => null);
    if (hit) return fromCache(hit, req);
    f = fills.get(url);
  }
  if (!f) {
    // A request for a later part with no download to join (the page started before this worker did): only that part
    const from = req.headers.has('range') ? Number(/bytes=(\d+)-/.exec(req.headers.get('range'))?.[1] ?? Infinity) : 0;
    if (from > SEEK_WAIT) return part(req);
    f = { url, buf: null, got: 0, size: 0, users: 0, eager: false, reader: null, reading: null, retried: false };
    first = true;
    f.head = connect(f);
    fills.set(url, f);
    // the learner has moved on: files nobody is listening to stop competing for the connection
    for (const o of fills.values()) if (o !== f && !o.users) { o.eager = false; release(o); }
  }
  f.users++; // held while waiting for the headers, then by the stream
  let other;
  try { other = await f.head; } catch { other = null; }
  const r = f.buf && range(req, f.size);
  if (!f.buf || !r || r.start > f.got + SEEK_WAIT) {
    f.users--;
    if (f.buf) { release(f); return r ? part(req) : outside(f.size); }
    // a 404, a failed download or an answer without a length: the browser's own request, unchanged
    if (fills.get(url) === f) fills.delete(url);
    if (first && other && !req.headers.has('range')) return other;
    if (first) other?.body?.cancel().catch(() => {});
    return fetch(req);
  }
  // Under Save-Data the file is read only as fast as the page asks for it
  if (!navigator.connection?.saveData) e.waitUntil(drain(f));
  return answer(stream(f, r.start, r.end), r, f.size, f.type);
}

/** Open (or, after a break, continue) the download. The first call returns the response when it can't be used as audio. */
async function connect(f) {
  if (f.buf) {
    const res = await fetchSoon(f.url, { headers: { Range: `bytes=${f.got}-` } });
    if (res.status !== 206 || !res.headers.get('content-range')?.startsWith(`bytes ${f.got}-`)) throw new Error(`resume ${res.status}`);
    f.reader = res.body.getReader();
    return null;
  }
  const res = await fetchRetry(f.url, {}, fetchSoon);
  const size = Number(res.headers.get('content-length'));
  if (res.status !== 200 || !size || !res.body || res.headers.has('content-encoding')) return res;
  f.type = res.headers.get('content-type') || 'audio/mpeg';
  f.size = size;
  f.buf = new Uint8Array(size);
  f.reader = res.body.getReader();
  return null;
}

/** Read the next chunk; callers that wait at the same time share it */
function more(f) { return (f.reading ||= read(f).finally(() => { f.reading = null; })); }
async function read(f) {
  try {
    if (!f.reader) await connect(f);
    // A connection can stay open and silent (the phone changed networks). Every request for the file waits on this one, even
    // after a reload, so it is dropped here: cancel() ends the read, and the next one continues from there on a new connection.
    const { reader } = f;
    const t = setTimeout(() => reader.cancel().catch(() => {}), STALL_WAIT);
    const { done, value } = await reader.read().finally(() => clearTimeout(t));
    if (done) throw new Error('cut short');
    f.buf.set(value, f.got); // throws if the file is longer than announced
    f.got += value.length;
    f.retried = false;
  } catch (err) {
    f.reader = null;
    if (f.retried) { fills.delete(f.url); throw err; }
    f.retried = true;
    await sleep(RETRY_WAIT);
    return;
  }
  if (f.got === f.size) await keep(f);
}

async function drain(f) {
  f.eager = true;
  try { while (f.eager && f.got < f.size) await more(f); await f.kept; } catch { /* the page's own stream reports it */ }
}

/** Nobody needs more of this file for now: close the connection, keep the bytes. The next request continues from there. */
async function release(f) {
  await f.reading?.catch(() => {});
  if (f.users || f.eager || !f.reader) return;
  const r = f.reader;
  f.reader = null;
  r.cancel().catch(() => {});
}

function stream(f, pos, end) {
  let open = true;
  const leave = () => { if (open) { open = false; f.users--; if (f.got < f.size) release(f); } };
  return new ReadableStream({
    async pull(c) {
      try { while (f.got <= pos) await more(f); } catch (err) { leave(); throw err; }
      if (!open) return;
      const bytes = f.buf.slice(pos, Math.min(f.got, end + 1, pos + 65536));
      c.enqueue(bytes);
      pos += bytes.length;
      if (pos > end) { leave(); c.close(); }
    },
    cancel: leave,
  }, { highWaterMark: 0 });
}

/** The whole file has arrived: store it */
async function keep(f) {
  const res = new Response(f.buf, { headers: { 'Content-Type': f.type, 'Content-Length': String(f.size), 'Accept-Ranges': 'bytes' } });
  try { await (await caches.open(AUDIO)).put(f.url, res); } catch { /* storage full or blocked: it still plays */ }
  fills.delete(f.url);
  f.reader = null;
  f.kept = tidy(f.size);
}

let stored = null; // bytes in bch-audio, counted once per worker start and again before anything is deleted
let tidying = Promise.resolve();
function tidy(added = 0) {
  return (tidying = tidying.then(async () => {
    if (stored != null && (stored += added) <= AUDIO_CAP) return;
    const c = await caches.open(AUDIO);
    const files = [];
    for (const k of await c.keys()) files.push([k, Number((await c.match(k))?.headers.get('content-length')) || 0]);
    stored = files.reduce((n, [, size]) => n + size, 0);
    for (const [k, size] of files) { // keys() is in the order the files were added
      if (stored <= AUDIO_CAP) break;
      await c.delete(k);
      stored -= size;
    }
  }).catch(() => {}));
}

/** The byte range a request asks for, the whole file without one, null when it lies outside the file */
function range(req, size) {
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (!m) return { start: 0, end: size - 1, whole: !req.headers.has('range') };
  const start = m[1] === '' ? Math.max(0, size - Number(m[2] || 0)) : Number(m[1]); // "-N" is the last N bytes
  const end = m[1] !== '' && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start >= size || start > end ? null : { start, end };
}
const outside = (size) => new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
function answer(body, { start, end, whole }, size, type) {
  const headers = { 'Content-Type': type, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' };
  if (!whole) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  return new Response(body, { status: whole ? 200 : 206, headers });
}
async function fromCache(hit, req) {
  const blob = await hit.blob();
  const r = range(req, blob.size);
  return r ? answer(blob.slice(r.start, r.end + 1), r, blob.size, hit.headers.get('content-type') || 'audio/mpeg') : outside(blob.size);
}
