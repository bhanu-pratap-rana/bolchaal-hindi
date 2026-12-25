// Short clips of the course's AI voices for covers, cards, titles and words, played by the same ScenePlayer as the scenes
// (js/player.js, imported the first time someone reaches for a play key). No second audio engine: this only adds
// "one clip at a time", repeat while held, and lighting a hanging phrase (js/line.js) from the real position and loudness.
import { h, toast } from './util.js';
import { svg } from './icons.js';
import { settings } from './state.js';
import { clamp } from './physics.js';
import { holdable, wordTimes } from './line.js';
import { envelope, levelAt } from './bars.js';

const GAP = 420; // ms of quiet between two repeats

/**
 * Repeat for any ScenePlayer: repeater(player) → { play(i, { loop, rate }), loop (get/set), rate(r | null), stop(), active }.
 * Plays exactly line i; while loop is true the line starts again after a short quiet. rate(null) returns to the learner's speed.
 * onEnd(i) after the last time through.
 */
export function repeater(player, { onEnd } = {}) {
  let line = null, again = false, timer = 0;
  const over = () => {
    if (line == null) return;
    if (again) { clearTimeout(timer); timer = setTimeout(() => { if (line != null) player.playLine(line); }, GAP); return; }
    const i = line; line = null; onEnd?.(i);
  };
  player.addEventListener('stopped', over); player.addEventListener('ended', over);
  return {
    play(i, { loop = false, rate = null } = {}) { clearTimeout(timer); line = i; again = loop; this.rate(rate); player.playLine(i); },
    get loop() { return again; }, set loop(on) { again = on; if (!on && line != null && !player.playing) { clearTimeout(timer); over(); } },
    rate(r) { player.setRate(r ?? settings.speed); },
    stop() { clearTimeout(timer); again = false; line = null; if (player.playing) player.pause(); },
    get active() { return line; },
    destroy() { this.stop(); player.removeEventListener('stopped', over); player.removeEventListener('ended', over); },
  };
}

let mod = null, player = null, rep = null, src = '', cur = null, token = 0;
/** Fetch the audio engine early (pointerenter, focus): the first tap then starts the sound without a wait */
export const warm = () => (mod ||= import('./player.js').catch((e) => { mod = null; throw e; }));

function finish(done) {
  const c = cur;
  if (!c) return;
  cur = null;
  c.line?.hush();
  c.key?.classList.remove('on', 'busy'); c.key?.style.removeProperty('--prog'); c.key?.setAttribute('aria-pressed', 'false');
  c.onStop?.(done); if (done) c.onEnd?.();
}
function setup(P) {
  player = new P.ScenePlayer();
  rep = repeater(player, { onEnd: () => finish(true) });
  player.addEventListener('progress', ({ detail: { t } }) => {
    if (!cur || !player.playing) return;
    const [a, b] = cur.span, p = clamp((t - a) / (b - a || 1), 0, 1), k = levelAt(cur.env, t);
    cur.line?.at(t, k); cur.key?.style.setProperty('--prog', p.toFixed(3)); cur.onTick?.(t, p, k);
  });
  player.addEventListener('state', () => { if (cur && player.playing) cur.key?.classList.remove('busy'); });
  // a file that cannot load also rejects play(); that is the error below, not a browser waiting for a tap
  player.addEventListener('blocked', ({ detail }) => { if (detail?.name !== 'NotAllowedError') return; finish(false); toast('Tap play to start the audio'); });
  player.addEventListener('error', () => { src = ''; finish(false); fail(); });
}
const fail = () => toast('Couldn\'t play this line. Check your connection.');
let own = false;
document.addEventListener('bch:solo', () => { if (!own) voice.stop(); }); // a glossary word or a scene starts: one voice at a time

