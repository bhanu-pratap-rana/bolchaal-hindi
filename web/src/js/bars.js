// Voice bars: how loud a recording is over time, read once from the file the app plays anyway, and drawn as bars.
// Nothing here plays or records sound: js/player.js and js/record.js do that. A browser that cannot decode gets null,
// and callers fall back to murmur() so the bars still move with the voice.
import { clamp } from './physics.js';

const HZ = 40; // values per second
const cache = new Map();

/** Loudness of an audio file (path under the site, e.g. 'media/scenes/x.mp3'): { hz, v: Float32Array 0..1 } or null */
export function envelope(url) {
  if (!cache.has(url)) cache.set(url, read(url).catch(() => { cache.delete(url); return null; }));
  return cache.get(url);
}
async function read(url) {
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Ctx) return null;
  const r = await fetch(url);
  if (!r.ok) return null;
  const bytes = await r.arrayBuffer();
  let ctx;
  try { ctx = new Ctx(1, 1, 8000); } catch { ctx = new Ctx(1, 1, 22050); } // 8 kHz is plenty for loudness, and light on memory
  return fromBuffer(await ctx.decodeAudioData(bytes));
}
/** Same shape from an AudioBuffer (a take the learner has just recorded) */
export function fromBuffer(buf) {
  const d = buf.getChannelData(0), step = Math.max(1, Math.round(buf.sampleRate / HZ)), v = new Float32Array(Math.ceil(d.length / step));
  let max = 0;
  for (let i = 0; i < v.length; i++) {
    let s = 0;
    const a = i * step, b = Math.min(d.length, a + step);
    for (let j = a; j < b; j++) s += d[j] * d[j];
    v[i] = Math.sqrt(s / (b - a || 1)); max = Math.max(max, v[i]);
  }
  for (let i = 0; i < v.length; i++) v[i] = max ? Math.sqrt(v[i] / max) : 0; // root: quiet speech stays visible
  return { hz: HZ, v };
}
/** Loudness of a learner's own take (a blob URL from js/record.js); it never leaves the device */
export const takeEnvelope = (blobUrl) => read(blobUrl).catch(() => null);

/** 0..1 at t seconds */
export const levelAt = (env, t) => (env ? env.v[clamp(Math.round(t * env.hz), 0, env.v.length - 1)] || 0 : murmur(t));
/** A made-up but speech-like level, for when the real one is not known */
export const murmur = (t) => 0.34 + 0.3 * Math.abs(Math.sin(t * 9.1)) + 0.14 * Math.sin(t * 23);

/** n bar heights (0..1, the loudest moment in each slice) between two times */
export function peaks(env, from, to, n) {
  return Array.from({ length: n }, (_, i) => {
    if (!env) return 0.25 + 0.5 * murmur(from + (i / n) * (to - from));
    const a = Math.floor((from + (i / n) * (to - from)) * env.hz), b = Math.max(a + 1, Math.floor((from + ((i + 1) / n) * (to - from)) * env.hz));
    let k = 0;
    for (let j = a; j < b; j++) k = Math.max(k, env.v[j] || 0);
    return k;
  });
}

/**
 * Draw bars on a <canvas class="bars">. values: heights 0..1; o: { color (CSS colour or (i, n) => colour), align: 'foot' | 'middle',
 * step (px from bar to bar, 4), width (px, 2.4) }. Without values it draws nothing. Call again after a resize.
 */
export function drawBars(canvas, values, { color = getComputedStyle(canvas).color, align = 'foot', step = 4, width = 2.4 } = {}) {
  const W = canvas.clientWidth, H = canvas.clientHeight, r = Math.min(2, devicePixelRatio || 1);
  if (!W || !H) return;
  if (canvas.width !== Math.round(W * r) || canvas.height !== Math.round(H * r)) { canvas.width = Math.round(W * r); canvas.height = Math.round(H * r); }
  const x = canvas.getContext('2d');
  x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, W, H);
  values.forEach((k, i) => {
    const h = Math.max(2, k * (H - 2));
    x.fillStyle = typeof color === 'function' ? color(i, values.length) : color;
    x.beginPath(); x.roundRect(i * step, align === 'middle' ? (H - h) / 2 : H - h, width, h, width / 2); x.fill();
  });
}
/** How many bars fit across a canvas */
export const barCount = (canvas, step = 4) => Math.max(1, Math.floor(canvas.clientWidth / step));

/** Live level of the learner's microphone (Recorder.stream from js/record.js): { level() 0..1, stop() } */
export function micMeter(stream) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return { level: () => 0, stop() {} };
  const ctx = new Ctx(), an = ctx.createAnalyser();
  an.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(an); // not connected to the speakers
  ctx.resume?.().catch(() => {});
  const data = new Uint8Array(an.fftSize);
  let smooth = 0;
  return {
    level() {
      an.getByteTimeDomainData(data);
      let q = 0;
      for (const b of data) q += ((b - 128) / 128) ** 2;
      smooth += (clamp(Math.sqrt(q / data.length) * 5, 0, 1) - smooth) * 0.5;
      return smooth;
    },
    stop() { ctx.close().catch(() => {}); },
  };
}
