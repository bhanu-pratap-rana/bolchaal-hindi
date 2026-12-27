// Offline film renderer in raw WebGL2. Every video frame is the average of many passes, each with its own point on the
// lens, place in the pixel, point on the sun and direction of the sky (both with a real shadow map). No library.
import { REST } from './motion.js';
const W = 1280, H = 720, SM = 2048;
const cv = document.querySelector('canvas'); cv.width = W; cv.height = H;
const gl = cv.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
for (const e of ['EXT_color_buffer_float', 'EXT_float_blend', 'OES_texture_float_linear']) if (!gl.getExtension(e)) throw new Error('missing ' + e);

const DEFORM = `
uniform mat4 uM; uniform int uSkin; uniform vec4 uMouth; uniform vec3 uYPR; uniform vec4 uBody; uniform vec4 uWind;
const float ZC = -6.35;
vec3 mouth(vec3 p) {
  float d = p.z - ZC, ax = abs(p.x), h0 = 0.74 * sqrt(max(0., 1. - (ax / 2.75) * (ax / 2.75))), f = smoothstep(-3.0, -6.6, p.y);
  float open = uMouth.x, wide = uMouth.y, smile = uMouth.z, e = abs(d), s = d < 0. ? -1. : 1.;
  float e1 = e < h0 ? e * 0.03 : e - h0 * 0.97 * exp(-(e - h0) * (e - h0) / 1.7);
  float g = exp(-(d * d) / 9. - (p.x * p.x) / 16.) * f;
  float hh = mix(0.03 + h0, 2.6, smoothstep(1.3, 2.7, ax)), j = 1. - smoothstep(-hh, hh, d);
  float low = smoothstep(-15.5, -10.5, p.z) * (1. - smoothstep(-4.5, 1.5, p.y));
  vec3 q = p;
  q.z = mix(p.z, ZC + s * e1, f);
  q.z -= 1.35 * open * j * low;
  q.y += 0.35 * open * j * low;
  q.z += 0.30 * open * (1. - j) * exp(-max(d, 0.) * max(d, 0.) / 1.6) * f * (1. - smoothstep(1.2, 2.8, ax));
  q.x *= 1. + 0.16 * wide * g + 0.07 * smile * g;
  q.y -= 0.45 * max(-wide, 0.) * g * (1. - smoothstep(1.5, 3., ax));
  q.y += 0.25 * smile * g * smoothstep(1., 3., ax);
  q.z += smile * 0.62 * smoothstep(0.8, 3.2, ax) * exp(-((ax - 3.2) * (ax - 3.2)) / 5. - d * d / 7.) * f;
  float ck = exp(-((ax - 4.4) * (ax - 4.4) + (p.z + 2.6) * (p.z + 2.6)) / 5.) * f;
  q.z += 0.28 * smile * ck; q.y -= 0.30 * smile * ck;
  return q;
}
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1, 0, 0, 0, c, s, 0, -s, c); }
mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0, -s, 0, 1, 0, s, 0, c); }
mat3 rz(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0, -s, c, 0, 0, 0, 1); }
vec3 place(vec3 p) {
  if (uSkin == 1 || uSkin == 3) p = mouth(p);                  // skin, moustache
  if (uSkin == 4) { p.z -= 1.2 * uMouth.x; p.y += .3 * uMouth.x; } // tongue
  float w = 1.;
  if (uSkin == 1) w = smoothstep(-18.5, -10.5, p.z);
  p = (uM * vec4(p, 1.)).xyz;
  if (uSkin > 0 && uSkin < 9) { vec3 piv = vec3(0., 3., -12.), a = uYPR * w; p = rz(a.x) * rx(a.y) * ry(a.z) * (p - piv) + piv; }
  if (uSkin > 0) { // the whole driver sways a little; the chest breathes
    float k = smoothstep(-75., -20., p.z);
    p += uBody.xyz * k;
    if (uSkin == 9) { vec2 c = p.xy - vec2(0., 4.); p.xy += c * uBody.w * exp(-(p.z + 33.) * (p.z + 33.) / 180.) * (1. - smoothstep(14., 19., abs(p.x))); }
  }
  if (uSkin == -2) p += uWind.x * vec3(1., .3, .2) * (6. + 5. * sin(p.x * .021 + p.z * .017)) * smoothstep(150., 480., p.z) + uWind.y * vec3(sin(p.z * .06 + p.y * .03), 0., cos(p.x * .055)) * 3.;
  return p;
}`;
const NOISE = `
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { return .5 * vn(p) + .25 * vn(p * 2.03) + .125 * vn(p * 4.1) + .0625 * vn(p * 8.3); }`;
const VS = `#version 300 es
precision highp float; precision highp int; layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; uniform mat4 uVP; out vec3 vP, vN, vR; ${DEFORM}
void main() {
  vR = aP; vP = place(aP);
  if (uSkin <= 0) vN = mat3(uM) * aN;
  else { vec3 t = normalize(abs(aN.z) < .9 ? cross(aN, vec3(0,0,1)) : cross(aN, vec3(1,0,0))), b = cross(aN, t); float e = .04;
    vN = cross(place(aP + t * e) - vP, place(aP + b * e) - vP); }
  gl_Position = uVP * vec4(vP, 1.);
}`;
const DVS = `#version 300 es
precision highp float; precision highp int; layout(location=0) in vec3 aP; uniform mat4 uVP; ${DEFORM}
void main() { gl_Position = uVP * vec4(place(aP), 1.); }`;
const DFS = `#version 300 es
precision mediump float; void main() {}`;
const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
in vec3 vP, vN, vR; out vec4 o;
uniform vec3 uCam, uSun, uSunC, uSky, uCol, uEmit; uniform float uMetal, uRough; uniform int uKind; uniform float uHaze; uniform vec4 uClip; uniform vec2 uPx;
uniform mat4 uSunNear, uSkyNear, uSunFar; uniform sampler2DShadow tSun, tSky, tFar; uniform sampler2D tMirror;
${NOISE}
float sh(sampler2DShadow t, mat4 m, vec3 p, float bias, float r) {
  vec3 q = (m * vec4(p, 1.)).xyz * .5 + .5; if (any(lessThan(q, vec3(0.))) || any(greaterThan(q, vec3(1.)))) return -1.;
  float s = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture(t, vec3(q.xy + vec2(x, y) * r, q.z - bias)); return s / 9.; }