export const voice = {
  /** What is playing now: { clip, key, line, ... } or null */
  get now() { return cur; },
  /**
   * clip: { src ('scenes/…mp3' as in lesson.scenes[].variants[v].audio), cues, i (line index), hi, words? }
   *       or { src } for a whole file (a glossary word).
   * o: { line (HangingLine to light), key (button that shows progress), loop, rate, onTick(t, p, level), onEnd, onStop(done) }
   */
  async play(clip, o = {}) {
    const my = ++token;
    rep?.stop(); finish(false);
    own = true; document.dispatchEvent(new Event('bch:solo')); own = false;
    const span = clip.cues ? clip.cues[clip.i || 0] : [0, 30];
    cur = { clip, span, env: null, loop: false, ...o };
    const me = cur;
    me.key?.classList.add('on', 'busy'); me.key?.setAttribute('aria-pressed', 'true');
    let P;
    try { P = await warm(); } catch { if (my === token) { finish(false); fail(); } return; }
    if (my !== token) return;
    if (!player) setup(P);
    const times = () => { if (me.line && clip.hi) me.line.setTimes(wordTimes(clip.hi, span, { words: clip.words, env: me.env })); };
    times();
    const url = `media/${clip.src}`;
    if (src !== url) { src = url; player.load(url, clip.cues || [[0, 30]], { at: span[0] }); }
    rep.play(clip.i || 0, { loop: me.loop, rate: me.rate });
    if (!navigator.connection?.saveData && clip.cues) envelope(url).then((env) => { if (cur === me) { me.env = env; times(); } });
  },
  stop() { token++; rep?.stop(); finish(false); },
  set loop(on) { if (cur) cur.loop = on; if (rep) rep.loop = on; },
  /** null: back to the learner's own speed */
  rate(r) { if (cur) cur.rate = r; rep?.rate(r); },
};

/** The driver js/line.js holdable() asks for, for a clip that may change (clip is a function) */
export const clipDriver = (clip, o = {}) => ({ play: ({ loop }) => voice.play(clip(), { ...o, loop }), loop: (on) => { voice.loop = on; }, rate: (r) => voice.rate(r) });

/**
 * A round play key: a tap plays or stops, keeping it down repeats. label: what it plays, in English or Roman.
 * start(o) is called with { key, loop } and usually is (o) => voice.play(clip(), { line, ...o }).
 * cls: 'sm' (52 px), '' (64 px) or 'xl' (76 px).
 */
export function playKey(label, start, cls = '') {
  const key = h('button', { type: 'button', class: `key ${cls}`.trim(), 'aria-label': label, 'aria-pressed': 'false', onpointerenter: () => { warm().catch(() => {}); }, onfocus: () => { warm().catch(() => {}); } },
    h('i.ring', { 'aria-hidden': 'true' }), svg('play'), svg('stop'));
  let long = false, timer = 0;
  const down = () => { long = false; clearTimeout(timer); timer = setTimeout(() => { long = true; if (voice.now?.key === key) voice.loop = true; else start({ key, loop: true }); }, 380); };
  const up = () => { clearTimeout(timer); if (long) voice.loop = false; };
  key.addEventListener('pointerdown', (e) => { if (!e.button) down(); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) key.addEventListener(t, up);
  key.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) down(); });
  key.addEventListener('keyup', up);
  key.addEventListener('contextmenu', (e) => e.preventDefault());
  key.addEventListener('click', (e) => { e.stopPropagation(); if (long) { long = false; return; } if (voice.now?.key === key) voice.stop(); else start({ key, loop: false }); });
  return key;
}

/**
 * The keys that do what holding and pulling do: "Repeat" (stays on until pressed again) and "Slow".
 * driver as in holdable(); state changes are the buttons' own aria-pressed, so nothing else needs announcing.
 */
export function holdKeys(driver, { onRate } = {}) {
  const toggle = (icon, label, name, on) => {
    const b = h('button.tool', { type: 'button', 'aria-pressed': 'false', 'aria-label': name, onclick: () => { const x = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(x)); on(x); } }, svg(icon), h('span', { 'aria-hidden': 'true' }, label));
    return b;
  };
  let slow = null;
  const repeat = toggle('repeat', 'Repeat', 'Repeat this line', (x) => { if (x) { driver.play({ loop: true }); driver.rate(slow); } else driver.loop(false); });
  const slower = toggle('slow', 'Slow', 'Slow down', (x) => { slow = x ? 0.7 : null; driver.rate(slow); onRate?.(slow); });
  return [repeat, slower];
}

/** hang() + gestures + play key for one clip: returns { line, key, driver }. clip: () => clip, text: { hi, roman, en } */
export function phrase(line, clip, { label, cls, onRate, onHold } = {}) {
  let key = null;
  const driver = { play: ({ loop }) => voice.play(clip(), { line, key, loop }), loop: (on) => { voice.loop = on; }, rate: (r) => voice.rate(r) };
  holdable(line, driver, { onRate, onHold });
  key = playKey(label || `Play: ${line.text.en}`, (o) => voice.play(clip(), { line, ...o }), cls);
  return { line, key, driver };
}
