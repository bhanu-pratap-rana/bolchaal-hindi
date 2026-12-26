import { test, expect, Page } from '@playwright/test';
import { noNotice, activeIndex, allLines, answer, atLine, closeList, drag, nextQuestion, openScene, seekTo, sheet, still, topSheet, turnOf } from './scene';

// The dock at the foot of the scene: the sound of the whole scene, its keys and the three ways to practise, all in reach of
// a thumb; static on very short windows; 44 px targets; nothing hidden under it; announcements only on pause, step and replay.

/** Height of every fixed or sticky element that is on screen: the chrome a learner reads around */
const persistentChrome = (page: Page) => page.evaluate(() => {
  const parts: { el: string; h: number }[] = [];
  for (const el of document.querySelectorAll<HTMLElement>('body *')) {
    const c = getComputedStyle(el);
    if (c.position !== 'fixed' && c.position !== 'sticky') continue;
    if (el.closest('[hidden]') || c.display === 'none' || c.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    const h = Math.min(innerHeight, r.bottom) - Math.max(0, r.top);
    if (h > 0 && r.width > 0) parts.push({ el: el.className || el.tagName, h });
  }
  return { sum: parts.reduce((a, p) => a + p.h, 0), parts };
});

/** Record every text the role="status" region announces from now on */
const recordStatus = (page: Page) => page.evaluate(() => {
  const w = window as any;
  w.__said = [];
  new MutationObserver(() => { const t = document.getElementById('status')!.textContent!.trim(); if (t) w.__said.push(t); })
    .observe(document.getElementById('status')!, { childList: true, characterData: true, subtree: true });
});
const said = (page: Page) => page.evaluate(() => (window as any).__said as string[]);

test.describe('the dock', () => {
  for (const size of [{ width: 375, height: 640 }, { width: 390, height: 844 }, { width: 768, height: 1024 }]) {
    test(`sheet, sound, keys and modes share one screen, keys in the lower part of it (${size.width}x${size.height})`, async ({ page }) => {
      await noNotice(page);
      await openScene(page, 'd07s13', size);
      const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
      const [pile, wave, keys, modes, play] = [await box('.pile'), await box('.timeline'), await box('.controls'), await box('.modes'), await box('.play')];
      expect(pile.height).toBeGreaterThanOrEqual(230);
      expect(pile.y + pile.height).toBeLessThanOrEqual(wave.y);
      expect(wave.y + wave.height).toBeLessThanOrEqual(keys.y + 1);
      expect(keys.y + keys.height).toBeLessThanOrEqual(modes.y + 1);
      expect(modes.y + modes.height).toBeLessThanOrEqual(size.height);
      expect(play.y).toBeGreaterThan(size.height * 0.6);
      expect(play.width).toBeGreaterThanOrEqual(62);
      // the whole row of bars is the slider
      const range = await box('.timeline input[type="range"]');
      expect(range.height).toBeGreaterThanOrEqual(44);
      expect(Math.abs(range.width - wave.width)).toBeLessThanOrEqual(1);
      // one row of plain keys, in this order
      const xs: number[] = [];
      for (const sel of ['.speed', '.repeat', '.prev', '.play', '.next', '.eng', '.list']) {
        const b = await box(`.controls ${sel}`);
        expect(Math.abs(b.y + b.height / 2 - keys.y - keys.height / 2), sel).toBeLessThanOrEqual(6);
        xs.push(b.x);
      }
      expect([...xs].sort((a, b) => a - b)).toEqual(xs);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
    });
  }

  test('from 1100 px everything fits the window: photo, sheet, keys, and the list that scrolls by itself', async ({ page }) => {
    await noNotice(page);
    for (const [width, height] of [[1100, 700], [1280, 720], [1440, 900]]) {
      await openScene(page, 'd17s1', { width, height });
      for (const sel of ['.pile', '.play', '.line-list', '.modes', '.scene-photo', 'main h1']) {
        const b = (await page.locator(sel).boundingBox())!;
        expect(b.y, `${sel} at ${width}`).toBeGreaterThanOrEqual(0);
        expect(b.y + b.height, `${sel} at ${width}`).toBeLessThanOrEqual(height + 1);
      }
      expect(await page.locator('.lines').evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
    }
  });

  test('short viewport (320x256, like 400% zoom): nothing is fixed, the scene scrolls and still plays', async ({ page }) => {
    await openScene(page, 'd07s13', { width: 320, height: 256 });
    await expect(page.locator('.play')).toHaveCount(1);
    await expect(page.locator('.dock')).toHaveCSS('position', 'static');
    const title = (await page.locator('main h1').boundingBox())!;
    expect((await page.locator('.player').boundingBox())!.y).toBeGreaterThanOrEqual(title.y + title.height);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
    expect((await persistentChrome(page)).sum).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.locator('.play').click();
    await atLine(page, 0);
  });

  test('speed goes 1, 0.85, 0.7 and round again, and the voice follows', async ({ page }) => {
    await openScene(page, 'd07s13');
    await page.locator('.play').click();
    const key = page.locator('.speed');
    await expect(key).toHaveAttribute('data-rate', '1');
    for (const rate of ['0.85', '0.7', '1']) { await key.click(); await expect(key).toHaveAttribute('data-rate', rate); await expect(key).toContainText(`${rate}×`); }
  });

  test('Repeat holds one line until it is switched off', async ({ page }) => {
    await openScene(page, 'd07s13');
    await page.getByRole('button', { name: 'Next line' }).click();
    const key = page.getByRole('button', { name: 'Repeat this line' });
    await key.click();
    await expect(key).toHaveAttribute('aria-pressed', 'true');
    // the head jumps back at least once and never leaves the line
    await page.evaluate(() => { const w = window as any, r = document.querySelector<HTMLInputElement>('.timeline input')!; w.__back = 0; w.__lines = []; let was = 0;
      setInterval(() => { const v = Number(r.value); if (v < was - 5) w.__back++; was = v; w.__lines.push(document.querySelector<HTMLElement>('.stage')!.dataset.line); }, 30); });
    await expect.poll(() => page.evaluate(() => (window as any).__back), { timeout: 20_000 }).toBeGreaterThan(0);
    expect(await page.evaluate(() => [...new Set((window as any).__lines)])).toEqual(['1']);
    await key.click();
    await expect(key).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 15_000 });
  });

  test('the English can be switched off and on', async ({ page }) => {
    await openScene(page, 'd07s13');
    const key = page.getByRole('button', { name: 'EN: show English' });
    await expect(topSheet(page).locator('.hang-en')).toBeVisible();
    await key.click();
    await expect(key).toHaveAttribute('aria-pressed', 'false');
    await expect(topSheet(page).locator('.hang-en')).toBeHidden();
    await key.click();
    await expect(topSheet(page).locator('.hang-en')).toBeVisible();
  });
});