vec3 env(vec3 d, float r) { // the light of this street: sky, buildings opposite, warm ground
  float up = d.z; vec3 sky = mix(vec3(1.05, .86, .66), vec3(.42, .60, .95), smoothstep(-.05 - r * .3, .75, up));
  sky *= d.y < 0. ? 1.25 : 1.;
  float b = (1. - smoothstep(.30 - r * .4, .45 + r * .4, up)) * smoothstep(-.1 - r, .25 + r, d.y);
  float win = r < .25 ? .55 + .45 * step(.4, fract(atan(d.x, d.y) * 4.)) : .8;
  sky = mix(sky, vec3(.46, .36, .26) * win, b);
  return mix(sky, vec3(.26, .21, .16), 1. - smoothstep(-.12 - r * .4, .05 + r * .4, up)); }
float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / (3.14159 * d * d); }
void main() {
  if (dot(uClip, vec4(vP, 1.)) < 0.) discard;
  vec3 V = normalize(uCam - vP), N = normalize(vN), Ng = N; if (dot(N, V) < 0. && uKind != 1) N = -N;
  if (uKind == 10) { // windscreen: the mirrored scene, by Fresnel
    float nv = abs(dot(N, V)), F = .04 + .96 * pow(1. - nv, 5.); vec3 m = texture(tMirror, gl_FragCoord.xy * uPx).rgb;
    float dust = .025 + .05 * fbm(R(vR)); o = vec4(m * F * 1.6 + vec3(.9, .72, .5) * dust, clamp(F * 1.3 + dust, 0., .8)); return; }
  vec3 col = uCol, R0 = vR; float rough = uRough, metal = uMetal, coat = 0., occ = 1., sss = 0., thin = 0.;
  if (uKind == 1) { // skin
    sss = 1.; float ax = abs(R0.x), d = R0.z + 6.35;
    col *= .94 + .16 * fbm(R0 * .55);
    float cheek = exp(-((ax - 4.6) * (ax - 4.6) + (R0.z + 2.4) * (R0.z + 2.4)) / 7.) * step(R0.y, -3.);
    float nose = exp(-(R0.x * R0.x + (R0.z + 2.3) * (R0.z + 2.3)) / 2.6) * (1. - smoothstep(-10., -8., R0.y));
    float ear = smoothstep(7.9, 8.8, ax) * step(-4., R0.z) * step(R0.z, 4.);
    col = mix(col, col * vec3(1.22, .86, .80), clamp(cheek * .8 + nose * .55 + ear * .6, 0., 1.));
    float beard = (1. - smoothstep(-5.6, -3.6, R0.z + ax * .10)) * smoothstep(-13., -10.5, R0.z) * (1. - smoothstep(-2., 3., R0.y));
    col = mix(col, col * vec3(.70, .74, .82), beard * .42);
    float under = exp(-((ax - 3.4) * (ax - 3.4) / 5. + (R0.z + 1.5) * (R0.z + 1.5) / .9)) * step(R0.y, -5.); col *= 1. - .16 * under;
    float h0 = .70 * sqrt(max(0., 1. - ax * ax / 5.76)), th = (d > 0. ? .62 : .95) * sqrt(max(0.01, 1. - ax * ax / 10.));
    float lip = (1. - smoothstep(h0 + th * .72, h0 + th * 1.05, abs(d))) * (1. - smoothstep(-7.0, -6.4, R0.y)) * (1. - smoothstep(2.7, 3.25, ax));
    col = mix(col, vec3(.30, .105, .075), lip * .72); rough = mix(rough, .46, lip);
    vec3 c = (R0 - vec3(0., -6.6, -6.35)) / vec3(2.9, 4.2, .85); float in1 = (1. - smoothstep(1.02, 1.16, dot(c, c))) * smoothstep(-9.1, -8.4, R0.y);
    col = mix(col, vec3(.10, .018, .014), in1); occ = mix(1., .22, in1 * smoothstep(-9., -7., R0.y)); if (in1 > .5) sss = 0.;
    float b0 = vn(R0 * 9.), b1 = vn(R0 * 9. + vec3(.35, 0, 0)), b2 = vn(R0 * 9. + vec3(0, 0, .35)); N = normalize(N + .05 * vec3(b0 - b1, 0., b0 - b2));
    rough *= .92 + .2 * vn(R0 * 3.);
  } else if (uKind == 2) { // hair, brows, moustache: strands
    vec3 f = R0; float s, s2;
    if (uEmit.x > .5) { s = vn(vec3(f.x * 1.4 + f.z * 1.6, f.y * 1.5, f.z * 5.5 + f.x * 1.2)); s2 = vn(vec3(f.x * 1.4 + f.z * 1.6 + .2, f.y * 1.5, f.z * 5.5 + f.x * 1.2 + .5)); }
    else { s = vn(vec3(f.x * 7. + f.y * 1.6, f.y * .9, f.z * 1.2 + f.x * 1.5)) * .6 + .4 * vn(vec3(f.x * 13., f.y * 1.8, f.z * 2.)); s2 = vn(vec3(f.x * 7. + f.y * 1.6 + .6, f.y * .9, f.z * 1.2 + f.x * 1.5)) * .6 + .4 * vn(vec3(f.x * 13. + .6, f.y * 1.8, f.z * 2.)); }
    N = normalize(N + .75 * (s - s2) * normalize(cross(N, vec3(.1, 1., .2)) + .001)); col *= .4 + 1.5 * s; rough = .36 + .2 * s;
  } else if (uKind == 3) { // eye, looking along -y in its own space
    vec3 e = normalize(R0); float a = acos(clamp(-e.y, -1., 1.)), th = atan(e.z, e.x);
    float ir = 1. - smoothstep(.535, .565, a), pu = 1. - smoothstep(.205, .235, a), fib = .65 + .7 * vn(vec3(th * 7., a * 5., 1.));
    vec3 iris = mix(vec3(.030, .011, .005), vec3(.115, .044, .014), (1. - smoothstep(.24, .5, a)) * fib) * mix(1., .30, smoothstep(.44, .565, a));
    vec3 scl = vec3(.70, .65, .60) - vec3(.03, .14, .15) * smoothstep(.8, 1.35, a);
    col = mix(scl, iris, ir); col = mix(col, vec3(.004), pu); rough = .5; coat = 1.; sss = .35 * (1. - ir);
  } else if (uKind == 4) { // eyelid: skin with a dark lash line at the edge
    sss = 1.; float z = abs(R0.z); col = mix(vec3(.012, .008, .006), col * .93, smoothstep(uEmit.x, uEmit.x + .10, z)); if (z < uEmit.x) sss = 0.;
  } else if (uKind == 5) { // cotton: weave and soft folds
    vec3 q = R0, k = vec3(.12, .12, .075); float w = sin(q.x * 16.) * sin(q.z * 16.);
    float f0 = fbm(q * k), fx = fbm(q * k + vec3(.06, 0, 0)), fz = fbm(q * k + vec3(0, 0, .06));
    N = normalize(N + 2.2 * vec3(f0 - fx, 0., f0 - fz)); col *= .90 + .05 * w + .22 * (f0 - .3); thin = .35;
    if (uEmit.x > .5) { float st = (1. - smoothstep(.04, .10, abs(abs(q.x) - 1.35))) * step(.35, fract(q.z * 1.6)); col = mix(col, col * 1.35, st * .7); }
  } else if (uKind == 6) { coat = .8; float w = fbm(R0 * .09); col *= .90 + .25 * w; rough = .38 + .25 * w; // painted steel under lacquer
  } else if (uKind == 7) { // leaves
    float n = vn(R0 * .075), m = vn(R0 * .16 + 7.); vec3 g = vec3(n - vn(R0 * .075 + vec3(.8, 0, 0)), n - vn(R0 * .075 + vec3(0, .8, 0)), n - vn(R0 * .075 + vec3(0, 0, .8)));
    N = normalize(N + 2.6 * g); col *= .35 + 2.4 * m * n; col += vec3(.05, .07, 0.) * smoothstep(.55, .8, m); thin = .6;
  } else if (uKind == 8) { // plaster and road: stains, dust, damp patches
    float n = fbm(R0 * .006), m = fbm(R0 * .03); col *= .72 + .5 * n + .18 * m;
    if (uEmit.x > .5) rough = mix(.75, .16, smoothstep(.40, .52, fbm(R0 * vec3(.004, .010, .004))));
  } else if (uKind == 9) { // worn vinyl and canvas
    float s = vn(R0 * 3.), w = fbm(R0 * .14); N = normalize(N + .12 * (s - .5)); col *= .82 + .2 * s + .25 * w; rough = clamp(rough + .5 * (w - .4), .2, 1.);
  }
  float a = max(rough * rough, .02), nv = max(dot(N, V), .02);
  vec3 F0 = mix(vec3(.04), col, metal), dif = col * (1. - metal), off = Ng * (dot(Ng, V) < 0. ? -1. : 1.);
  float vs = sh(tSun, uSunNear, vP + off * .22, .0006, 1.2 / ${SM}.), vk = sh(tSky, uSkyNear, vP + off * .28, .0008, 2.0 / ${SM}.);
  float vf = sh(tFar, uSunFar, vP + off * 3., .0008, 1. / ${SM}.); if (vf < 0.) vf = 1.; if (vs < 0.) vs = vf; if (vk < 0.) vk = .72;
  vec3 L = vec3(0.);
  { float nl = dot(N, uSun); vec3 w = vec3(.42, .16, .09) * sss, dl = max(vec3(0.), (nl + w) / ((1. + w) * (1. + w))) + thin * max(0., -nl) * .5; // sun
    vec3 h = normalize(uSun + V); float nh = max(dot(N, h), 0.), vh = max(dot(V, h), 0.);
    vec3 F = F0 + (1. - F0) * pow(1. - vh, 5.); float g = .25 / max(mix(nv, 1., a * .5) * mix(max(nl, 0.), 1., a * .5), .06);
    vec3 sp = F * ggx(nh, a) * g * max(nl, 0.); if (coat > 0.) sp += coat * (.04 + .96 * pow(1. - vh, 5.)) * min(ggx(nh, .018), 60.) * .25 * step(0., nl);
    L += uSunC * vs * (dif / 3.14159 * dl + min(sp, vec3(6.))); }
  { float nl = dot(N, uSky); vec3 w = vec3(.30, .12, .07) * sss, dl = max(vec3(0.), (nl + w) / ((1. + w) * (1. + w))) + thin * max(0., -nl) * .4; // one direction of the sky
    L += env(uSky, .5) * vk * dif * dl * 4. * occ; }
  { vec3 r = reflect(-V, N), F = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - nv, 5.); float open = mix(vk, 1., uKind == 3 ? .55 : .15); // mirror part of the surroundings
    L += env(r, rough) * F * open * occ * mix(1., .55, rough); if (coat > 0.) L += coat * env(r, .05) * (.04 + .96 * pow(1. - nv, 5.)) * open; }
  if (uKind == 3) L += vec3(2.6, 2.4, 2.1) * smoothstep(.962, .975, dot(reflect(-V, N), normalize(vec3(-.42, -.80, .46)))); // light in the eye
  if (uKind == 0) L += uEmit;
  float dist = length(uCam - vP), fog = 1. - exp(-max(dist - 260., 0.) * .00030); vec3 hz = mix(vec3(.74, .63, .51), vec3(1.05, .84, .60), pow(max(dot(-V, normalize(vec3(-.6, .7, .3))), 0.), 3.));
  o = vec4(mix(L, hz * .95, fog * .85 * uHaze), 1.);
}`.replace('fbm(R(vR))', 'fbm(vR * .12)');
const QVS = `#version 300 es
out vec2 uv; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const SKYFS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; void main() { o = vec4(mix(vec3(1.15, .95, .72), vec3(.62, .76, .98), smoothstep(.45, 1.2, uv.y)), 1.); }`;
const COPYFS = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D t; uniform float k; out vec4 o; void main() { o = vec4(min(texture(t, uv).rgb, vec3(12.)) * k, 1.); }`;
const POSTFS = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D t; uniform float uGrade; out vec4 o;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main() {
  vec3 c = texture(t, uv).rgb, b = vec3(0.); float w = 0.;
  for (int l = 2; l < 7; l++) for (int i = 0; i < 4; i++) { vec2 d = vec2(i & 1, i >> 1) * 2. - 1.; float k = 1. / float(l); b += textureLod(t, uv + d * exp2(float(l)) * .55 / vec2(${W}., ${H}.), float(l)).rgb * k; w += k; }
  c = aces(mix(c, b / w, .10) * .66); float y = dot(c, vec3(.2126, .7152, .0722)); vec3 g = mix(vec3(y), c, .95);
  g = mix(g * vec3(.97, 1.0, 1.04), g * vec3(1.03, .99, .96), smoothstep(.08, .65, y)); g = mix(g, g * g * (3. - 2. * g), .38); vec2 q = uv - .5; g *= 1. - .85 * dot(q, q);
  o = vec4(pow(clamp(mix(c, g, uGrade), 0., 1.), vec3(1. / 2.2)), 1.);
}`;
const DUSTVS = `#version 300 es
precision highp float; layout(location=0) in vec4 aP; uniform mat4 uVP; uniform float uPh; out float vA;
void main() { float s = aP.w * 43.98, a = 6.28318 * uPh * (1. + floor(aP.w * 2.)) + s; vec3 p = aP.xyz + vec3(sin(a) - sin(s), cos(a) - cos(s), sin(a + 1.3) - sin(s + 1.3)) * vec3(5., 3., 4.);
  gl_Position = uVP * vec4(p, 1.); gl_PointSize = 2.6 + 2.4 * fract(aP.w * 13.); vA = .5 + .5 * fract(aP.w * 5.); }`;
const DUSTFS = `#version 300 es
precision highp float; in float vA; out vec4 o; void main() { float d = length(gl_PointCoord - .5); o = vec4(vec3(1.5, 1.2, .75) * vA, (1. - smoothstep(.1, .5, d)) * .6); }`;

function prog(v, f) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return { p, u };
}
const P = { main: prog(VS, FS), depth: prog(DVS, DFS), sky: prog(QVS, SKYFS), copy: prog(QVS, COPYFS), post: prog(QVS, POSTFS), dust: prog(DUSTVS, DUSTFS) };

// ---------- small matrix kit (column-major) ----------
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const I = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const T = (x, y, z) => { const m = I(); m[12] = x; m[13] = y; m[14] = z; return m; };
const RX = (a) => { const m = I(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; };
const RY = (a) => { const m = I(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; };
const RZ = (a) => { const m = I(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; };
const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const view = (eye, fwd) => { const f = norm(fwd), r = norm(cross(f, Math.abs(f[2]) > 0.98 ? [0, 1, 0] : [0, 0, 1])), u = cross(r, f); return new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]); };
/** Orthographic view-projection that just holds a box, for light coming from dir */
function ortho(lo, hi, dir) {
  const v = view([0, 0, 0], dir.map((x) => -x)), a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
  for (let i = 0; i < 8; i++) { const p = [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]; for (let k = 0; k < 3; k++) { const q = v[k] * p[0] + v[4 + k] * p[1] + v[8 + k] * p[2]; a[k] = Math.min(a[k], q); b[k] = Math.max(b[k], q); } }
  const o = I(); for (let k = 0; k < 3; k++) { const s = 2 / (b[k] - a[k]) * (k === 2 ? -1 : 1); o[k * 5] = s; o[12 + k] = -(b[k] + a[k]) / 2 * s; } return mul(o, v);
}
// windscreen plane, from its corners (x = 76.2 at z = -42, 60.2 at z = 24), and the mirror matrix for it
const GN = norm([66, 0, 16]), GD = -(GN[0] * 75.9 + GN[2] * -42);
const MIR = (() => { const [a, b, c] = GN, d = GD; return new Float32Array([1 - 2 * a * a, -2 * a * b, -2 * a * c, 0, -2 * a * b, 1 - 2 * b * b, -2 * b * c, 0, -2 * a * c, -2 * b * c, 1 - 2 * c * c, 0, -2 * a * d, -2 * b * d, -2 * c * d, 1]); })();
const mirrored = (e) => { const k = 2 * (dot(GN, e) + GD); return e.map((v, i) => v - k * GN[i]); };

// ---------- scene ----------
const LOOK = { // kind, colour (linear), roughness, metalness, extra
  head: [1, [.285, .135, .078], .52], forearm: [1, [.285, .135, .078], .55], forearm_l: [1, [.285, .135, .078], .55],
  hair: [2, [.034, .023, .017], .45], moustache: [2, [.020, .014, .011], .5], brow_l: [2, [.018, .012, .010], .6, 0, [1, 0, 0]], brow_r: [2, [.018, .012, .010], .6, 0, [1, 0, 0]],
  eye_l: [3, [1, 1, 1], .3], eye_r: [3, [1, 1, 1], .3], lidup_l: [4, [.285, .135, .078], .5, 0, [.13, 0, 0]], lidup_r: [4, [.285, .135, .078], .5, 0, [.13, 0, 0]],
  lidlo_l: [4, [.295, .138, .082], .5, 0, [-.05, 0, 0]], lidlo_r: [4, [.295, .138, .082], .5, 0, [-.05, 0, 0]], teeth: [0, [.72, .68, .60], .25], tongue: [0, [.36, .09, .08], .4],
  shirt: [5, [.225, .165, .092], .9], collar: [5, [.225, .165, .092], .9], flap_l: [5, [.24, .175, .098], .9], flap_r: [5, [.24, .175, .098], .9], pocket: [5, [.235, .172, .096], .9], buttons: [0, [.10, .065, .035], .35], placket: [5, [.235, .172, .096], .9, 0, [1, 0, 0]], undershirt: [5, [.62, .60, .56], .95], bulbs: [0, [1, .8, .5], .4, 0, [4.5, 3, 1.5]],
  watch: [0, [.08, .06, .05], .4], canopy: [9, [.88, .47, .018], .5], liner: [9, null, .9], seatback: [9, null, .4], seatbase: [9, null, .4],
  posts: [6, [.012, .17, .06]], cowl: [6, [.012, .19, .065]], partition: [6, [.012, .17, .06]], rearbody: [6, [.012, .19, .065]], stripe: [6, [.85, .42, .01]], rearband: [6, [.85, .42, .01]], lamp: [6],
  leaf1: [7, [.10, .19, .035], .8], leaf2: [7, [.11, .20, .04], .8], road: [8, [.075, .07, .066], .6, 0, [1, 0, 0]], walk: [8], bld0: [8], bld1: [8], bld2: [8], bld3: [8], bld4: [8], glass: [10],
};
const EYE = [3.42, -6.15, 1.15];
let parts, traffic, vao, dust, dustN;
export async function load() {
  const [j, b] = await Promise.all([fetch('scene.json').then((r) => r.json()), fetch('scene.bin').then((r) => r.arrayBuffer())]);
  vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, b, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  parts = j.map((p) => { const l = LOOK[p.name] || [0]; return { ...p, kind: l[0], col: l[1] || p.color, rgh: l[2] ?? p.rough, met: l[3] ?? p.metal, ext: l[4] || (l[0] ? [0, 0, 0] : p.emit) }; });
  traffic = parts.filter((p) => p.file !== 'street' && p.name !== 'glass').map((p) => ({ ...p, ...(p.met > .3 ? { met: 0, rgh: .8, col: [.16, .16, .16] } : {}), ...(p.file === 'body' && p.kind === 5 && p.name !== 'undershirt' ? { col: [.20, .27, .34] } : {}) }));
  const N = 150, a = new Float32Array(N * 4); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) { let x, z; do { x = -90 + 175 * rnd(); z = -62 + 95 * rnd(); } while (Math.abs(x) < 20 && z > -22); a.set([x, -75 + 60 * rnd(), z, rnd()], i * 4); } // none before the face
  dust = gl.createVertexArray(); gl.bindVertexArray(dust); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); dustN = N;
}
/** What a part does in this pose: [matrix, skin mode] */
const HS = 1.2, BIG = (() => { const m = I(); m[0] = m[5] = m[10] = HS; m[13] = 3 * (1 - HS); m[14] = -17 * (1 - HS); return m; })();
function rig(p, S) { const [m, k] = rig0(p, S); return k > 0 && k < 9 ? [mul(BIG, m), k] : [m, k]; }
function rig0(p, S) {
  const n = p.name;
  if (p.file === 'head') return [I(), 1];
  if (p.file === 'hair') return [I(), 2];
  if (p.file === 'body') return [I(), 9];
  if (p.file === 'arm') return [I(), 10];
  if (p.file === 'face') {
    if (n === 'moustache') return [I(), 3];
    if (n === 'tongue') return [I(), 4];
    if (n === 'teeth') return [T(0, 0.1, -0.32), 2];
    const s = n.endsWith('_l') ? -1 : 1;
    if (n.startsWith('brow')) return [T(0, 0.1, S.brow * 0.6 - 0.1), 2];
    const c = T(s * EYE[0], EYE[1], EYE[2]);
    if (n.startsWith('eye')) return [mul(c, mul(RZ(S.gaze[0] - s * 0.03), RX(-S.gaze[1]))), 2];
    const turn = mul(RZ(s * 0.10), RY(-s * 0.10));
    if (n.startsWith('lidup')) { const open = 0.58 + S.gaze[1] * 0.6 + S.brow * 0.05 - 0.10 * S.smile; return [mul(c, mul(turn, RX(-(open + (-0.22 - open) * S.blink)))), 2]; }
    return [mul(c, mul(turn, RX(0.44 - 0.10 * S.smile - 0.12 * S.blink))), 2];
  }
  return [I(), n.startsWith('leaf') ? -2 : 0];
}
const target = (w, h, fmt, depth) => { const f = gl.createFramebuffer(), t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, depth ? 1 : 1 + Math.floor(Math.log2(Math.max(w, h))), fmt, w, h);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, depth ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  if (depth) { const d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT32F, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); } return { f, t }; };
const shadow = () => { const f = gl.createFramebuffer(), t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT32F, SM, SM);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); return { f, t }; };
const scr = target(W, H, gl.RGBA16F, true), mir = target(W, H, gl.RGBA16F, true), acc = target(W, H, gl.RGBA32F, false), sSun = shadow(), sSky = shadow(), sFar = shadow();

function setPose(u, S, m, skin) {
  gl.uniformMatrix4fv(u.uM, false, m); gl.uniform1i(u.uSkin, skin); gl.uniform4f(u.uMouth, S.open, S.wide, S.smile, 0); gl.uniform3f(u.uYPR, S.yaw, S.pitch, S.roll);
  gl.uniform4f(u.uBody, S.sway[0], S.sway[1], S.sway[2], S.breath); gl.uniform4f(u.uWind, S.wind[0], S.wind[1], 0, 0);
}
// the driver of a passing auto: eyes on the road, mouth closed, another shirt; thin metal is duller so its blur stays smooth
const IDLE = { ...REST, yaw: 0, pitch: 0, roll: 0 }, AHEAD = mul(T(0, 3, -12), mul(RZ(1.15), T(0, -3, 12)));
function each(S, near, fn) {
  for (const p of parts) { if (near && p.file === 'street') continue; const [m, k] = rig(p, S); fn(p, m, k); }
  if (!near) for (const c of S.cars) { const M = mul(T(c.x, c.y, 0), RZ(c.turn || 0)); for (const p of traffic) { const [m, k] = rig(p, IDLE), head = k > 0 && k < 9; fn(p, mul(M, head ? mul(AHEAD, m) : m), k, IDLE); } }
}
function depthPass(map, VP, S, near) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, map.f); gl.viewport(0, 0, SM, SM); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(P.depth.p); gl.uniformMatrix4fv(P.depth.u.uVP, false, VP);
  each(S, near, (p, m, k, Q = S) => { if (p.name === 'glass' || p.name === 'road' || p.name === 'walk') return; setPose(P.depth.u, Q, m, k); gl.drawArrays(gl.TRIANGLES, p.first, p.count); });
}
const SUN = norm([-0.46, -0.84, 0.27]), frac = (x) => x - Math.floor(x);
export const CAM = { eye: [6, -236, 1], at: [2, 0, -11], fov: 22.5, focus: 226, lens: 1.7, sun: [6.4, 5.1, 3.6], grade: 1, haze: 1 };
/** poseAt(shutter in [-.5, .5]) gives the pose; n passes */
export function frame(poseAt, n = 64) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, acc.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
  const f = norm(CAM.at.map((x, i) => x - CAM.eye[i])), r = norm(cross(f, [0, 0, 1])), up = cross(r, f), t = Math.tan(CAM.fov * Math.PI / 360), zn = 40, zf = 6000, u = P.main.u;
  for (let i = 0; i < n; i++) {
    const S = poseAt((i + .5) / n - .5), a = frac(.5 + i * .7548776662), b = frac(.5 + i * .5698402910), e = frac(.5 + i * .5497004779);
    const k = (i * 29 + 11) % n, z = 1 - 2 * (k + .5) / n, ph = k * 2.399963, q = Math.sqrt(1 - z * z), sky = [q * Math.cos(ph), q * Math.sin(ph), z]; // even over the sphere, in shuffled order
    const s1 = Math.sqrt(a) * .045, s2 = b * 6.28318, sx = norm(cross(SUN, [0, 0, 1])), sy = cross(sx, SUN), sun = norm(SUN.map((v, j) => v + s1 * (Math.cos(s2) * sx[j] + Math.sin(s2) * sy[j]))); // a point on the sun
    const nlo = [-175, -68, -125], nhi = [100, 80, 40], A = ortho(nlo, nhi, sun), B = ortho(nlo, nhi, sky), F = ortho([-1500, -80, -160], [1500, 1100, 900], sun);
    gl.bindVertexArray(vao); depthPass(sSun, A, S, true); depthPass(sSky, B, S, true); depthPass(sFar, F, S, false);
    // camera: a point on the lens and a point in the pixel
    const lr = Math.sqrt((i + .5) / n) * CAM.lens, la = i * 2.399963, eye = CAM.eye.map((v, j) => v + lr * (Math.cos(la) * r[j] + Math.sin(la) * up[j])), V = view(eye, f);
    const sX = -lr * Math.cos(la) / CAM.focus / (t * W / H), sY = -lr * Math.sin(la) / CAM.focus / t, jx = (a + e - 1) * 1.3 / W, jy = (b + frac(e * 7.31) - 1) * 1.3 / H;
    const pr = new Float32Array([H / W / t, 0, 0, 0, 0, 1 / t, 0, 0, sX + jx, sY + jy, -(zf + zn) / (zf - zn), -1, 0, 0, -2 * zf * zn / (zf - zn), 0]), VP = mul(pr, V);
    const pass = (to, vp, from, clip) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, W, H); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.depthMask(false); gl.useProgram(P.sky.p); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
      gl.useProgram(P.main.p); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uCam, from); gl.uniform4fv(u.uClip, clip); gl.uniform2f(u.uPx, 1 / W, 1 / H);
      gl.uniform3fv(u.uSun, sun); gl.uniform3fv(u.uSunC, CAM.sun); gl.uniform1f(u.uHaze, CAM.haze); gl.uniform3fv(u.uSky, sky); gl.uniformMatrix4fv(u.uSunNear, false, A); gl.uniformMatrix4fv(u.uSkyNear, false, B); gl.uniformMatrix4fv(u.uSunFar, false, F);
      [[sSun.t, u.tSun], [sSky.t, u.tSky], [sFar.t, u.tFar], [to === scr ? mir.t : null, u.tMirror]].forEach(([m, l], j) => { gl.activeTexture(gl.TEXTURE0 + j); gl.bindTexture(gl.TEXTURE_2D, m); gl.uniform1i(l, j); });
      const put = (p, m, kk, Q = S) => { setPose(u, Q, m, kk); gl.uniform3fv(u.uCol, p.col.slice(0, 3)); gl.uniform3fv(u.uEmit, p.ext); gl.uniform1f(u.uMetal, p.met); gl.uniform1f(u.uRough, p.rgh); gl.uniform1i(u.uKind, p.kind); gl.drawArrays(gl.TRIANGLES, p.first, p.count); };
      const late = []; each(S, false, (p, m, kk, Q) => (p.name === 'glass' ? late.push([p, m, kk]) : put(p, m, kk, Q)));
      return () => late.forEach((l) => put(...l));
    };
    // planar reflection: the scene on the driver's side of the windscreen, seen from the mirrored camera
    pass(mir, mul(VP, MIR), mirrored(eye), [-GN[0], -GN[1], -GN[2], -GD - 1]);
    const glass = pass(scr, VP, eye, [0, 0, 0, 1]);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); glass(); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(P.dust.p); gl.uniformMatrix4fv(P.dust.u.uVP, false, VP); gl.uniform1f(P.dust.u.uPh, S.phase); gl.bindVertexArray(dust); gl.drawArrays(gl.POINTS, 0, dustN);
    gl.bindFramebuffer(gl.FRAMEBUFFER, acc.f); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.DEPTH_TEST); gl.useProgram(P.copy.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scr.t); gl.uniform1i(P.copy.u.t, 0); gl.uniform1f(P.copy.u.k, 1 / n); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
  }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, acc.t); gl.generateMipmap(gl.TEXTURE_2D); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST); gl.useProgram(P.post.p); gl.uniform1i(P.post.u.t, 0); gl.uniform1f(P.post.u.uGrade, CAM.grade); gl.drawArrays(gl.TRIANGLES, 0, 3);
  const e = gl.getError(); if (e) throw new Error('GL error ' + e);
}
const px = new Uint8Array(W * H * 4);
/** The finished picture as base64 RGBA, bottom row first */
export function pixels() { gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); let s = ''; for (let i = 0; i < px.length; i += 32768) s += String.fromCharCode.apply(null, px.subarray(i, i + 32768)); return btoa(s); }
