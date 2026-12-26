// The word tray: tiles that fall, stack and can be thrown. Loaded by Check only.
// Boxes stay upright so words stay readable. Three rules keep an answer honest (found by throwing tiles at prototypes A and B):
//  1. the tile in the hand is lifted above the others, so it cannot carry or knock a neighbour out of the tray;
//  2. the tray has a lid for everything that is not in the hand, so only the held tile can ever leave it;
//  3. a quick upward throw counts as leaving, even when the finger lets go while still over the tray. In a tall tray an
//     easy throw would not rise all the way: with `lift` (px/s) a throw that is mostly upward and faster than that counts too.
import { clamp, follow, reduced, tracker, wake } from './physics.js';

/**
 * world({w, h, gravity, bounce, friction, lift, onLift, onTap})
 *   onLift(body, {vx, vy})  the held tile was let go above the tray, or thrown up hard enough to get there.
 *                           Usually: remove(body), fly it to its slot, and add(body) again if it was the wrong word.
 *   onTap(body)             a tap, or Enter/Space on the tile (a native click that was not a drag)
 * Body: {el, x, y (centre), w, h, vx?, vy?}. Returns {bodies, add, remove, resize, wake, awake, destroy}.
 */
export function world({ w, h, gravity = 2400, bounce = 0.25, friction = 0.5, lift = Infinity, onLift, onTap } = {}) {
  const S = 1 / 120, all = [];
  let acc = 0, on = false, still = 0;
  const draw = b => {
    if (b.el) b.el.style.transform = `translate3d(${(b.x - b.w / 2).toFixed(2)}px,${(b.y - b.h / 2 + b.h * b.q / 2).toFixed(2)}px,0) rotate(${b.a.toFixed(4)}rad) scale(${(1 + b.q / 2).toFixed(4)},${(1 - b.q).toFixed(4)})`;
  };
  const hit = (a, b, nx, ny, d) => { // b is null for a wall
    const sum = b ? 2 : 1;
    if (ny > 0) { a.on = 1; if (b) b.on = 1; }
    const rx = (b?.vx ?? 0) - a.vx, ry = (b?.vy ?? 0) - a.vy, vn = rx * nx + ry * ny, mv = Math.max(0, d - 0.2) * 0.6 / sum;
    a.x -= nx * mv; a.y -= ny * mv;
    if (b) { b.x += nx * mv; b.y += ny * mv; }
    if (vn >= 0) return;
    const j = -(1 + (vn < -140 ? bounce : 0)) * vn / sum, mu = a.lean || b?.lean ? 0.05 : friction;
    const t = clamp((rx * ny - ry * nx) / sum, -mu * j, mu * j), ix = nx * j - ny * t, iy = ny * j + nx * t;
    a.vx -= ix; a.vy -= iy;
    if (b) { b.vx += ix; b.vy += iy; }
    if (vn < -140) for (const o of [a, b]) if (o) o.qv = Math.min(3, o.qv - vn * 0.004);
  };
  const pair = (a, b) => {
    if (a.held || b.held) return; // rule 1
    const dx = b.x - a.x, dy = b.y - a.y;
    const ox = (a.w + b.w) / 2 - Math.abs(dx), oy = (a.h + b.h) / 2 - Math.abs(dy);
    if (ox <= 0 || oy <= 0) return;
    if (ox < oy) { hit(a, b, Math.sign(dx) || 1, 0, ox); return; }
    const s = Math.sign(dy) || 1, top = s > 0 ? a : b, low = s > 0 ? b : a;
    top.lo = Math.min(top.lo, low.x - low.w / 2); top.hi = Math.max(top.hi, low.x + low.w / 2);
    hit(a, b, 0, s, oy);
  };
  const step = () => {
    for (const b of all) {
      if (b.held) { b.x = b.tx; b.y = b.ty; b.vx = b.vy = 0; } else {
        b.vy += gravity * S;
        b.lean = b.lo <= b.hi ? b.x > b.hi ? 1 : b.x < b.lo ? -1 : 0 : 0; // centre of mass past the support: slide off
        b.vx += b.lean * gravity * 0.6 * S;
        if (b.on) b.vx *= Math.abs(b.vx) < 20 ? 0.85 : 0.99;
        b.x += b.vx * S; b.y += b.vy * S;
      }
      b.lo = Infinity; b.hi = -Infinity; b.on = 0;
      b.qv += (-500 * b.q - 20 * b.qv) * S; b.q = clamp(b.q + b.qv * S, -0.1, 0.16);
      b.a += (clamp(b.vx * 0.0003 + b.lean * Math.min(0.12, Math.abs(b.vx) * 0.004), -0.2, 0.2) - b.a) * 0.12;
    }
    all.sort((a, b) => b.y - a.y); // solve from the floor up
    for (let n = 0; n < 8; n++) {
      for (const b of all) {
        if (b.held) continue;
        const f = b.y + b.h / 2 - h, r = b.x + b.w / 2 - w, l = b.w / 2 - b.x, t = b.h / 2 - b.y;
        if (f > 0) { b.lo = -Infinity; b.hi = Infinity; hit(b, null, 0, 1, f); }
        if (r > 0) hit(b, null, 1, 0, r);
        if (l > 0) hit(b, null, -1, 0, l);
        if (t <= 0) b.in = true; // dropped in from above: the lid closes once a tile is inside
        else if (b.in) { b.y = b.h / 2; b.vy = Math.max(0, b.vy); } // rule 2
      }
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) pair(all[i], all[j]);
    }
    let calm = true; // asleep once nothing has moved 3 px in 0.4 s (stands in for static friction)
    for (const b of all) if (b.held || Math.hypot(b.x - b.px, b.y - b.py) > 3) { calm = false; b.px = b.x; b.py = b.y; }
    still = calm ? still + S : 0;
    return still < 0.4;
  };
  const settle = () => { still = 0; for (let i = 0; i < 1200 && step(); i++); for (const b of all) b.q = b.qv = b.a = 0; on = false; all.forEach(draw); };
  const tick = dt => {
    if (!on) return false;
    if (reduced()) { settle(); return false; }
    for (acc += dt; on && acc >= S; acc -= S) on = step();
    all.forEach(draw);
    return on;
  };
  const start = () => {
    still = 0;
    if (reduced()) { if (all.some(b => b.held)) { for (const b of all) if (b.held) { b.x = b.tx; b.y = b.ty; } all.forEach(draw); } else settle(); return; }
    if (!on) { on = true; acc = 0; wake(tick); }
  };
  const grip = b => {
    let vx, vy, x0, y0, moved = false;
    const off = follow(b.el, e => {
      b.gx = b.x - e.clientX; b.gy = b.y - e.clientY; b.tx = b.x; b.ty = b.y; x0 = e.clientX; y0 = e.clientY; moved = false;
      vx = tracker(); vy = tracker(); vx.add(e.clientX, e.timeStamp); vy.add(e.clientY, e.timeStamp);
    }, e => {
      if (!moved) {
        if (Math.hypot(e.clientX - x0, e.clientY - y0) < 8) return;
        moved = true; b.held = true; b.el.classList.add('held');
        try { b.el.setPointerCapture(e.pointerId); } catch { /* gone */ }
      }
      b.tx = e.clientX + b.gx; b.ty = e.clientY + b.gy; vx.add(e.clientX, e.timeStamp); vy.add(e.clientY, e.timeStamp); start();
    }, e => {
      if (!b.held) return;
      b.held = false; b.el.classList.remove('held');
      setTimeout(() => { moved = false; }, 60); // the click after a drag may never arrive
      const v = e.type === 'pointerup' ? { vx: vx.get(e.timeStamp), vy: vy.get(e.timeStamp) } : { vx: 0, vy: 0 };
      b.x = b.tx; b.y = b.ty; b.vx = clamp(v.vx, -2400, 2400); b.vy = clamp(v.vy, -2400, 2400);
      const top = b.y - (v.vy < 0 ? v.vy * v.vy / (2 * gravity) : 0); // rule 3: how high the throw would rise
      if (e.type === 'pointerup' && (b.y < 0 || (v.vy < -350 && top < b.h / 2) || (-v.vy > lift && -v.vy > Math.abs(v.vx)))) { onLift?.(b, v); if (!all.includes(b)) return; }
      b.x = clamp(b.x, b.w / 2, w - b.w / 2); b.y = Math.max(b.y, b.h / 2); b.in = true;
      start();
    });
    const click = e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; return; } onTap?.(b); };
    b.el.addEventListener('click', click);
    return () => { off(); b.el.removeEventListener('click', click); };
  };
  const remove = b => { const i = all.indexOf(b); if (i >= 0) { all.splice(i, 1); b.off?.(); b.held = false; start(); } };
  return {
    bodies: all, wake: start, get awake() { return on; }, remove,
    add(b) {
      Object.assign(b, { a: 0, q: 0, qv: 0, lean: 0, lo: 1, hi: 0, px: b.x, py: b.y, held: false, in: false, vx: b.vx ?? 0, vy: b.vy ?? 0 });
      all.push(b);
      if (b.el) b.off = grip(b);
      start();
      return b;
    },
    resize(W, H) { w = W; h = H; start(); },
    destroy() { for (const b of [...all]) { b.off?.(); } all.length = 0; on = false; },
  };
}
