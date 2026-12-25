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
    await page.getByRole('button', { name: 'Hand it over' }).click();
    await page.getByRole('link', { name: 'Go on with the conversation' }).click();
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

  test('the line being spoken lies on a white sheet with ink text, whatever the theme; no coloured side bar', async ({ page }) => {
    await openScene(page, 'd01s1');
    await page.locator('.play').click();
    const active = page.locator('.ln[data-active="true"]');
    await expect(active).toHaveAttribute('data-i', '0');
    await expect(page.locator('.ln.on-page')).toHaveCount(1);
    const c = await active.evaluate((el) => { const s = getComputedStyle(el); return { bg: s.backgroundColor, ink: getComputedStyle(el.querySelector('.t-hi')!).color, left: s.borderLeftWidth, side: getComputedStyle(el, '::after').content }; });
    expect(c).toEqual({ bg: 'rgb(255, 255, 255)', ink: 'rgb(10, 16, 51)', left: '0px', side: 'none' });
  });
});

// Photographs: one per day, shared by its scenes, with a credit; off with "Hide pictures" and with Save-Data.
test.describe('photographs', () => {
  const openDay = async (page: Page, id: string) => { await page.goto(`./#/day/${id}`); await expect(page.locator('main h1')).toContainText('Day'); };
  const drawn = (page: Page, sel: string) => expect.poll(() => page.locator(sel).evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);

  test('every day and scene has its photograph; the day names what it shows, the scene keeps it decorative', async ({ page }) => {
    const credits: any[] = await (await page.request.get('data/photos.json')).json();
    for (const id of ['d01', 'd17']) {
      await openDay(page, id);
      await drawn(page, '.day-top .ph img');
      await expect(page.locator('.day-top .ph img')).toHaveAttribute('alt', credits.find((c) => c.file === `${id}.webp`).subject);
      await openScene(page, `${id}s1`);
      await drawn(page, '.scene-photo img');
      await expect(page.locator('.scene-photo img')).toHaveAttribute('alt', '');
    }
  });

  test('a phone takes the small file where the picture is small', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('./#/course');
    const img = page.locator('.stop .ph img').nth(1);
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.currentSrc)).toContain('d02-s.webp');
  });

  test('the credit of a day\'s photo opens at that photo, with author, licence, source and changes', async ({ page }) => {
    await openDay(page, 'd07');
    await page.locator('main').getByRole('link', { name: 'Photo credit' }).click();
    await expect(page).toHaveURL(/#\/credits\/d07$/);
    const c = (await (await page.request.get('data/photos.json')).json()).find((x: any) => x.file === 'd07.webp');
    const row = page.locator('main li').filter({ hasText: c.subject });
    await expect(row).toBeInViewport();
    await expect(row).toContainText(c.author);
    await expect(row).toContainText(c.changes);
    await expect(row.getByRole('link', { name: c.licence, exact: true })).toHaveAttribute('href', c.licence_url);
    await expect(row.getByRole('link', { name: 'source' })).toHaveAttribute('href', c.source);
  });

  test('"Hide pictures" in Settings removes them at once and is remembered', async ({ page }) => {
    await openDay(page, 'd01');
    await expect(page.locator('main .ph img')).not.toHaveCount(0);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel('Hide pictures').check();
    await expect(page.locator('main .ph img')).toHaveCount(0);
    await expect(page.locator('body')).toHaveAttribute('data-pictures', 'off');
    const asked: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/photos/')) asked.push(r.url()); });
    await page.reload();
    await expect(page.locator('.scene-card').first()).toBeVisible();
    await expect(page.locator('main .ph img')).toHaveCount(0);
    expect(asked).toEqual([]);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByLabel('Hide pictures')).toBeChecked();
    await page.getByLabel('Hide pictures').uncheck();
    await expect(page.locator('main .ph img')).not.toHaveCount(0);
  });

  test('Save-Data loads no photograph, without a setting', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }));
    await openDay(page, 'd01');
    await expect(page.locator('.scene-card').first()).toBeVisible();
    await expect(page.locator('main .ph img')).toHaveCount(0);
  });
});
