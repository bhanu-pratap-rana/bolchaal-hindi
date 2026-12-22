import { test, expect } from '@playwright/test';

// Plan step 14: tokens, type scale, 14 px floor, Hindi line boxes. Assertions read computed styles from the built site.
const SCENE = './#/scene/d07s1';

test('dialogue Hindi follows the type scale and keeps a line box of at least 1.5 times the font size', async ({ page }) => {
  await page.goto(SCENE);
  const t = page.locator('.ln .t-hi').first();
  await t.waitFor();
  const m = await t.evaluate((el) => { const c = getComputedStyle(el); return { fs: parseFloat(c.fontSize), lh: parseFloat(c.lineHeight), fam: c.fontFamily, wt: c.fontWeight, h: el.getBoundingClientRect().height, ov: c.overflow }; });
  const phone = (page.viewportSize()?.width ?? 1366) < 768;
  expect(m.fs).toBe(phone ? 22 : 24);
  expect(m.lh / m.fs).toBeGreaterThanOrEqual(1.5);
  expect(m.h).toBeGreaterThanOrEqual(m.fs * 1.5);
  expect(m.fam).toContain('Tiro Devanagari Hindi');
  expect(m.wt).toBe('400');
  expect(m.ov).not.toBe('hidden');
});

test('Hindi interface strings render at Mukta 600', async ({ page }) => {
  await page.goto('./');
  await page.locator('main h1').first().waitFor();
  const bad = await page.evaluate(() => [...document.querySelectorAll('.hi-ui[lang="hi"]')].map((el) => { const c = getComputedStyle(el); return { t: el.textContent, f: c.fontFamily.split(',')[0], w: c.fontWeight }; }).filter((x) => x.w !== '600' || !x.f.includes('Mukta')));
  expect(bad).toEqual([]);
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
  const read = () => page.evaluate(() => Object.fromEntries(['kaagaz', 'panna', 'syahi', 'neel', 'rekha-ui', 'hartal-soft', 's2', 's4'].map((k) => [k, getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim().toUpperCase()])));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  expect(await read()).toMatchObject({ kaagaz: '#F4F5F9', neel: '#2B3A9E', 'rekha-ui': '#7A83A6', s2: '#1F5F99', s4: '#7A4A21' });
  await page.emulateMedia({ colorScheme: 'dark' });
  const viaMedia = await read();
  expect(viaMedia).toMatchObject({ kaagaz: '#10162F', neel: '#9AA8FF', 'rekha-ui': '#7C86B5', s2: '#7CC4F5', s4: '#E3A982' });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  expect(await read()).toEqual(viaMedia);
});

test('control borders use the 3:1 rule colour, not the decorative one', async ({ page }) => {
  await page.goto('./');
  await page.locator('main h1').first().waitFor();
  await page.evaluate(() => { const b = document.createElement('button'); b.className = 'btn'; b.id = 'probe'; b.textContent = 'x'; document.body.append(b); });
  const btn = page.locator('#probe');
  const [border, ui, deco] = await Promise.all([
    btn.evaluate((el) => getComputedStyle(el).borderTopColor),
    page.evaluate(() => { const d = document.createElement('i'); d.style.color = 'var(--rekha-ui)'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }),
    page.evaluate(() => { const d = document.createElement('i'); d.style.color = 'var(--rekha)'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }),
  ]);
  expect(border).toBe(ui);
  expect(border).not.toBe(deco);
});
