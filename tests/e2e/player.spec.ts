import { test, expect, Page } from '@playwright/test';

// Slice 3 (plan step 17 and 6.1): compact player, static player on short viewports, header at 320 px,
// 44 px targets on the scene page, nothing hidden under the player, and per-line announcements only on pause, step and replay.

async function openScene(page: Page, id: string, size?: { width: number; height: number }) {
  if (size) await page.setViewportSize(size);
  await page.goto(`./#/scene/${id}`);
  await expect(page.locator(id.includes('mode=check') ? '.quiz' : '.lines .ln').first()).toBeVisible();
  if (!id.includes('mode=check')) await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
}
const activeIndex = (page: Page) => page.locator('.ln[data-active="true"]').getAttribute('data-i');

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

test.describe('compact player layouts', () => {
  test('phone: two rows of 44 and 56 px, persistent chrome at most 20% of 375x640', async ({ page }) => {
    await openScene(page, 'd07s1', { width: 375, height: 640 });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
    const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
    const [player, row1, row2, play] = [await box('.player'), await box('.player .timeline'), await box('.player .controls'), await box('.play')];
    expect(row1.height).toBe(44);
    expect(row2.height).toBe(56);
    expect(play.width).toBe(56);
    expect(play.height).toBe(56);
    expect(player.height).toBeLessThanOrEqual(110); // rows of 44 + 56, 8 px under Play, a 1 px rule
    expect(row1.y).toBeLessThan(row2.y);
    // the whole first row is the slider's hit area
    const range = await box('.timeline input[type="range"]');
    expect(range.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(range.width - row1.width)).toBeLessThanOrEqual(1);
    // row 2: previous, Play, next, replay line, speed, left to right on one row
    const order = ['Previous line', 'Play', 'Next line', 'Replay this line'];
    const xs: number[] = [];
    for (const name of order) {
      const b = (await page.locator('.player').getByRole('button', { name, exact: true }).boundingBox())!;
      expect(b.y + b.height / 2).toBeCloseTo(row2.y + row2.height / 2, 0);
      xs.push(b.x);
    }
    xs.push((await box('.speed')).x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    // the now-speaking text is one 14 px line with the speaker and the AI-voice label
    const now = page.locator('.player .now');
    await expect(now).toContainText('AI voice');
    const m = await now.evaluate((el) => ({ fs: getComputedStyle(el).fontSize, h: el.getBoundingClientRect().height }));
    expect(m.fs).toBe('14px');
    expect(m.h).toBeLessThanOrEqual(24);
    const chrome = await persistentChrome(page);
    expect(chrome.sum, JSON.stringify(chrome.parts)).toBeLessThanOrEqual(640 * 0.2);
  });

  test('768 to 1279: two rows with a full-width track; one row and the keyboard hint from 1280', async ({ page }) => {
    await openScene(page, 'd07s1', { width: 1024, height: 768 });
    const one = async () => {
      const p = (await page.locator('.player').boundingBox())!;
      const mid = async (sel: string) => { const b = (await page.locator(sel).boundingBox())!; return b.y + b.height / 2; };
      return { h: p.height, play: await mid('.play'), track: await mid('.player .timeline'), speed: await mid('.speed') };
    };
    let r = await one();
    expect(r.h).toBeLessThanOrEqual(112);
    expect(r.play - r.track).toBeGreaterThan(24);
    expect(Math.abs(r.play - r.speed)).toBeLessThanOrEqual(12);
    await expect(page.locator('.player .keys')).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('.player .keys')).toBeVisible();
    r = await one();
    expect(r.h).toBeLessThanOrEqual(92);
    expect(Math.abs(r.play - r.track)).toBeLessThanOrEqual(12);
    expect(Math.abs(r.play - r.speed)).toBeLessThanOrEqual(12);
  });

  test('short viewport (320x256, like 400% zoom): static player under the scene title, no duplicate controls', async ({ page }) => {
    await openScene(page, 'd07s1', { width: 320, height: 256 });
    await expect(page.locator('.play')).toHaveCount(1);
    await expect(page.locator('.player')).toHaveCSS('position', 'static');
    const title = (await page.locator('main h1').boundingBox())!;
    const player = (await page.locator('.player').boundingBox())!;
    const first = (await page.locator('.lines .ln').first().boundingBox())!;
    expect(player.y).toBeGreaterThanOrEqual(title.y + title.height);
    expect(player.y + player.height).toBeLessThanOrEqual(first.y);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
    expect((await persistentChrome(page)).sum).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    // the static player still plays
    await page.locator('.play').click();
    await expect(page.locator('.ln[data-active="true"]')).toHaveAttribute('data-i', '0');
  });
});

