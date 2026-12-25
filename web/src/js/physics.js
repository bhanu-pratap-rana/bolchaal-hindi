// Motion kit: springs, throws, drag and press. Original code, no dependencies. Units: px, seconds, px/s.
// Everything here is interruptible and stops its frame loop when nothing moves. The word tray's falling tiles are in world.js.
// Springs take {z: damping ratio, r: response in s} or {k: stiffness, c: damping}, mass 1.
const H = 1 / 240, TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Reduced motion: live OS setting, or setReduced(true | false | null) for an in-app switch.
const mq = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
let forced = null;
export const reduced = () => forced ?? !!mq?.matches;
export const setReduced = v => { forced = v; };

// One shared rAF loop. It stops when nothing moves.
const live = new Set();
let raf = 0, last = 0;
const frame = t => {
  const dt = last ? clamp((t - last) / 1000, 0, 0.064) : 1 / 60;
  last = t;
  raf = requestAnimationFrame(frame);
  for (const f of live) if (!f(dt)) live.delete(f);
  if (!live.size) { cancelAnimationFrame(raf); raf = last = 0; }
};
export const wake = f => { live.add(f); raf ||= requestAnimationFrame(frame); };

export const coef = ({ z = 1, r = 0.35, k = (TAU / r) ** 2, c = 2 * z * Math.sqrt(k) } = {}) => ({ k, c });

// Interruptible spring. to() at any moment keeps position and velocity.
export function spring(x = 0, onUpdate = () => {}, opt = {}) {
  let v = 0, goal = x, acc = 0, on = false, seen = x, rest, { k, c } = coef(opt);
  const eps = opt.eps ?? 0.005;
  const show = n => { seen = n; onUpdate(n, v); };
  const end = () => { on = false; x = goal; v = 0; show(x); const f = rest; rest = null; f?.(); };
  const tick = dt => {
    if (!on) return false;
    if (reduced()) end();
    else {
      for (acc += dt; acc >= H; acc -= H) { v += (k * (goal - x) - c * v) * H; x += v * H; }
      if (Math.abs(goal - x) < eps && Math.abs(v) < eps * 20) end();
      else show(x + v * acc);
    }
    return on;
  };
  return {
    get value() { return seen; }, get velocity() { return v; }, get target() { return goal; }, get moving() { return on; },
    to(g, o = {}) {
      goal = g; rest = o.onRest;
      if (o.z || o.r || o.k) ({ k, c } = coef(o));
      if (o.v != null) v = o.v;
      if (reduced()) end(); else { if (!on) acc = 0; on = true; wake(tick); }
    },
    set(n, vel = 0) { on = false; rest = null; x = goal = n; v = vel; show(n); },
    stop() { on = false; rest = null; x = goal = seen; v = 0; return x; }
  };
}

// Where a throw would come to rest. d: 0.998 long glide, 0.99 short.
export const project = (v, d = 0.998) => v / 1000 * d / (1 - d);
// Edge resistance, and its inverse so a stretched item can be caught without a jump.
export const rubber = (over, dim, c = 0.55) => Math.sign(over) * dim * (1 - 1 / (Math.abs(over) * c / dim + 1));
export const unrubber = (y, dim, c = 0.55) => { const a = Math.min(Math.abs(y), dim * 0.98); return Math.sign(y) * a * dim / (c * (dim - a)); };

// Least-squares velocity over the last 90 ms; a pause of 60 ms before release means 0.
export function tracker() {
  let s = [];
  return {
    add(p, t) { s.push([t, p]); while (t - s[0][0] > 90) s.shift(); },
    get(now) {
      const n = s.length;
      if (n < 2 || now - s[n - 1][0] > 60) return 0;
      let mt = 0, mp = 0, a = 0, b = 0;
      for (const [t, p] of s) { mt += t / n; mp += p / n; }
      for (const [t, p] of s) { a += (t - mt) * (p - mp); b += (t - mt) ** 2; }
      return b ? clamp(a / b * 1000, -8000, 8000) : 0;
    }
  };
}