test.describe('header and targets', () => {
  for (const path of ['./', './#/scene/d07s13']) {
    test(`header fits 320 px with the Preview control (${path})`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      await page.locator('main h1').first().waitFor();
      await expect(page.locator('.preview-chip')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      const out = await page.locator('.bar').evaluate((bar) => [...bar.querySelectorAll<HTMLElement>('a, button')]
        .filter((el) => el.getBoundingClientRect().width > 0)
        .map((el) => { const r = el.getBoundingClientRect(); return { t: el.textContent!.trim(), l: r.left, r: r.right, w: r.width, h: r.height }; })
        .filter((b) => b.l < 0 || b.r > 320 || b.w < 44 || b.h < 44));
      expect(out).toEqual([]);
    });
  }

  const tooSmall = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]:not([tabindex="-1"])')]
    .filter((el) => { const c = getComputedStyle(el); const r = el.getBoundingClientRect();
      return !el.closest('[inert]') && !el.matches('.lane input') && r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && !el.closest('[hidden], dialog:not([open]), .sr-only') && !el.classList.contains('skip'); })
    .map((el) => {
      let { width: w, height: h } = el.getBoundingClientRect();
      // glossary words and breadcrumb links get their 44 px hit area from a centred ::before
      if (el.matches('.hw, .crumbs a')) { const b = getComputedStyle(el, '::before'); w = Math.max(w, parseFloat(b.width) || 0); h = Math.max(h, parseFloat(b.height) || 0); }
      return { el: `${el.tagName.toLowerCase()}.${el.className} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)}"`, w: Math.round(w), h: Math.round(h) };
    })
    .filter((x) => x.w < 44 || x.h < 44));

  for (const size of [{ width: 375, height: 640 }, { width: 1280, height: 800 }]) {
    test(`every control on the scene page is at least 44x44 (${size.width}x${size.height})`, async ({ page }) => {
      await openScene(page, 'd07s3', size); // has glossary words in its lines
      expect(await page.locator('.line-page button.hw').count()).toBeGreaterThan(0);
      await allLines(page);
      expect(await tooSmall(page)).toEqual([]);
      await closeList(page);
      expect(await tooSmall(page)).toEqual([]);
      await openScene(page, 'd07s13?mode=speak', size);
      await page.locator('.play').click();
      await expect(page.getByRole('group', { name: 'Your turn' })).toBeVisible({ timeout: 15_000 });
      expect(await tooSmall(page)).toEqual([]);
      await openScene(page, 'd07s13?mode=check', size);
      expect(await tooSmall(page)).toEqual([]);
    });
  }
});

