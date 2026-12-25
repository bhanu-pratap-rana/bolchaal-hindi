import { test, expect, Page } from '@playwright/test';

// Slice 2: ruled dialogue rows, speaker row, cast strip and the decorative day picture.

async function openScene(page: Page, id: string) {
  await page.goto(`./#/scene/${id}`);
  await expect(page.locator('.lines .ln').first()).toBeVisible();
  await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
}

test.describe('dialogue rows', () => {
  test('the first line fits the 375x640 viewport, between the header and the player', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 640 });
    await openScene(page, 'd17s1'); // longest first line in the course (98 Hindi characters)
    const first = page.locator('.ln').first();
    const bar = (await page.locator('.bar').boundingBox())!;
    await first.evaluate((el, barH) => { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -barH); }, bar.height);
    const box = (await first.boundingBox())!;
    const player = (await page.locator('.player').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(box.y).toBeGreaterThanOrEqual(bar.height - 1);
    expect(box.y + box.height).toBeLessThanOrEqual(player.y);
    // nothing inside the row is clipped
    const clipped = await first.evaluate((li) => [...li.querySelectorAll('.t-hi, .t-ro, .t-en, .who-l')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > li.getBoundingClientRect().right + 1).length);
    expect(clipped).toBe(0);
  });

  test('arriving from Start at 375x640, the first Hindi line is on screen above the player, with no banner', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 640 });
    await page.goto('./');
    await page.getByRole('link', { name: 'Start day 1' }).click();
    await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
    await expect(page.locator('#preview-banner')).toBeHidden();
    expect(await page.evaluate(() => scrollY)).toBe(0);
    const hi = (await page.locator('.ln .t-hi').first().boundingBox())!;
    expect(hi.y + hi.height).toBeLessThanOrEqual((await page.locator('.player').boundingBox())!.y);
  });

  test('on phones the cast strip, with every AI-voice label, sits in the voice note; from 768 px it is under the title', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openScene(page, 'd01s1');
    const cast = page.locator('.cast');
    await expect(page.locator('.aside .cast')).toBeVisible();
    for (const v of await cast.locator('.vn').all()) await expect(v).toContainText('AI voice');
    expect(await cast.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('.scene-head .cast')).toBeVisible();
    await expect(cast).toHaveCount(1);
  });

  test('at 1280 the Hindi has at least 440 px, and the first line is above the player', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openScene(page, 'd01s1');
    const hi = (await page.locator('.ln .t-hi').first().boundingBox())!;
    expect(hi.width).toBeGreaterThanOrEqual(440);
    if (await page.locator('#preview-banner').isVisible()) await page.getByRole('button', { name: 'Got it' }).click();
    const en = (await page.locator('.ln .t-hi').first().boundingBox())!;
    expect(en.y + en.height).toBeLessThanOrEqual((await page.locator('.player').boundingBox())!.y);
  });

  for (const [name, w, h] of [['phone', 375, 640], ['wide phone', 412, 915], ['laptop', 1280, 800]] as const) {
    test(`d17s1 has no horizontal overflow (${name}), for both learner variants`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      for (const variant of ['m', 'f']) {
        await page.addInitScript((v) => localStorage.setItem('bch:settings', JSON.stringify({ variant: v })), variant);
        await openScene(page, 'd17s1');
        const over = await page.evaluate(() => ({
          page: document.documentElement.scrollWidth - innerWidth,
          rows: [...document.querySelectorAll('.ln')].filter((r) => r.scrollWidth > r.clientWidth + 1).length,
        }));
        expect(over.page).toBeLessThanOrEqual(0);
        expect(over.rows).toBe(0);
      }
    });
  }

  test('speaker row: mark, name, and visible 44 px play-line and report buttons with the same names', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openScene(page, 'd01s1');
    const row = page.locator('.ln').first();
    await expect(row.locator('.spk .mk')).toHaveAttribute('aria-hidden', 'true');
    await expect(row.locator('.who-l b')).toHaveText('You (Traveller)');
    for (const name of ['Play line 1', 'Report a problem with line 1']) {
      const b = row.getByRole('button', { name });
      await expect(b).toBeVisible();
      const box = (await b.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    // two roles never share a mark shape
    const shapes = await page.locator('.cast .mk').evaluateAll((els) => els.map((e) => e.innerHTML));
    expect(new Set(shapes).size).toBe(shapes.length);
    // cast strip keeps the "<voice>, AI voice" label
    await expect(page.locator('.cast .vn').first()).toContainText('AI voice');
  });

  test('the active line gets a left bar in the speaker colour', async ({ page }) => {
    await openScene(page, 'd01s1');
    await page.locator('.play').click();
    const active = page.locator('.ln[data-active="true"]');
    await expect(active).toHaveAttribute('data-i', '0');
    // Slice 4: the bar is a 3 px ::after layer (it grows by transform in the handoff), no longer an inset box-shadow
    const bar = () => active.evaluate((el) => {
      const b = getComputedStyle(el, '::after');
      const probe = document.createElement('i'); probe.style.color = 'var(--c)'; el.append(probe);
      const c = getComputedStyle(probe).color; probe.remove();
      return { w: b.width, left: b.left, full: ['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(b.transform), color: b.backgroundColor === c,
        tall: Math.abs(parseFloat(b.height) - (el.getBoundingClientRect().height - parseFloat(getComputedStyle(el).borderTopWidth))) <= 1 };
    });
    await expect.poll(bar).toEqual({ w: '3px', left: '0px', full: true, color: true, tall: true });
  });
});

