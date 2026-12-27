// node render.mjs <assets dir> still '[["out.png",{"smile":1,"cam":{}}], ...]' [passes]        pictures
// node render.mjs <assets dir> clips <clips.json> <names,comma> <out dir> [passes]            films
import { readFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const here = dirname(fileURLToPath(import.meta.url)), [dir, mode, ...a] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage(); page.on('console', (m) => console.log('page:', m.text()));
await page.route('http://scene/**', (r) => { const n = new URL(r.request().url()).pathname.slice(1);
  if (!n) return r.fulfill({ contentType: 'text/html', body: '<canvas></canvas>' });
  return n.endsWith('.js') ? r.fulfill({ contentType: 'text/javascript', body: readFileSync(join(here, n)) }) : r.fulfill({ contentType: 'application/octet-stream', body: readFileSync(join(dir, n)) }); });
await page.goto('http://scene/');
await page.evaluate(async () => { window.R = await import('/renderer.js'); window.M = await import('/motion.js'); await R.load(); });
const enc = (args) => spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '1280x720', '-r', '24', '-i', '-', '-vf', 'vflip', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
const done = (p) => new Promise((ok, no) => p.on('close', (c) => (c ? no(new Error('ffmpeg ' + c)) : ok())));
if (mode === 'still') {
  for (const [out, o] of JSON.parse(a[0])) {
    const t0 = Date.now(), b = await page.evaluate(([o, n]) => { const { cam, ...s } = o, was = { ...R.CAM }; Object.assign(R.CAM, cam || {}); R.frame(() => ({ ...M.REST, ...s }), n); const p = R.pixels(); Object.assign(R.CAM, was); return p; }, [o, +(a[1] || 64)]);
    const p = enc(['-frames:v', '1', out]), d = done(p); p.stdin.end(Buffer.from(b, 'base64')); await d; console.log(out, Date.now() - t0, 'ms');
  }
} else {
  const all = JSON.parse(readFileSync(a[0])); mkdirSync(a[2], { recursive: true });
  for (const name of a[1].split(',')) {
    const c = all.find((x) => x.name === name), t0 = Date.now(), p = enc(['-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', join(a[2], name + '.mp4')]), d = done(p);
    for (let i = 0; i < c.frames; i++) {
      const b = await page.evaluate(([c, i, n]) => { R.frame((s) => M.pose(c, i / (c.frames - (c.kind === 'listen' ? 0 : 1)) * c.T, s), n); return R.pixels(); }, [c, i, +(a[3] || 64)]);
      if (!p.stdin.write(Buffer.from(b, 'base64'))) await new Promise((r) => p.stdin.once('drain', r));
    }
    p.stdin.end(); await d; console.log(name, c.frames, 'frames', ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  }
}
await browser.close();