test.describe('glossary words', () => {
  for (const width of [375, 1280]) {
    test(`a click anywhere in the 44 px hit area opens the word, also below its text (${width})`, async ({ page }) => {
      await openScene(page, 'd07s3', { width, height: 800 });
      const w = page.locator('.line-page button.hw').first();
      const i = Number(await w.evaluate((e) => e.closest('.line-page')!.getAttribute('data-i')));
      for (let k = 0; k < i; k++) await page.keyboard.press('l');
      await still(page);
      for (const dy of [-20, 0, 20]) {
        const b = (await w.boundingBox())!;
        await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2 + dy);
        await expect(page.locator('#gloss'), `offset ${dy}`).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#gloss')).toBeHidden();
      }
    });
  }
});

test.describe('one next step at a time', () => {
  test('a Speak turn has one primary button: Record myself, then Next line once the model was heard', async ({ page }) => {
    await openScene(page, 'd07s13?mode=speak');
    await page.locator('.play').click();
    const turn = page.getByRole('group', { name: 'Your turn' });
    await expect(turn).toBeVisible({ timeout: 15_000 });
    await expect(turn.locator('.btn.hot')).toHaveText(['Record myself']);
    await turn.getByRole('button', { name: 'Hear it' }).click();
    await expect(turn.locator('.btn.hot')).toHaveText(['Next line']);
  });

  test('at the end of a scene there is one visible Next scene link; Check shows no "heard" card', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('bch:progress', JSON.stringify({ d07s13: { heard: true } })));
    await openScene(page, 'd07s13');
    await seekTo(page, 960);
    await page.locator('.play').click();
    await expect(page.locator('.end-card')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('link', { name: 'Next scene' })).toHaveCount(1);
    await page.getByRole('button', { name: 'Check my listening' }).click();
    await expect(page.locator('.done-card')).toHaveCount(0);
    // while the questions run there is no way onward to press by mistake
    await expect(page.locator('.quiz')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Next scene' })).toHaveCount(0);
  });
});

test.describe('nothing hides under the player or the header', () => {
  for (const size of [{ width: 375, height: 640 }, { width: 1280, height: 800 }]) {
    test(`keyboard focus below the stage stays clear of fixed chrome (${size.width}x${size.height})`, async ({ page }) => {
      await openScene(page, 'd07s3', size);
      await page.locator('main h1').focus();
      let checked = 0;
      for (let k = 0; k < 60; k++) {
        await page.keyboard.press('Tab');
        const r = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          if (!el || !el.closest('.aside, .scene-nav')) return null;
          const b = el.getBoundingClientRect();
          const bar = document.querySelector('.bar')!;
          const top = getComputedStyle(bar).position === 'sticky' ? bar.getBoundingClientRect().bottom : 0;
          const p = document.querySelector('.dock')!;
          const bottom = getComputedStyle(p).position === 'fixed' ? p.getBoundingClientRect().top : innerHeight;
          return { name: el.getAttribute('aria-label') || el.textContent, top: b.top, bottom: b.bottom, min: top, max: bottom };
        });
        if (!r) continue;
        checked++;
        expect(r.top, r.name!).toBeGreaterThanOrEqual(r.min - 1);
        expect(r.bottom, r.name!).toBeLessThanOrEqual(r.max + 1);
      }
      expect(checked).toBeGreaterThan(2);
    });
  }

});

