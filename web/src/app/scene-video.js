// The moving picture of the person the learner talks to. It follows the sound and never leads it: the audio plays the lesson
// whether or not a video loads. Two kinds of sets:
//   loops   'talk' while they speak, 'listen' while they wait, both starting and ending on the still
//   lines   one clip per spoken line, with the mouth made for that line, kept in step with the audio; 'listen' in between
// Always muted and hidden from screen readers. Reduced motion, Save-Data or hidden pictures: the still only, no video request.
import { h } from '../js/util.js';
import { picturesHidden } from '../js/state.js';

let index;
/** data/video.json: { sets: { id: { still, listen, talk?, focus?, label } }, scenes: { scene: { role: set } }, lines: { 'scene-v': { line: file } } } */
export const loadVideos = () => (index ||= fetch('data/video.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));

/** The set for one role in one scene, or null */
export function setFor(videos, scene, role) {
  const id = videos.scenes?.[scene]?.[role];
  return id ? { id, ...videos.sets[id] } : null;
}
/** The first set of a scene, for its picture in lists */
export const sceneSet = (videos, scene) => { const m = videos.scenes?.[scene]; return m ? videos.sets[Object.values(m)[0]] : null; };

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || picturesHidden();

export class SceneVideo {
  /** set: from setFor(); lines: { [line index]: file } or undefined */
  constructor(set, lines) {
    this.set = set; this.lines = lines || {};
    this.off = still();
    this.pool = new Map(); // file -> <video>
    this.now = null; this.want = null; this.frozen = false;
    this.el = h('div.video', { 'aria-hidden': 'true', style: { '--focus': set.focus || '50% 30%' } }, h('img', { src: set.still, alt: '', decoding: 'async', fetchpriority: 'high' }));
    if (!this.off) this.get(set.listen, true);
  }

  get(file, loop) {
    if (this.pool.has(file)) return this.pool.get(file);
    const v = h('video', { playsinline: true, preload: 'auto', tabindex: '-1', disablepictureinpicture: true });
    v.muted = true; v.loop = loop; v.src = file; v.ok = true;
    v.addEventListener('error', () => { v.ok = false; if (this.now === v) this.rest(); });
    // shown only once a frame is really moving, so there is never a black flash
    v.addEventListener('playing', () => { if (this.want === v) this.reveal(v); });
    this.pool.set(file, v);
    this.el.append(v);
    return v;
  }
  reveal(v) {
    this.now = v;
    for (const o of this.pool.values()) { o.classList.toggle('on', o === v); if (o !== v) clearTimeout(o.t), o.t = setTimeout(() => { if (this.want !== o) o.pause(); }, 260); }
  }

  /**
   * talking: their voice is being heard now; line: its index; at: seconds into the line; rate: speed of the sound; next: their next line
   */
  show({ talking, line, at = 0, rate = 1, next }) {
    if (this.off) return;
    const file = talking ? this.lines[line] || this.set.talk : null;
    const timed = !!(talking && this.lines[line]);
    const v = this.get(file || this.set.listen, !timed);
    if (this.lines[next]) this.get(this.lines[next], false);
    v.playbackRate = timed ? rate : 1;
    if (timed && v.readyState >= 1 && Math.abs(v.currentTime - at) > 0.12 && at < v.duration - 0.05) v.currentTime = at;
    if (this.want !== v) {
      this.want = v;
      clearTimeout(v.t);
      if (!timed) v.currentTime = 0;
    }
    if (!this.frozen && v.paused && v.ok && !(timed && v.ended)) v.play().catch(() => {}); // blocked autoplay leaves the still
  }
  /** Only the learner's own Pause holds the picture */
  freeze(on) { this.frozen = on; if (on) for (const v of this.pool.values()) v.pause(); }
  /** The conversation is over: settle on the still */
  rest() {
    this.want = this.now = null;
    for (const v of this.pool.values()) { v.classList.remove('on'); clearTimeout(v.t); v.t = setTimeout(() => { if (!this.want) v.pause(); }, 260); }
  }
  destroy() {
    for (const v of this.pool.values()) { clearTimeout(v.t); v.pause(); v.removeAttribute('src'); v.load(); }
    this.pool.clear(); this.el.remove();
  }
}
