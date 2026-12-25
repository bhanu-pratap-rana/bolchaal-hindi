import { test as base, expect, BrowserContext, Page } from '@playwright/test';
import { atLine } from './scene';
import { cpSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { SlowServer } from './slow-server';

// Plan steps 9-11 (docs/redesign-plan.md 9.2-9.5, 9.7): lesson-data timeout and retry, the played-audio cache,
// offline packs per learner variant, Save-Data. Every test has its own server (slow-server.ts).

const test = base.extend<{ srv: SlowServer }>({
  srv: async ({}, use) => { const s = await new SlowServer().start(); await use(s); await s.stop(); },
});
test.setTimeout(60_000);

const lesson = (id: string) => JSON.parse(readFileSync(`dist/data/lessons/${id}.json`, 'utf8'));
const sceneAudio = (id: string, v = 'm') => 'media/' + lesson(id.slice(0, 3)).scenes.find((s: any) => s.id === id).variants[v].audio as string;
const size = (path: string) => statSync(`dist/${path}`).size;
const SLOW_4G = 1.6e6 / 8; // bytes per second

/** Keep hold of the scene player's audio element (it is not in the document) */
async function spyAudio(page: Page) {
  await page.addInitScript(() => {
    const Real = window.Audio;
    (window as any).__audios = [];
    window.Audio = function (...a: any[]) { const x = new Real(...a); (window as any).__audios.push(x); return x; } as any;
  });
}
const audio = (page: Page) => page.evaluate(() => {
  const a = (window as any).__audios.at(-1) as HTMLAudioElement;
  return { t: a.currentTime, d: a.duration, paused: a.paused, preload: a.preload, err: a.error?.code ?? null };
});
const time = async (page: Page) => (await audio(page)).t;

/** First visit: wait until the worker controls the page, so later requests go through it */
async function visit(page: Page, srv: SlowServer, hash = '#/') {
  await page.goto(srv.url + hash);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}
async function go(page: Page, hash: string) { await page.evaluate((h) => { location.hash = h; }, hash); }
async function openScene(page: Page, hash: string) {
  await go(page, hash);
  await expect(page.locator('.pile .line-page').first()).toBeVisible();
  await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
}
const cached = (page: Page, cache: string, path: string) => page.evaluate(async ([c, p]) => {
  if (!(await caches.has(c))) return null;
  const r = await (await caches.open(c)).match(p);
  if (!r) return null;
  const buf = await r.arrayBuffer();
  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { size: buf.byteLength, status: r.status, sha };
}, [cache, path] as const);
const sha = (path: string) => createHash('sha256').update(readFileSync(`dist/${path}`)).digest('hex');
async function offline(context: BrowserContext, on = true) { await context.setOffline(on); }
const save = (page: Page) => page.getByRole('button', { name: 'Save for offline' });

test.describe('lesson data', () => {
  test('a cached lesson shows after 3 s when the network hangs, and the late answer refreshes the cache', async ({ page, srv }) => {
    await visit(page, srv, '#/day/d02');
    await page.reload(); // through the worker, so the copy is in its cache
    await expect(page.locator('h1')).toContainText('Day 2');
    srv.fault = (p) => (p === 'data/lessons/d02.json'
      ? { delay: 7000, body: (b) => Buffer.from(b.toString().replace(/"title_en":"/, '"title_en":"Newer ')) } : undefined);
    const t0 = Date.now();
    await page.reload();
    await expect(page.locator('.scene-card').first()).toBeVisible({ timeout: 6000 });
    const took = Date.now() - t0;
    expect(took).toBeGreaterThan(2500);
    expect(took).toBeLessThan(6500);
    await expect(page.locator('h1')).not.toContainText('Newer');
    await expect.poll(() => page.evaluate(async () => {
      for (const k of await caches.keys()) if (k.startsWith('bch-runtime')) {
        const r = await (await caches.open(k)).match('data/lessons/d02.json');
        return r ? (await r.text()).includes('Newer ') : false;
      }
    }), { timeout: 10_000 }).toBe(true);
  });

  test('with no cached copy the page keeps waiting for a slow network', async ({ page, srv }) => {
    await visit(page, srv);
    srv.fault = (p) => (p === 'data/lessons/d03.json' ? { delay: 4500 } : undefined);
    await go(page, '#/day/d03');
    await expect(page.locator('h1')).toContainText('Day 3', { timeout: 10_000 });
    expect(srv.hits('lessons/d03.json')).toHaveLength(1);
  });

  test('one 503 is retried once; a lasting 503 falls back to the cache, or to the error page without one', async ({ page, srv }) => {
    await visit(page, srv);
    srv.fault = (p, nth) => (p === 'data/lessons/d04.json' && nth === 0 ? { status: 503 } : undefined);
    await go(page, '#/day/d04');
    await expect(page.locator('h1')).toContainText('Day 4');
    expect(srv.hits('lessons/d04.json').map((x) => x.status)).toEqual([503, 200]);

    srv.fault = (p) => (p.startsWith('data/lessons/') ? { status: 503 } : undefined);
    await page.reload();
    await expect(page.locator('h1')).toContainText('Day 4');
    expect(srv.hits('lessons/d04.json')).toHaveLength(4);
    await go(page, '#/day/d05');
    await expect(page.getByRole('alert')).toContainText('The lesson didn\'t load');
    expect(await page.evaluate(async () => (await fetch('data/lessons/d06.json')).status)).toBe(503);
    expect(srv.hits('lessons/d06.json'), 'tried twice, not more').toHaveLength(2);
  });
});

test.describe('played audio', () => {
  test.beforeEach(async ({ page }) => { await spyAudio(page); });

  test('the largest scene starts on Slow 4G long before the file has arrived, with one download, then replays offline', async ({ page, context, srv }) => {
    const file = sceneAudio('d17s1');
    await visit(page, srv);
    srv.rate = SLOW_4G;
    await openScene(page, '#/scene/d17s1');
    await page.locator('.play').click();
    await expect.poll(() => time(page), { timeout: 10_000, intervals: [50] }).toBeGreaterThan(0.2);
    const sentAtStart = srv.sent(file);
    const startedAfter = Date.now() - srv.hits(file)[0].at;
    test.info().annotations.push({ type: 'start', description: `${startedAfter} ms, ${sentAtStart} of ${size(file)} bytes sent` });
    expect(sentAtStart).toBeLessThan(size(file) / 2);

    await expect.poll(() => cached(page, 'bch-audio', file), { timeout: 20_000 }).toEqual({ size: size(file), status: 200, sha: sha(file) });
    // one full download; the browser may ask for a few KB at the end of the file on its own
    test.info().annotations.push({ type: 'requests', description: JSON.stringify(srv.hits(file).map((x) => [x.range, x.sent])) });
    expect(srv.sent(file)).toBeLessThan(size(file) * 1.15);
    expect((await audio(page)).paused).toBe(false);

    await offline(context);
    await page.reload();
    await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
    await page.locator('.play').click();
    await expect.poll(() => time(page)).toBeGreaterThan(0.3);
  });

  test('seeking works while the file is still arriving and from the cache afterwards', async ({ page, context, srv }) => {
    const file = sceneAudio('d17s1');
    await visit(page, srv);
    srv.rate = SLOW_4G;
    await openScene(page, '#/scene/d17s1');
    await page.locator('.play').click();
    await expect.poll(() => time(page)).toBeGreaterThan(0.1);
    const d = (await audio(page)).d;
    const seek = (f: number) => page.locator('.timeline input').evaluate((el: HTMLInputElement, x) => {
      el.value = String(Number(el.max || 100) * x); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    }, f);
    await seek(0.8); // far ahead of what has arrived
    await expect.poll(() => time(page), { timeout: 5000, intervals: [50] }).toBeGreaterThan(d * 0.8 + 0.2);
    expect(await cached(page, 'bch-audio', file), 'the seek did not wait for the whole file').toBeNull();
    await seek(0.02); // back to a part that has arrived
    await expect.poll(async () => { const t = await time(page); return t > d * 0.02 + 0.2 && t < d * 0.3; }, { timeout: 5000 }).toBe(true);
    await expect.poll(async () => (await cached(page, 'bch-audio', file))?.sha, { timeout: 25_000 }).toBe(sha(file));
    test.info().annotations.push({ type: 'requests', description: JSON.stringify(srv.hits(file).map((x) => [x.range, x.sent])) });
    expect(srv.sent(file)).toBeLessThan(size(file) * 1.6);

    await offline(context);
    await page.reload();
    await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
    await page.locator('.play').click();
    await seek(0.6);
    await expect.poll(() => time(page), { timeout: 5000 }).toBeGreaterThan(d * 0.6 + 0.2);
  });

  test('first visit: seeking still works when the worker takes over while the audio is arriving', async ({ page, srv }) => {
    const file = sceneAudio('d17s1');
    srv.rate = SLOW_4G / 2;
    srv.fault = (p) => (p === 'sw.js' ? { delay: 1500 } : undefined);
    await page.goto(srv.url + '#/scene/d17s1');
    await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller), 'the first request goes past the worker').toBe(false);
    await page.locator('.play').click();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const d = (await audio(page)).d;
    const seek = (v: string) => page.locator('.timeline input').evaluate((el: HTMLInputElement, x) => { el.value = x; el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    await seek('800');
    await expect.poll(() => time(page), { timeout: 8000 }).toBeGreaterThan(d * 0.8 + 0.2);
    expect(srv.hits(file).map((x) => x.status), 'the seek asked for its part only').toEqual([206, 206]);
    srv.rate = 0;
    await page.evaluate(async (p) => { await (await fetch(p)).arrayBuffer(); }, file);
    await expect.poll(async () => (await cached(page, 'bch-audio', file))?.sha).toBe(sha(file));
    await seek('500'); // not loaded yet: this part comes from the worker's cache, the start came from the network
    await expect.poll(async () => { const t = await time(page); return t > d * 0.5 + 0.2 && t < d * 0.7; }, { timeout: 5000 }).toBe(true);
  });

  test('a connection cut half way is resumed from there, and only the whole file is kept', async ({ page, srv }) => {
    const file = sceneAudio('d17s1');
    await visit(page, srv);
    srv.fault = (p, nth) => (p === file && nth === 0 ? { cutAfter: 400_000 } : undefined);
    await openScene(page, '#/scene/d17s1');
    await expect.poll(async () => (await cached(page, 'bch-audio', file))?.sha, { timeout: 15_000 }).toBe(sha(file));
    expect(srv.sent(file)).toBeLessThan(size(file) * 1.2);
  });

  for (const [what, fault] of [['stops sending half way', { stallAfter: 300_000 }], ['never answers', { delay: 90_000 }]] as const) {
    test(`a download that ${what} without closing is replaced, also after a reload`, async ({ page, srv }) => {
      const file = sceneAudio('d17s1');
      await visit(page, srv, '#/day/d17');
      srv.fault = (p, nth) => (p === file && nth === 0 ? fault : undefined);
      await go(page, '#/scene/d17s1');
      await expect.poll(() => srv.hits(file).length).toBe(1);
      await page.waitForTimeout(1000);
      await page.reload();
      await expect(page.locator('.play')).toBeEnabled({ timeout: 20_000 });
      await page.locator('.play').click();
      await expect.poll(async () => (await cached(page, 'bch-audio', file))?.sha, { timeout: 20_000 }).toBe(sha(file));
      expect((await audio(page)).err).toBeNull();
    });
  }

  test('storage that refuses every write does not stop lessons or audio', async ({ page, context, srv }) => {
    await visit(page, srv);
    await context.serviceWorkers()[0].evaluate(() => {
      const full = async () => { throw new DOMException('full', 'QuotaExceededError'); };
      Cache.prototype.put = full; caches.open = full;
    });
    await openScene(page, '#/scene/d02s1');
    await page.locator('.play').click();
    await expect.poll(() => time(page)).toBeGreaterThan(0.3);
  });

  test('a page from the previous version (no crossOrigin) can seek far ahead through this worker', async ({ page, srv }) => {
    await page.addInitScript(() => Object.defineProperty(HTMLMediaElement.prototype, 'crossOrigin', { set() {}, get() { return null; } }));
    await visit(page, srv);
    srv.rate = SLOW_4G;
    await openScene(page, '#/scene/d17s1');
    await page.locator('.play').click();
    await expect.poll(() => time(page)).toBeGreaterThan(0.1);
    const d = (await audio(page)).d;
    await page.locator('.timeline input').evaluate((el: HTMLInputElement) => { el.value = '800'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await expect.poll(() => time(page), { timeout: 8000 }).toBeGreaterThan(d * 0.8 + 0.2);
  });

  test('a 503 on the audio is retried', async ({ page, srv }) => {
    const file = sceneAudio('d02s1');
    await visit(page, srv);
    srv.fault = (p, nth) => (p === file && nth === 0 ? { status: 503 } : undefined);
    await openScene(page, '#/scene/d02s1');
    await page.locator('.play').click();
    await expect.poll(() => time(page)).toBeGreaterThan(0.2);
  });

  test('the cache stays under 12 MB, oldest files leave first', async ({ page, context, srv }) => {
    const file = sceneAudio('d02s1');
    await visit(page, srv, '#/day/d02'); // not home, whose prefetch would add a file of its own
    await page.evaluate(async () => {
      const c = await caches.open('bch-audio');
      for (const n of [1, 2, 3]) await c.put(`media/old-${n}.mp3`, new Response(new Uint8Array(5e6), { headers: { 'Content-Length': '5000000' } }));
    });
    await context.serviceWorkers()[0].evaluate('stored = null'); // the state of a worker that has just started again
    await openScene(page, '#/scene/d02s1');
    const names = () => page.evaluate(async () => (await (await caches.open('bch-audio')).keys()).map((r) => new URL(r.url).pathname.replace('/bolchaal-hindi/', '')));
    await expect.poll(names, { timeout: 10_000 }).toEqual(['media/old-2.mp3', 'media/old-3.mp3', file]);
  });
});

test.describe('Save-Data', () => {
  const on = () => Object.defineProperty(Object.getPrototypeOf(navigator), 'connection', { configurable: true, get: () => ({ saveData: true }) });

  test('no prefetch, metadata only until Play, and what was played is still cached', async ({ page, context, srv }) => {
    const file = sceneAudio('d17s1');
    await spyAudio(page);
    await page.addInitScript(on);
    await visit(page, srv);
    await context.serviceWorkers()[0].evaluate(on);
    await page.waitForTimeout(2500); // past the idle prefetch
    expect(srv.hits('media/')).toEqual([]);
    srv.rate = SLOW_4G * 2;
    await openScene(page, '#/scene/d17s1');
    expect((await audio(page)).preload).toBe('metadata');
    await page.waitForTimeout(5000); // the whole file would have arrived by now
    const before = srv.sent(file);
    test.info().annotations.push({ type: 'before Play', description: `${before} of ${size(file)}` });
    expect(before).toBeLessThan(size(file) * 0.9);
    srv.rate = 0;
    await page.locator('.play').click();
    await expect.poll(() => time(page)).toBeGreaterThan(0.3);
    await expect.poll(async () => (await cached(page, 'bch-audio', file))?.sha, { timeout: 20_000 }).toBe(sha(file));
    expect(srv.sent(file)).toBeLessThan(size(file) * 1.6);
  });
});

test.describe('offline packs', () => {
  test.beforeEach(async ({ page }) => { await spyAudio(page); });
  const files = (id: string, v: string) => {
    const L = lesson(id);
    return [...new Set<string>([...L.scenes.map((s: any) => 'media/' + s.variants[v].audio), ...L.vocab.filter((w: any) => w.audio).map((w: any) => 'media/' + w.audio)])];
  };

  test('saves one learner variant, shows its size first, asks for persistence in the tap, and plays offline', async ({ page, context, srv }) => {
    await page.addInitScript(() => {
      navigator.storage.persist = async () => { (window as any).__persist = navigator.userActivation.isActive; return true; };
    });
    await visit(page, srv, '#/day/d01');
    const pictures: string[] = lesson('d01').photos;
    expect(pictures.length).toBeGreaterThan(0);
    const bytes = [...files('d01', 'm'), ...pictures].reduce((n, f) => n + size(f), 0);
    await expect(page.locator('#save-hint')).toContainText(`${(bytes / 1e6).toFixed(1)} MB`);
    await save(page).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => (window as any).__persist)).toBe(true);
    const got = new Set(srv.hits('media/').map((x) => x.path));
    for (const f of files('d01', 'm')) expect(got.has(f), f).toBe(true);
    for (const s of lesson('d01').scenes) expect(got.has('media/' + s.variants.f.audio)).toBe(false);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.locator('#storage-info')).toContainText('1 day saved for offline use.');
    await page.keyboard.press('Escape');

    await offline(context);
    await page.reload();
    await go(page, '#/day/d01');
    await expect(page.getByRole('button', { name: 'Remove offline copy' })).toBeVisible();
    await expect.poll(() => page.locator('.day-top .ph img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true); // the day's photo came with the pack
    await openScene(page, '#/scene/d01s1');
    await page.locator('.play').click();
    await atLine(page, 0);
    await expect.poll(() => time(page)).toBeGreaterThan(0.5);
  });

  test('a day saved for a man is not saved for a woman; offline the scene says so and switches back', async ({ page, context, srv }) => {
    await visit(page, srv, '#/day/d01');
    await save(page).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible({ timeout: 30_000 });
    const pick = async (name: string) => {
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.locator(`#settings-form label:has(input[name="variant"][value="${name}"])`).click();
      await page.keyboard.press('Escape');
    };
    await pick('f');
    await expect(save(page)).toBeVisible(); // live, without leaving the page
    await pick('m');
    await expect(page.getByRole('button', { name: 'Remove offline copy' })).toBeVisible();

    await offline(context);
    await openScene(page, '#/scene/d01s2');
    await pick('f');
    const alert = page.locator('.scene-body [role="alert"]');
    await expect(alert).toContainText('saved for a man learner', { timeout: 15_000 });
    await alert.getByRole('button', { name: 'Switch to a man learner' }).click();
    await expect(alert).toHaveCount(0);
    await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
    await page.locator('.play').click();
    await expect.poll(() => time(page)).toBeGreaterThan(0.3);
  });

  test('a save that breaks off is not "saved"; saving again fetches only what is missing', async ({ page, srv }) => {
    await visit(page, srv, '#/day/d01');
    const all = files('d01', 'm');
    const bad = all[4];
    srv.fault = (p) => (p === bad ? { status: 503 } : undefined);
    await save(page).click();
    await expect(page.locator('#save-hint')).toContainText('Couldn\'t save');
    await page.reload();
    await expect(save(page)).toBeVisible();
    const have = await page.evaluate(async () => (await (await caches.open('bch-packs')).keys()).map((r) => new URL(r.url).pathname.replace('/bolchaal-hindi/', '')).filter((p) => p.startsWith('media/')));
    expect(have.length).toBeGreaterThan(0);
    expect(have).not.toContain(bad);
    srv.fault = () => undefined;
    srv.log = [];
    await save(page).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible({ timeout: 30_000 });
    expect(srv.hits('media/').map((x) => x.path).sort()).toEqual(all.filter((f) => !have.includes(f)).sort());
  });

  test('audio already played is taken from the played-audio cache; Remove clears both variants', async ({ page, srv }) => {
    const file = sceneAudio('d01s2');
    await visit(page, srv);
    await openScene(page, '#/scene/d01s2');
    await expect.poll(async () => (await cached(page, 'bch-audio', file))?.size).toBe(size(file));
    srv.log = [];
    await go(page, '#/day/d01');
    await save(page).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible({ timeout: 30_000 });
    expect(srv.hits(file)).toEqual([]);
    expect((await cached(page, 'bch-packs', file))?.sha).toBe(sha(file));
    expect(await cached(page, 'bch-audio', file), 'not stored twice').toBeNull();
    // the woman's version too, then remove
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('bch:settings') || '{}'); localStorage.setItem('bch:settings', JSON.stringify({ ...s, variant: 'f' })); });
    await page.reload();
    srv.log = [];
    await save(page).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible({ timeout: 30_000 });
    expect(srv.hits('media/vocab/'), 'word clips are shared by both variants').toEqual([]);
    await page.getByRole('button', { name: 'Remove offline copy' }).click();
    await expect(save(page)).toBeVisible();
    expect(await page.evaluate(async () => (await (await caches.open('bch-packs')).keys()).length)).toBe(0);
  });

  test('a day saved by the previous version of the app still counts as saved', async ({ page, srv }) => {
    await visit(page, srv);
    const version = JSON.parse(readFileSync('dist/data/course.json', 'utf8')).version;
    await page.evaluate(([version, urls]) => localStorage.setItem('bch:packs', JSON.stringify({ d01: { urls, bytes: 900000, version, at: 1 } })),
      [version, ['data/lessons/d01.json', ...files('d01', 'm'), ...files('d01', 'f')]] as const);
    await page.reload();
    await go(page, '#/day/d01');
    await expect(page.getByRole('button', { name: 'Remove offline copy' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('bch:packs'))).toBeNull();
  });

  test('a day that does not fit on the device is refused before any download', async ({ page, srv }) => {
    await page.addInitScript(() => { navigator.storage.estimate = async () => ({ usage: 0, quota: 100_000 }); });
    await visit(page, srv, '#/day/d01');
    await save(page).click();
    await expect(page.locator('#save-hint')).toContainText('Not enough space');
    expect(srv.hits('media/vocab/')).toEqual([]);
  });

  test('removing a day keeps the word clips that another saved day uses', async ({ page, srv }) => {
    await visit(page, srv, '#/day/d01');
    await save(page).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible({ timeout: 30_000 });
    await go(page, '#/day/d02');
    await expect(page.locator('h1')).toContainText('Day 2');
    await save(page).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible({ timeout: 30_000 });
    await go(page, '#/day/d01');
    await expect(page.locator('h1')).toContainText('Day 1');
    await page.getByRole('button', { name: 'Remove offline copy' }).click();
    await expect(save(page)).toBeVisible();
    const left = await page.evaluate(async () => (await (await caches.open('bch-packs')).keys()).map((r) => new URL(r.url).pathname.replace('/bolchaal-hindi/', '')).filter((p) => p.startsWith('media/')));
    expect(left.sort()).toEqual(files('d02', 'm').sort());
  });

  test('a pack saved while an old cached lesson is on screen holds the new lesson', async ({ page, srv }) => {
    await visit(page, srv, '#/day/d02');
    await page.reload(); // cached by the worker
    await expect(page.locator('h1')).toContainText('Day 2');
    const deployed = (slow: boolean) => (p: string) => (p === 'data/course.json' ? { body: (b: Buffer) => Buffer.from(b.toString().replace(/"version":"\w+"/, '"version":"next"')) }
      : p === 'data/lessons/d02.json' ? { delay: slow ? 6000 : 0, body: (b: Buffer) => Buffer.from(b.toString().replace(/"title_en":"/, '"title_en":"Newer ')) } : undefined);
    srv.fault = deployed(true);
    await page.reload();
    await expect(page.locator('h1')).toContainText('Day 2', { timeout: 6000 });
    srv.fault = deployed(false);
    await save(page).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible({ timeout: 30_000 });
    const pack = await page.evaluate(async () => {
      const c = await caches.open('bch-packs');
      return { version: (await (await c.match('packs/d02-m.json'))!.json()).version, lesson: await (await c.match('data/lessons/d02.json'))!.text() };
    });
    expect(pack.version).toBe('next');
    expect(pack.lesson).toContain('"title_en":"Newer ');
  });

  test('two saves of one day at once (a second tab) download each file once', async ({ page, context, srv }) => {
    await visit(page, srv, '#/day/d01');
    const second = await context.newPage();
    await second.goto(srv.url + '#/day/d01');
    await expect(save(second)).toBeVisible();
    srv.rate = 500_000;
    srv.log = [];
    await save(page).click();
    await expect.poll(() => srv.hits('media/').length).toBeGreaterThan(2);
    await save(second).click();
    for (const p of [page, second]) await expect(p.getByText('Saved on this device.')).toBeVisible({ timeout: 40_000 });
    expect(srv.hits('media/').map((x) => x.path).sort()).toEqual(files('d01', 'm').sort());
  });

  test('a save whose download hangs ends with an error and does not block the next one', async ({ page, srv }) => {
    await page.addInitScript(() => { const real = AbortSignal.timeout; AbortSignal.timeout = (ms) => real.call(AbortSignal, ms / 100); });
    await visit(page, srv, '#/day/d01');
    const bad = files('d01', 'm')[2];
    srv.fault = (p, nth) => (p === bad && nth === 0 ? { delay: 90_000 } : undefined);
    await save(page).click();
    await expect(page.locator('#save-hint')).toContainText('Couldn\'t save', { timeout: 10_000 });
    await save(page).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible({ timeout: 30_000 });
  });
});

test.describe('an update while a tab is open', () => {
  /** An older build: other modules (scene.js needs something only its own util.js has), the same worker under another version */
  function olderBuild() {
    const dir = mkdtempSync(join(tmpdir(), 'bch-old-'));
    cpSync('dist', dir, { recursive: true, filter: (p) => !/dist\/media/.test(p) });
    symlinkSync(join(process.cwd(), 'dist/media'), join(dir, 'media'));
    const edit = (f: string, fn: (t: string) => string) => writeFileSync(join(dir, f), fn(readFileSync(join(dir, f), 'utf8')));
    edit('js/util.js', (t) => `${t}\nexport const onlyInOld = 1;\n`);
    edit('js/scene.js', (t) => `import { onlyInOld } from './util.js';\nwindow.__build = 'old' + onlyInOld;\n${t}`);
    edit('sw.js', (t) => t.replace(/const VERSION = '[^']+'/, "const VERSION = 'older00000'"));
    return dir;
  }
  test('the open tab keeps its own files and opens a scene; a reload brings the new version', async ({ page, srv }) => {
    const dir = olderBuild();
    try {
      srv.root = dir;
      await visit(page, srv);
      srv.root = 'dist';
      // After the live version the new worker stayed "activating" for up to a second before its activate handler ran, and Chromium
      // already sent it the page's requests. Here that second is made certain.
      srv.fault = (path) => (path === 'sw.js' ? { body: (b) => {
        const t = b.toString(), late = t.replace(/(addEventListener\('activate', \(e\) => \{\s*e\.waitUntil\(\(async \(\) => \{)/, '$1 await new Promise((ok) => setTimeout(ok, 1500));');
        if (late === t) throw new Error('the activate handler was not found');
        return Buffer.from(late);
      } } : undefined);
      const version = JSON.parse(readFileSync('dist/data/course.json', 'utf8')).version;
      await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r!.update()).then(() => {}));
      await expect.poll(() => page.evaluate((v) => caches.has(`bch-shell-${v}`), version)).toBe(true);
      const state = () => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => (r!.installing || r!.waiting || r!.active)!.state));
      await expect.poll(state, { intervals: [30] }).toBe('activating');
      await openScene(page, '#/scene/d03s1');
      expect(await page.evaluate(() => (window as any).__build)).toBe('old1');
      await expect(page.getByRole('heading', { name: /didn't load/ })).toHaveCount(0);
      await expect.poll(state).toBe('activated');
      await page.reload();
      await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
      expect(await page.evaluate(() => (window as any).__build)).toBeUndefined();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