test.describe('header and targets', () => {
  for (const path of ['./', './#/scene/d07s1']) {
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
      return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && !el.closest('[hidden], dialog:not([open]), .sr-only') && !el.classList.contains('skip'); })
    .map((el) => {
      let { width: w, height: h } = el.getBoundingClientRect();
      // glossary words and breadcrumb links get their 44 px hit area from a centred ::before
      if (el.matches('.w, .crumbs a')) { const b = getComputedStyle(el, '::before'); w = Math.max(w, parseFloat(b.width) || 0); h = Math.max(h, parseFloat(b.height) || 0); }
      return { el: `${el.tagName.toLowerCase()}.${el.className} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)}"`, w: Math.round(w), h: Math.round(h) };
    })
    .filter((x) => x.w < 44 || x.h < 44));

  for (const size of [{ width: 375, height: 640 }, { width: 1280, height: 800 }]) {
    test(`every control on the scene page is at least 44x44 (${size.width}x${size.height})`, async ({ page }) => {
      await openScene(page, 'd07s3', size); // has glossary words in its lines
      expect(await page.locator('.ln button.w').count()).toBeGreaterThan(0);
      expect(await tooSmall(page)).toEqual([]);
      await openScene(page, 'd07s1?mode=speak', size);
      await page.locator('.play').click();
      await expect(page.getByRole('group', { name: 'Your turn' })).toBeVisible({ timeout: 15_000 });
      expect(await tooSmall(page)).toEqual([]);
      await openScene(page, 'd07s1?mode=check', size);
      expect(await tooSmall(page)).toEqual([]);
    });
  }
});

test.describe('glossary words', () => {
  for (const width of [375, 1280]) {
    test(`a click anywhere in the 44 px hit area opens the word, also below its text (${width})`, async ({ page }) => {
      await openScene(page, 'd07s3', { width, height: 800 });
      const w = page.locator('.ln button.w').first();
      await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0); // the route cross-fade takes clicks while it runs
      for (const dy of [-20, 0, 20]) {
        await w.scrollIntoViewIfNeeded();
        await w.evaluate((e) => e.scrollIntoView({ block: 'center' }));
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
    await openScene(page, 'd07s1?mode=speak');
    await page.locator('.play').click();
    const turn = page.getByRole('group', { name: 'Your turn' });
    await expect(turn).toBeVisible({ timeout: 15_000 });
    await expect(turn.locator('.btn.primary')).toHaveText(['Record myself']);
    await turn.getByRole('button', { name: 'Hear it' }).click();
    await expect(turn.locator('.btn.primary')).toHaveText(['Next line']);
  });

  test('at the end of a scene there is one visible Next scene link; Check shows no "heard" card', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('bch:progress', JSON.stringify({ d07s1: { heard: true } })));
    await openScene(page, 'd07s1');
    await page.locator('.timeline input').evaluate((el: HTMLInputElement) => { el.value = '960'; el.dispatchEvent(new Event('input', { bubbles: true })); });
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
    test(`keyboard focus in the lines stays clear of fixed chrome (${size.width}x${size.height})`, async ({ page }) => {
      await openScene(page, 'd07s3', size);
      await page.locator('main h1').focus();
      let checked = 0;
      for (let k = 0; k < 45; k++) {
        await page.keyboard.press('Tab');
        const r = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          if (!el || !el.closest('.lines, .day-actions, .aside')) return null;
          const b = el.getBoundingClientRect();
          const bar = document.querySelector('.bar')!;
          const top = getComputedStyle(bar).position === 'sticky' ? bar.getBoundingClientRect().bottom : 0;
          const p = document.querySelector('.player')!;
          const bottom = getComputedStyle(p).position === 'fixed' ? p.getBoundingClientRect().top : innerHeight;
          return { name: el.getAttribute('aria-label') || el.textContent, top: b.top, bottom: b.bottom, min: top, max: bottom };
        });
        if (!r) continue;
        checked++;
        expect(r.top, r.name!).toBeGreaterThanOrEqual(r.min - 1);
        expect(r.bottom, r.name!).toBeLessThanOrEqual(r.max + 1);
      }
      expect(checked).toBeGreaterThan(5);
    });
  }

  test('the active line is scrolled clear of the player while playing (375x640)', async ({ page }) => {
    await openScene(page, 'd07s1', { width: 375, height: 640 });
    await page.locator('.play').click();
    await expect.poll(() => activeIndex(page), { timeout: 15_000 }).toBe('3');
    await expect.poll(() => page.evaluate(() => {
      const a = document.querySelector('.ln[data-active="true"]')!.getBoundingClientRect();
      const p = document.querySelector('.player')!.getBoundingClientRect();
      return a.top >= 0 && a.bottom <= p.top + 1;
    }), { timeout: 3000 }).toBe(true);
  });
});

