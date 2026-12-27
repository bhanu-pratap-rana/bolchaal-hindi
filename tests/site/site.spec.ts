// The published site: the app is the front page and the earlier site is classic.html.
// Needs both builds: dist (earlier front page) and site (--front app).
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' };
const ready = 'navigator.serviceWorker.ready.then(() => true)';

test('the app is the front page, may be found by search engines, and the earlier site is not', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page.locator('.day-row button')).toHaveCount(20);
  await expect(page.locator('meta[name=robots]')).toHaveCount(0);
  await expect(page.locator('link[rel=manifest]')).toHaveCount(1);
  await page.goto('classic.html');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
  await expect(page.locator('main h1')).toBeVisible();
  expect(errors).toEqual([]);
});

test('about names the voice model and every photograph', async ({ page, request }) => {
  const photos = await (await request.get('data/photos.json')).json();
  await page.goto('./#/about');
  await page.locator('summary', { hasText: 'Voices and videos' }).click();
  await expect(page.getByRole('link', { name: 'Maya 2 Native' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'CC BY 4.0' }).first()).toBeVisible();
  await page.locator('summary', { hasText: 'Photographs' }).click();
  await expect(page.locator('.credits li')).toHaveCount(Array.isArray(photos) ? photos.length : Object.keys(photos).length);
});

test('a second visit without a connection opens Learn, Words and About', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.day-row button')).toHaveCount(20);
  await page.goto('./#/about');
  await expect(page.locator('.team li')).toHaveCount(3);
});

test('someone who used the earlier site gets the app on the next visits, with their progress', async ({ browser }) => {
  let root = 'dist';
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url!, 'http://x').pathname));
    const file = join(root, path.endsWith('/') ? `${path}index.html` : path);
    try { const body = await readFile(file); res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Content-Length': body.length, 'Cache-Control': 'no-cache' }).end(body); } catch { res.writeHead(404).end(); }
  });
  await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); });
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`, context = await browser.newContext(), page = await context.newPage();
  try {
    await page.goto(url);
    await page.evaluate(ready);
    await expect(page.locator('.day-row')).toHaveCount(0);
    await page.evaluate(() => { localStorage.setItem('bch:progress', JSON.stringify({ d01s1: { heard: true } })); localStorage.setItem('bch:last', JSON.stringify({ day: 'd01', scene: 'd01s1' })); });
    root = 'site';
    await expect(async () => { await page.goto('about:blank'); await page.goto(url); await expect(page.locator('.day-row button')).toHaveCount(20, { timeout: 2000 }); }).toPass({ timeout: 20000 });
    await expect(page.locator('.stop').first()).toContainText('1 of 3 steps done');
  } finally { await context.close(); server.closeAllConnections(); server.close(); }
});
