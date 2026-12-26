// Small DOM and storage helpers shared by every view.

/** h('div.cls#id', {attrs}, ...children) */
export function h(tag, attrs = {}, ...kids) {
  const [, name = 'div', rest = ''] = tag.match(/^([a-z0-9-]+)?(.*)$/i) || [];
  const el = document.createElement(name);
  for (const m of rest.matchAll(/([.#])([\w-]+)/g)) {
    if (m[1] === '.') el.classList.add(m[2]); else el.id = m[2];
  }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') { for (const c of String(v).split(/\s+/)) if (c) el.classList.add(c); } // joins the classes in the tag, never replaces them
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// localStorage can be missing or throw (private mode, blocked site data); the app must still work.
const mem = new Map();
export const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem('bch:' + key);
      return raw == null ? (mem.has(key) ? mem.get(key) : fallback) : JSON.parse(raw);
    } catch { return mem.has(key) ? mem.get(key) : fallback; }
  },
  /** An object, or an empty one: saved data of the wrong type must not empty a page */
  map(key) { const v = this.get(key, null); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; },
  set(key, value) {
    mem.set(key, value);
    try { localStorage.setItem('bch:' + key, JSON.stringify(value)); } catch { /* memory only */ }
  },
  clear() {
    mem.clear();
    try { for (const k of Object.keys(localStorage)) if (k.startsWith('bch:')) localStorage.removeItem(k); } catch { /* memory only */ }
  },
  remove(key) {
    mem.delete(key);
    try { localStorage.removeItem('bch:' + key); } catch { /* memory only */ }
  },
};

/** Tab title: "<page>: Bolchaal Hindi" */
export const setTitle = (page) => { document.title = `${page}: Bolchaal Hindi`; };

let statusTimer;
/** Announce through the role="status" region (screen readers) */
export function announce(msg) {
  const el = document.getElementById('status');
  if (!el) return;
  el.textContent = '';
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { el.textContent = msg; }, 30);
}

let toastTimer;
export function toast(msg) {
  let el = document.querySelector('.toast');
  if (!el) { el = h('div.toast', { role: 'status' }); document.body.append(el); }
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

export function fmtTime(s) {
  s = Math.max(0, Math.round(s || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Deterministic PRNG so a scene's practice questions are stable for an attempt */
export function seeded(seed) {
  let x = 2166136261;
  for (const c of String(seed)) x = Math.imul(x ^ c.charCodeAt(0), 16777619);
  return () => {
    x = Math.imul(x ^ (x >>> 15), 2246822507);
    x = Math.imul(x ^ (x >>> 13), 3266489909);
    return ((x ^= x >>> 16) >>> 0) / 4294967296;
  };
}
export function shuffle(arr, rnd) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const SPEAKER_COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)'];
const MARK_SHAPES = ['circle', 'square', 'diamond', 'triangle'];
/** Colour and mark shape for a position in the cast order (learner first). tools/build_web.py hero_entry uses the same order. */
export const castColor = (i) => SPEAKER_COLORS[i % SPEAKER_COLORS.length];
export const castMark = (i) => MARK_SHAPES[i % MARK_SHAPES.length];
function castOrder(lesson) {
  const ids = Object.keys(lesson.roles);
  const learner = ids.find((r) => lesson.roles[r].learner);
  return [learner, ...ids.filter((r) => r !== learner)];
}
export function roleColors(lesson) {
  return Object.fromEntries(castOrder(lesson).map((r, i) => [r, castColor(i)]));
}
/** Mark shape per role, in cast order (learner first), so identity never rests on colour alone */
export function roleMarks(lesson) {
  return Object.fromEntries(castOrder(lesson).map((r, i) => [r, castMark(i)]));
}
/** How the app names a speaker: the learner is "You (<role>)" */
export const speakerName = (role) => (role.learner ? `You (${role.en})` : role.en);
/** The "<voice>, AI voice" label (every voice is labelled AI-generated) */
export const aiVoice = (label) => (label ? `${label}, AI voice` : 'AI voice');
const MARK_PATHS = {
  circle: '<circle cx="8" cy="8" r="6"/>', square: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/>',
  diamond: '<path d="M8 1.5 14.5 8 8 14.5 1.5 8z"/>', triangle: '<path d="M8 2 14.5 13.5H1.5z" stroke-linejoin="round"/>',
};
/** Speaker mark: filled in the speaker colour; the learner's mark is the part colour with an ink outline */
export function markEl(shape, you) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
  s.setAttribute('class', you ? 'mk you' : 'mk');
  s.innerHTML = MARK_PATHS[shape] || MARK_PATHS.circle;
  return s;
}

const styles = {};
/** Load css/<name>.css once and wait for it (the scene's stylesheet comes with the scene) */
export function loadStyle(name) {
  return (styles[name] ||= new Promise((ok, no) => {
    const href = `css/${name}.css`;
    let l = document.querySelector(`link[rel="stylesheet"][href="${href}"]`);
    if (l?.sheet) { ok(); return; }
    if (!l) { l = h('link', { rel: 'stylesheet', href }); document.head.append(l); }
    l.addEventListener('load', ok);
    l.addEventListener('error', () => { l.remove(); delete styles[name]; no(new Error(href)); });
  }));
}

/** The scene's stylesheet stays loaded after a visit but only applies on scenes, so its rules never reach a page */
export function useStyle(name, on) { const l = document.querySelector(`link[rel="stylesheet"][href="css/${name}.css"]`); if (l?.sheet) l.sheet.disabled = !on; }

/** Run a DOM update inside a view transition when supported and motion is allowed. Resolves after the update; after() runs when the picture stands still.
 *  The browser takes no taps while pictures travel, so the first page comes without, and a touch ends the travelling. */
let drawn = false;
export async function transition(update, after) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduce || !drawn) { drawn = true; await update(); after?.(); return; }
  const t = document.startViewTransition(update);
  t.ready.catch(() => {}); // a newer navigation may skip this one
  const cut = () => t.skipTransition();
  addEventListener('pointerdown', cut, true);
  t.finished.catch(() => {}).then(() => { removeEventListener('pointerdown', cut, true); after?.(); });
  try { await t.updateCallbackDone; } catch (e) { console.error(e); }
}

/** The learner has enlarged the text so far that this window holds less than a small phone does: rows wrap and nothing stays fixed */
export const largeText = () => { const k = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16; return k > 1.1 && (innerWidth / k < 375 || innerHeight / k < 580); };
