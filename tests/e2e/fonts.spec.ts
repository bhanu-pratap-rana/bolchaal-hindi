import { test, expect, Page } from '@playwright/test';
import { faded } from './scene';

// Five font files, all Anek, and every Hindi string really renders in it.
// CSS.getPlatformFontsForNode reports the font Chromium drew with, so a silent fall back to a system font fails here.

/** Text nodes with Devanagari in them that are on screen, with the fonts used to draw each */
async function hindiFonts(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const n = await page.evaluate(() => {
    for (const old of document.querySelectorAll('[data-hf]')) old.removeAttribute('data-hf'); // a hash route keeps the page
    let k = 0;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const el = t.parentElement!;
      if (!/[\u0900-\u097F]/.test(t.textContent || '') || el.closest('script, style, noscript, option')) continue;
      if (!el.checkVisibility() || !el.getClientRects().length) continue; // a closed day group is not painted, so it has no font
      if (!el.hasAttribute('data-hf')) el.setAttribute('data-hf', String(k++));
    }
    return k;
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  const out: { text: string; fonts: string[] }[] = [];
  for (let i = 0; i < n; i++) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-hf="${i}"]` });
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    const text = await page.locator(`[data-hf="${i}"]`).evaluate((e) => e.textContent!.slice(0, 24));
    out.push({ text, fonts: fonts.map((f) => `${f.familyName}${f.isCustomFont ? '' : ' (system)'}`) });
  }
  await cdp.detach();
  return out;
}

test('every visible Hindi string renders in Anek Devanagari, on home, a scene, Settings and Words', async ({ page }) => {
  const check = async (where: string) => {
    const used = await hindiFonts(page);
    expect(used.length, where).toBeGreaterThan(0);
    expect(used.filter((x) => !x.fonts.some((f) => /^Anek Devanagari/.test(f)) || x.fonts.some((f) => f.endsWith('(system)'))), where).toEqual([]);
  };
  await page.goto('./');
  await page.locator('.cover .hw').first().waitFor();
  await check('home');
  await page.goto('./#/scene/d07s3');
  await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
  await check('scene');
  await page.getByRole('button', { name: 'Settings' }).click();
  await check('settings');
  await page.keyboard.press('Escape');
  await page.goto('./#/words/d07');
  await page.locator('.word').first().waitFor();
  await faded(page);
  await check('words');
});

test('home asks for at most five font files, and the site ships no others', async ({ page }) => {
  await page.goto('./');
  await page.locator('.cover .hw').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() => [...new Set(performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.endsWith('.woff2')))]);
  expect(fonts.length).toBeLessThanOrEqual(5);
  const shell = await (await page.request.get('sw.js')).text();
  expect([...new Set(shell.match(/fonts\/[\w-]+\.woff2/g))].length).toBe(5);
});

test('English and Roman text render in Anek too: a browser drops a face whose weight range has no Hindi partner', async ({ page }) => {
  await page.goto('./#/scene/d07s13');
  await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  for (const selector of ['.line-page .rw', '.line-page .hang-en', '.cast .nm', 'main h1', '.foot h2']) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    expect(fonts.map((f) => [f.isCustomFont, /^Anek/.test(f.familyName)]), `${selector}: ${JSON.stringify(fonts)}`).toEqual(fonts.map(() => [true, true]));
    expect(fonts.length, selector).toBeGreaterThan(0);
  }
});