// Follow one pointer from pointerdown to release. Returns an unbind function.
export function follow(el, down, move, up) {
  const start = e => {
    if (e.button || !e.isPrimary || down(e) === false) return;
    const ac = new AbortController(), o = { signal: ac.signal };
    const fin = e2 => { if (e2.pointerId === e.pointerId) { ac.abort(); up(e2); } };
    addEventListener('pointermove', m => m.pointerId === e.pointerId && move(m), o);
    addEventListener('pointerup', fin, o);
    addEventListener('pointercancel', fin, o);
  };
  el.addEventListener('pointerdown', start);
  return () => el.removeEventListener('pointerdown', start);
}

/** Shared by every gesture: while a phrase is held, decks and rails under it do not move and the page does not scroll. */
export const hand = { holding: false };
addEventListener('touchmove', e => { if (hand.holding && e.cancelable) e.preventDefault(); }, { passive: false });
/** A short tick from the phone, where there is a motor and the learner has touched the page */
export const buzz = ms => { if (reduced()) return; try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms); } catch { /* no motor */ } };

// Draggable element. o: {axis:'x'|'y'|'xy', bounds:{l,r,t,b}, snap:[{x,y}] | (point, velocity)=>{x,y},
// decel, slop, spring, onMove(x,y,held), onEnd(target,velocity), render(x,y,held)}
export function drag(el, o = {}) {
  const axis = o.axis ?? 'xy', b = o.bounds ?? {}, ax = ['x', 'y'].filter(a => axis.includes(a));
  const lim = { x: [b.l ?? -Infinity, b.r ?? Infinity], y: [b.t ?? -Infinity, b.b ?? Infinity] };
  const dim = a => a === 'x' ? innerWidth : innerHeight;
  const p = { x: 0, y: 0 }, s = {}, raw = {}, from = {};
  let held = false, tr, skip = false;
  const paint = () => {
    o.render ? o.render(p.x, p.y, held) : el.style.transform = `translate3d(${p.x}px,${p.y}px,0)`;
    o.onMove?.(p.x, p.y, held);
  };
  for (const a of ['x', 'y']) s[a] = spring(0, n => { p[a] = n; paint(); }, { eps: 0.05 });
  const soft = (a, n) => { const e = clamp(n, ...lim[a]); return e + rubber(n - e, dim(a)); };
  const hard = (a, n) => { const e = clamp(n, ...lim[a]); return e + unrubber(n - e, dim(a)); };
  const go = (g, v = {}, conf) => {
    const quick = Math.hypot(v.x ?? 0, v.y ?? 0) > 250;
    for (const a of ax) s[a].to(g[a] ?? 0, { ...(conf ?? o.spring ?? { z: quick ? 0.8 : 1, r: 0.4 }), v: v[a] ?? s[a].velocity });
  };
  el.style.touchAction = { x: 'pan-y', y: 'pan-x', xy: 'none' }[axis];
  const drop = v => {
    const end = {}, k = { x: clamp(p.x + project(v.x, o.decel), ...lim.x), y: clamp(p.y + project(v.y, o.decel), ...lim.y) };
    const near = Array.isArray(o.snap) ? o.snap.reduce((m, q) => { const d = Math.hypot((q.x ?? 0) - k.x, (q.y ?? 0) - k.y); return d < m[0] ? [d, q] : m; }, [Infinity, k])[1] : o.snap?.(k, v) ?? k;
    for (const a of ax) end[a] = near[a] ?? 0;
    go(end, v); o.onEnd?.(end, v);
  };
  let flying;
  const off = follow(el, e => {
    skip = false; flying = s.x.moving || s.y.moving; held = flying;
    tr = { x: tracker(), y: tracker() };
    for (const a of ax) { s[a].stop(); raw[a] = hard(a, p[a]); from[a] = e[a]; tr[a].add(p[a], e.timeStamp); }
  }, e => {
    if (!held) {
      if (Math.hypot(...ax.map(a => e[a] - from[a])) < (o.slop ?? 8)) return;
      held = true; for (const a of ax) from[a] = e[a];
    }
    if (!skip) { skip = true; try { el.setPointerCapture(e.pointerId); } catch {} }
    for (const a of ax) { p[a] = soft(a, raw[a] + e[a] - from[a]); s[a].set(p[a]); tr[a].add(p[a], e.timeStamp); }
  }, e => {
    setTimeout(() => { skip = false; }, 50); // the click after a drag may never arrive
    if (!held) return;
    held = false;
    const v = { x: 0, y: 0 };
    if (e.type === 'pointerup') for (const a of ax) v[a] = tr[a].get(e.timeStamp);
    drop(v);
  });
  const mute = e => { if (skip) { e.preventDefault(); e.stopPropagation(); skip = false; } };
  el.addEventListener('click', mute, true);
  return { pos: p, to: go, get held() { return held; }, set: q => ax.forEach(a => s[a].set(q[a] ?? 0)), destroy() { off(); el.removeEventListener('click', mute, true); ax.forEach(a => s[a].stop()); } };
}