test.describe('announcements and labels', () => {
  test('continuous playback does not announce each line', async ({ page }) => {
    await openScene(page, 'd07s1');
    await recordStatus(page);
    await page.locator('.play').click();
    await expect.poll(() => activeIndex(page), { timeout: 15_000 }).toBe('2');
    expect(await said(page)).toEqual([]);
  });

  test('pause, step and replay announce the line', async ({ page }) => {
    await openScene(page, 'd07s1');
    await recordStatus(page);
    await page.locator('.play').click();
    await expect.poll(() => activeIndex(page), { timeout: 15_000 }).toBe('1');
    await page.getByRole('button', { name: 'Pause' }).click();
    const active = page.locator('.ln[data-active="true"]');
    const en = (await active.locator('.t-en').textContent())!.trim();
    await expect.poll(() => said(page)).toEqual([expect.stringMatching(/^Paused\. /)]);
    expect((await said(page))[0]).toContain(en);
    // a step while paused says who speaks and what the line means
    await page.getByRole('button', { name: 'Next line' }).click();
    await expect(active).toHaveAttribute('data-i', '2');
    const who = (await active.locator('.who-l b').textContent())!.trim();
    const en2 = (await active.locator('.t-en').textContent())!.trim();
    await expect.poll(async () => (await said(page)).at(-1)).toBe(`${who}: ${en2}`);
    // a replay plays audio, so it only says where it is
    await page.getByRole('button', { name: 'Play line 1' }).click();
    await expect.poll(async () => (await said(page)).at(-1)).toMatch(/^Line 1 of 5: /);
    expect(await said(page)).toHaveLength(3);
  });

  test('check mode never announces the line it plays', async ({ page }) => {
    await openScene(page, 'd07s1?mode=check');
    await recordStatus(page);
    await page.getByRole('button', { name: 'Hear the line' }).click();
    await page.waitForTimeout(1200);
    expect(await said(page)).toEqual([]);
  });

  test('while playing, the player names the speaker with the AI-voice label', async ({ page }) => {
    await openScene(page, 'd07s1');
    await page.locator('.play').click();
    await expect(page.locator('.ln[data-active="true"]')).toHaveAttribute('data-i', '0');
    const who = (await page.locator('.ln[data-active="true"] .who-l b').textContent())!.trim();
    const now = page.locator('.player .now');
    await expect(now.locator('.nn')).toHaveText(who);
    await expect(now.locator('.nv')).toHaveText(/, AI voice$/);
    await expect(now.locator('.nv')).toBeVisible();
    await expect(now.locator('svg.mk')).toHaveAttribute('aria-hidden', 'true');
  });

  test('"Finished" stays at the end of the scene; it is not replaced by "Paused"', async ({ page }) => {
    await openScene(page, 'd07s1');
    await page.locator('.timeline input').evaluate((el: HTMLInputElement) => { el.value = '960'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.locator('.play').click();
    await expect(page.locator('.player .nl')).toHaveText('Finished', { timeout: 10_000 });
    await page.waitForTimeout(400);
    await expect(page.locator('.player .nl')).toHaveText('Finished');
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  });

  test('keyboard shortcuts and lock-screen controls still drive the player', async ({ page }) => {
    await openScene(page, 'd07s1');
    await page.locator('main h1').click();
    await page.keyboard.press('l');
    await expect(page.locator('.ln[data-active="true"]')).toHaveAttribute('data-i', '1');
    await page.keyboard.press('j');
    await expect(page.locator('.ln[data-active="true"]')).toHaveAttribute('data-i', '0');
    await page.keyboard.press('r');
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(await page.evaluate(() => navigator.mediaSession?.metadata?.title)).toBe(await page.locator('main h1').textContent());
  });
});