// Pictures left the scene pages: one per day, beside the scenes, from 1280 px.
test.describe('day picture', () => {
  const openDay = async (page: Page, id: string) => { await page.goto(`./#/day/${id}`); await expect(page.locator('main h1')).toContainText('Day'); };

  test('scenes have no picture, phones never request one, the day page shows one from 1280 px', async ({ page }) => {
    const art: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/art/') && !r.serviceWorker()) art.push(r.url()); });
    await page.setViewportSize({ width: 375, height: 640 });
    await openDay(page, 'd01');
    await expect(page.locator('.day-art img')).toHaveCount(0);
    await openScene(page, 'd01s1');
    expect(art).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('.scene img')).toHaveCount(0);
    expect(art).toEqual([]);
    await openDay(page, 'd01');
    await expect(page.locator('.day-art img')).toHaveCount(1);
  });

  test('a mapped day shows a decorative, lazy, aria-hidden picture; an unmapped one shows none', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openDay(page, 'd01');
    const img = page.locator('.day-art img');
    await expect(img).toHaveAttribute('alt', '');
    await expect(img).toHaveAttribute('loading', 'lazy');
    await expect(page.locator('.day-art')).toHaveAttribute('aria-hidden', 'true');
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    await openDay(page, 'd17'); // not mapped yet in content/scene-settings.json
    await expect(page.locator('main h1')).toContainText('Day 17');
    await expect(page.locator('.day-art')).toHaveCount(0);
  });

  test('"Hide pictures" in Settings removes it at once and is remembered', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openDay(page, 'd01');
    await expect(page.locator('.day-art img')).toHaveCount(1);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel('Hide pictures').check();
    await expect(page.locator('.day-art img')).toHaveCount(0);
    await expect(page.locator('body')).toHaveAttribute('data-pictures', 'off');
    await page.reload();
    await expect(page.locator('.scene-card').first()).toBeVisible();
    await expect(page.locator('.day-art img')).toHaveCount(0);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByLabel('Hide pictures')).toBeChecked();
    await page.getByLabel('Hide pictures').uncheck();
    await expect(page.locator('.day-art img')).toHaveCount(1);
  });

  test('Save-Data hides the picture without a setting', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }));
    await openDay(page, 'd01');
    await expect(page.locator('.scene-card').first()).toBeVisible();
    await expect(page.locator('.day-art img')).toHaveCount(0);
  });
});