// Press: sinks on touch-down, always reaches 70% depth, then rebounds. Sets --p (0..1).
export function press(el, { depth = 4, squash = 0.04 } = {}) {
  let down = false;
  const s = spring(0, n => {
    el.style.setProperty('--p', n.toFixed(3));
    if (!reduced()) { el.style.translate = `0 ${(n * depth).toFixed(2)}px`; el.style.scale = `${1 + n * squash / 2} ${1 - n * squash}`; }
    else el.style.translate = el.style.scale = '';
    if (!down && s.target === 1 && n > 0.7) up();
  });
  const up = () => s.to(0, { z: 0.5, r: 0.28 });
  const on = () => { down = true; s.to(1, { z: 1, r: 0.12 }); };
  const off = () => { if (down) { down = false; if (s.value > 0.7) up(); } };
  const key = f => e => (e.key === ' ' || e.key === 'Enter') && !e.repeat && f();
  const ev = { pointerdown: e => e.button || on(), pointerup: off, pointercancel: off, pointerleave: off, pointerenter: e => e.buttons & 1 && on(), keydown: key(on), keyup: key(off), blur: off };
  for (const n in ev) el.addEventListener(n, ev[n]);
  return () => { for (const n in ev) el.removeEventListener(n, ev[n]); };
}

// The same spring as CSS: {easing:'linear(...)', duration ms}. For one-shot moves nobody can grab.
export function springCSS(opt = {}, points = 48) {
  if (reduced()) return { easing: 'linear', duration: 0 };
  const { k, c } = coef(opt), path = [0];
  let x = 0, v = 0, calm = 0;
  while (calm < 12 && path.length < 960) { v += (k * (1 - x) - c * v) * H; x += v * H; path.push(x); calm = Math.abs(1 - x) < 0.002 ? calm + 1 : 0; }
  const n = path.length - 1;
  const out = Array.from({ length: points + 1 }, (_, i) => i === points ? 1 : +path[Math.round(i * n / points)].toFixed(3));
  return { easing: `linear(${out.join(',')})`, duration: Math.round(n * H * 1000) };
}

/**
 * Every .btn, .key, .tool and [data-press] sinks under the finger, without wiring each one: the spring is attached the
 * first time a control is touched. Called once by app.js.
 */
export function initPress(root = document) {
  const known = new WeakSet();
  const arm = e => {
    const el = e.target.closest?.('.btn, .key, .tool, [data-press]');
    if (!el || known.has(el) || el.disabled) return;
    known.add(el);
    press(el, el.matches('.key') ? { depth: 5, squash: 0.05 } : { depth: 4, squash: 0.03 });
  };
  for (const n of ['pointerdown', 'keydown']) root.addEventListener(n, arm, true); // capture: before the control's own listener
}