test.describe('announcements and labels', () => {
  test('continuous playback does not announce each line', async ({ page }) => {
    await openScene(page, 'd07s13');
    await recordStatus(page);
    await page.locator('.play').click();
    await expect.poll(() => activeIndex(page), { timeout: 15_000 }).toBe('2');
    expect(await said(page)).toEqual([]);
  });

  test('pause, step and replay announce the line', async ({ page }) => {
    await openScene(page, 'd07s13');
    await recordStatus(page);
    await page.locator('.play').click();
    await expect.poll(() => activeIndex(page), { timeout: 15_000 }).toBe('1');
    await page.getByRole('button', { name: 'Pause' }).click();
    const { lines } = (await (await page.request.get('data/lessons/d07.json')).json()).scenes[0];
    const en = lines[1].en;
    await expect.poll(() => said(page)).toEqual([expect.stringMatching(/^Paused\. /)]);
    expect((await said(page))[0]).toContain(en);
    // a step while paused says who speaks and what the line means
    await page.getByRole('button', { name: 'Next line' }).click();
    await atLine(page, 2);
    const who = (await page.locator('.cast .who[data-on="true"] .nm').textContent())!.trim();
    await expect.poll(async () => (await said(page)).at(-1)).toBe(`${who}: ${lines[2].en}`);
    // a replay plays audio, so it only says where it is
    await page.keyboard.press('r');
    await expect.poll(async () => (await said(page)).at(-1)).toMatch(/^Line 3 of 7: /);
    expect(await said(page)).toHaveLength(3);
  });

  test('check mode never announces the line it plays', async ({ page }) => {
    await openScene(page, 'd07s13?mode=check');
    await recordStatus(page);
    await page.getByRole('button', { name: 'Hear the line' }).click();
    await page.waitForTimeout(1200);
    expect(await said(page)).toEqual([]);
  });

  test('the tab of the speaker who is heard belongs to the sheet; every tab says "AI voice"', async ({ page }) => {
    await openScene(page, 'd07s13');
    await page.locator('.play').click();
    for (const i of [0, 1]) {
      await atLine(page, i);
      const name = (await sheet(page, i).getAttribute('aria-label'))!.split(', ').slice(1).join(', ');
      const on = page.locator('.cast .who[data-on="true"]');
      await expect(on).toHaveCount(1);
      await expect(on).toHaveAttribute('data-speaking', 'true');
      await expect(on.locator('.nm')).toHaveText(name);
      await expect(on.locator('.vn')).toHaveText(/, AI voice$/);
      await expect(on.locator('.vn')).toBeVisible();
    }
  });

  test('"Finished" stays at the end of the scene; it is not replaced by "Paused"', async ({ page }) => {
    await openScene(page, 'd07s13');
    await seekTo(page, 960);
    await page.locator('.play').click();
    await expect(page.locator('.player .now')).toHaveAttribute('data-state', 'finished', { timeout: 10_000 });
    await page.waitForTimeout(400);
    await expect(page.locator('.player .now')).toHaveAttribute('data-state', 'finished');
    await expect(page.getByRole('heading', { name: 'Scene done' }).or(page.getByRole('heading', { name: 'End of the scene' }))).toBeVisible();
    await page.getByRole('button', { name: 'Again' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await atLine(page, 0);
  });

  test('keyboard shortcuts and lock-screen controls still drive the player', async ({ page }) => {
    await openScene(page, 'd07s13');
    await page.locator('main h1').click();
    await page.keyboard.press('l');
    await atLine(page, 1);
    await page.keyboard.press('j');
    await atLine(page, 0);
    await page.keyboard.press('r');
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(await page.evaluate(() => navigator.mediaSession?.metadata?.title)).toBe(await page.locator('main h1').textContent());
  });
});
