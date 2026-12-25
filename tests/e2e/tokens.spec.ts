import { test, expect } from '@playwright/test';
import { allLines } from './scene';

// Plan step 14: tokens, type scale, 14 px floor, Hindi line boxes. Assertions read computed styles from the built site.
const SCENE = './#/scene/d07s13';

test('dialogue Hindi follows the type scale and keeps a line box of at least 1.4 times the font size', async ({ page }) => {
  await page.goto(SCENE);
  const t = (await allLines(page)).first().locator('.t-hi');
  const m = await t.evaluate((el) => { const c = getComputedStyle(el); return { fs: parseFloat(c.fontSize), lh: parseFloat(c.lineHeight), fam: c.fontFamily, wt: c.fontWeight, h: el.getBoundingClientRect().height, ov: c.overflow }; });
  expect(m.fs).toBe(22);
  expect(m.lh / m.fs).toBeGreaterThanOrEqual(1.4); // Anek's signs above and below need 1.32
  expect(m.h).toBeGreaterThanOrEqual(m.fs * 1.4);
  expect(m.fam).toContain('Anek');
  // the Roman is for learners who cannot read the Hindi: never small beside it
  const px = (sel: string) => page.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(await px('.ln .t-ro')).toBeGreaterThanOrEqual(18);
  expect(await px('.line-page .hang-ro')).toBeGreaterThanOrEqual((page.viewportSize()?.width ?? 1366) < 768 ? 22 : 26); // on the sheet, beside the large Hindi
  expect(m.ov).not.toBe('hidden');
});

test('no visible text is smaller than 14 px', async ({ page }) => {
  for (const path of ['./', './#/day/d07', SCENE, './#/words/d07']) {
    await page.goto(path);
    await page.locator('main h1').first().waitFor();
    const small = await page.evaluate(() => {
      const out: string[] = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const el = n.parentElement; const txt = (n.textContent || '').trim();
        if (!el || !txt || el.closest('[hidden],dialog:not([open]),.sr-only,script,style,noscript')) continue;
        const r = el.getBoundingClientRect(); const c = getComputedStyle(el);
        if (!r.width || !r.height || c.visibility === 'hidden' || c.display === 'none') continue;
        if (parseFloat(c.fontSize) < 14) out.push(`${el.className || el.tagName}: ${c.fontSize} "${txt.slice(0, 20)}"`);
      }
      return out;
    });
    expect(small, path).toEqual([]);
  }
});

test('colour tokens resolve in light and dark, and the dark theme attribute matches the media query', async ({ page }) => {
  const read = () => page.evaluate(() => Object.fromEntries(['bg', 'text', 'hot', 'on-hot', 'move', 'line', 's2', 's4'].map((k) => [k, getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim().toUpperCase()])));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  expect(await read()).toMatchObject({ bg: '#F3F5FA', hot: '#FF5B2E', 'on-hot': '#0A1033', move: '#FFC233', line: '#6F79A0' });
  await page.emulateMedia({ colorScheme: 'dark' });
  const viaMedia = await read();
  expect(viaMedia).toMatchObject({ bg: '#0A1033', hot: '#FF5B2E', 'on-hot': '#0A1033', move: '#E8AC22', line: '#7C87B8' });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  expect(await read()).toEqual(viaMedia);
});

test('each part of the course prints on its own colour, and the scene stays ink in the light theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const seen = new Set<string>();
  for (const id of ['d01', 'd07', 'd12', 'd18']) {
    await page.goto(`./#/day/${id}`);
    await expect(page.locator('main h1')).toContainText(`Day ${Number(id.slice(1))}`);
    seen.add(await page.locator('.day-top').evaluate((el) => getComputedStyle(el).backgroundColor));
  }
  expect(seen.size).toBe(4);
  await page.goto(SCENE);
  await page.locator('.line-page').first().waitFor();
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(10, 16, 51)');
});

test('orange is for the action only: a plain button is not orange, the main one is, with ink text', async ({ page }) => {
  await page.goto('./#/day/d07');
  await page.locator('.day-top .btn.hot').first().waitFor();
  const hot = await page.locator('.day-top .btn.hot').first().evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.color]; });
  expect(hot).toEqual(['rgb(255, 91, 46)', 'rgb(10, 16, 51)']);
  await page.evaluate(() => { const b = document.createElement('button'); b.className = 'btn'; b.id = 'probe'; b.textContent = 'x'; document.body.append(b); });
  expect(await page.locator('#probe').evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgb(255, 91, 46)');
});

test('the badge is never stretched, in the masthead or in the footer', async ({ page }) => {
  await page.goto('./#/about');
  await page.locator('main h1').waitFor();
  for (const img of await page.locator('img[src*="badge"]').all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    const r = await img.evaluate((i: HTMLImageElement) => ({ box: i.offsetWidth / i.offsetHeight, art: i.naturalWidth / i.naturalHeight }));
    expect(Math.abs(r.box - r.art)).toBeLessThan(0.02);
  }
});
