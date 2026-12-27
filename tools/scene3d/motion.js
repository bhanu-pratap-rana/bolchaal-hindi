// How the driver moves. Every clip starts and ends in the same rest pose, so any clip can follow any other.
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (t, c, w) => { const d = Math.abs(t - c) / w; return d >= 1 ? 0 : (1 - d * d) ** 2; };
const blink = (t, c) => (t < c - 0.09 || t > c + 0.2 ? 0 : t < c ? ss(c - 0.09, c, t) : 1 - ss(c + 0.03, c + 0.2, t));
const TAU = Math.PI * 2;
export const REST = { yaw: 0.05, pitch: 0.0, roll: -0.025, open: 0, wide: 0, smile: 0.55, gaze: [-0.03, 0.0], blink: 0, brow: 0.15, sway: [0, 0, 0], breath: 0, wind: [0, 0], cars: [], phase: 0 };
/** clip: { kind: 'listen'|'talk', T, track: [[open, wide, loud], ...] at 24 per second, seed, car, no, nod } */
export function pose(clip, t, shutter = 0) {
  const { T } = clip, x = Math.max(0, Math.min(T, t)), env = ss(0, 0.35, x) * ss(0, 0.35, T - x), cyc = (n, ph = 0) => Math.sin(TAU * n * x / T + ph) - Math.sin(ph), S = { ...REST, gaze: [...REST.gaze] };
  const slow = Math.max(1, Math.round(T / 2.6)), mid = Math.max(1, Math.round(T / 1.5)), br = Math.max(1, Math.round(T / 3.4)), breath = (1 - Math.cos(TAU * br * x / T)) / 2;
  S.phase = x / T; S.breath = 0.022 * breath; S.sway = [0.35 * cyc(slow, 0.6), 0.2 * cyc(slow), 0.22 * breath];
  S.wind = [0.45 * cyc(slow), 0.6 * cyc(mid, 1)];
  if (clip.kind === 'listen') {
    const nod = bump(x, 1.95, 0.30) + 0.7 * bump(x, 2.45, 0.28);
    S.pitch += 0.075 * nod + 0.012 * cyc(1); S.yaw += 0.045 * cyc(1, 0.4) * env; S.roll += 0.05 * (ss(2.9, 3.6, x) - ss(4.1, 4.8, x));
    S.smile += 0.35 * (ss(1.6, 2.2, x) - ss(3.4, 4.5, x)); S.brow += 0.5 * (ss(0.7, 1.0, x) - ss(1.5, 1.9, x)) + 0.25 * (ss(3.0, 3.3, x) - ss(3.9, 4.3, x));
    S.blink = Math.max(blink(x, 1.1), blink(x, 2.75), blink(x, 4.15)); S.gaze[0] += 0.05 * (ss(3.0, 3.06, x) - ss(3.7, 3.76, x)); S.gaze[1] += 0.05 * nod;
  } else {
    const at = (k, d = 0) => { const f = Math.max(0, (x + d) * 24), i = Math.floor(f), n = clip.track.length - 1, a = clip.track[Math.min(i, n)][k], b = clip.track[Math.min(i + 1, n)][k]; return a + (b - a) * (f - i); };
    const loud = at(2, -0.06), sd = clip.seed;
    S.open = at(0); S.wide = at(1); S.smile = 0.55 - 0.25 * env;
    S.pitch += env * (0.055 * (loud - 0.4) + 0.022 * Math.sin(TAU * x / 1.7 + sd)); S.yaw += env * (0.055 * Math.sin(TAU * x / 2.9 + sd * 2) + 0.02 * Math.sin(TAU * x / 1.1)); S.roll += env * 0.035 * Math.sin(TAU * x / 2.3 + sd * 3);
    S.brow += env * 0.75 * Math.max(0, loud - 0.35) * (0.6 + 0.4 * Math.sin(TAU * x / 1.9 + sd));
    for (let c = 0.55 + (sd * 0.37) % 0.6; c < T - 0.3; c += 2.1 + (sd * 0.61 + c * 0.7) % 0.9) S.blink = Math.max(S.blink, blink(x, c));
    if (clip.no) S.yaw += 0.13 * Math.sin(TAU * (x - 0.05) / 0.62) * (ss(0.05, 0.2, x) - ss(0.75, 1.0, x)); // a small shake of the head for "nahin"
    if (clip.nod) S.pitch += 0.09 * bump(x, clip.nod, 0.3);
    S.sway[1] -= 0.6 * env * loud;
  }
  if (clip.car && T > 3) { const u = (x + shutter * 0.5 / 24) / T, d = clip.car; if (u > 0.04 && u < 0.96) S.cars = [{ x: d * (-900 + 1800 * (u - 0.04) / 0.92), y: d > 0 ? 330 : 520, turn: d > 0 ? 0 : Math.PI }]; }
  return S;
}
