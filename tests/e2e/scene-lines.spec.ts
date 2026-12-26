import { test, expect, Page } from '@playwright/test';
import { allLines, atLine, openScene, sheet, still, topSheet } from './scene';

// The sheets of a scene and the list of all its lines, and the photograph behind them.

test.describe('sheets and list', () => {
  for (const [w, h] of [[375, 640], [390, 844]]) test(`the longest line of the course can be read to its end on a phone (${w}x${h})`, async ({ page }) => {
    await openScene(page, 'd17s1?line=13', { width: w, height: h }); // 175 Hindi characters
    await atLine(page, 13);
    await still(page);
    const top = topSheet(page);
    await expect(top).toHaveAttribute('data-i', '13');
    const m = await top.locator('.page-in').evaluate((el) => {
      const outside = [...el.querySelectorAll('.hw, .rw')].filter((e) => { const r = e.getBoundingClientRect(), b = el.getBoundingClientRect(); return r.left < b.left - 1 || r.right > b.right + 1; }).length;
      el.scrollTop = 1e4;
      const en = el.querySelector('.hang-en')!.getBoundingClientRect(), b = el.getBoundingClientRect();
      return { outside, hi: parseFloat(getComputedStyle(el.querySelector('.hang-line p')!).fontSize), ro: parseFloat(getComputedStyle(el.querySelector('.hang-ro')!).fontSize), seen: en.bottom <= b.bottom + 1, scrolls: el.scrollHeight > el.clientHeight, tab: (el as HTMLElement).tabIndex };
    });
    expect(m.outside).toBe(0);
    expect(m.seen, 'the English at the very end').toBe(true);
    expect(m.hi).toBeGreaterThanOrEqual(20);
    expect(m.ro).toBeGreaterThanOrEqual(17);
    if (m.scrolls) expect(m.tab, 'a sheet that scrolls takes the keyboard').toBe(0);
  });

  test('a scene of 28 lines on a phone: only the sheets near the top are drawn, and the list reaches the last line', async ({ page }) => {
    await openScene(page, 'd17s1', { width: 390, height: 844 });
    await expect(page.locator('.line-page')).toHaveCount(28);
    expect(await page.locator('.line-page .hang-line').count()).toBeLessThanOrEqual(4);
    const rows = await allLines(page);
    await expect(rows).toHaveCount(28);
    await page.getByRole('button', { name: 'Play from line 27' }).click();
    await expect(page.locator('#all-lines')).toBeHidden();
    await atLine(page, 26);
    await expect(topSheet(page)).toHaveAttribute('data-i', '26');
    await expect(topSheet(page).locator('.hang-line')).toBeVisible();
  });

  test('beside the sheet from 1100 px: a tap on a line plays the conversation from there, in all three scripts', async ({ page }) => {
    await openScene(page, 'd07s13', { width: 1280, height: 800 });
    const rows = page.locator('.lines .ln');
    for (const c of ['.t-hi', '.t-ro', '.t-en']) await expect(rows.nth(2).locator(c)).toBeVisible();
    await rows.nth(2).click();
    await atLine(page, 2);
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await atLine(page, 3); // it goes on, it is not a single line
    await expect(page.locator('.ln[data-active="true"]')).toHaveCount(1);
    await expect(page.locator('.ln[data-active="true"]')).toHaveAttribute('data-i', '3');
  });

  test('arriving from Start at 375x640, the first line and Play are on screen, with no banner', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 640 });
    await page.goto('./');
    await page.getByRole('link', { name: 'Start day 1' }).click();
    await page.getByRole('button', { name: 'Hand it over' }).click();
    await page.getByRole('link', { name: 'Go on with the conversation' }).click();
    await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
    await expect(page.locator('#preview-banner')).toBeHidden();
    expect(await page.evaluate(() => scrollY)).toBe(0);
    const dock = (await page.locator('.dock').boundingBox())!;
    for (const c of ['.hang-line p', '.hang-ro', '.hang-en']) { const b = (await sheet(page, 0).locator(c).boundingBox())!; expect(b.y + b.height, c).toBeLessThanOrEqual(dock.y); }
    await expect(page.locator('.tip')).toHaveText('Hold to repeat. Pull down to slow.');
  });

  test('the speakers stand on opposite sides, the learner on the right, each with an AI-voice label and an own mark', async ({ page }) => {
    for (const width of [375, 1280]) {
      await openScene(page, 'd01s1', { width, height: 800 });
      const tabs = page.locator('.cast .who:visible');
      await expect(tabs).toHaveCount(2);
      const [a, b] = [(await tabs.nth(0).boundingBox())!, (await tabs.nth(1).boundingBox())!];
      expect(a.x + a.width).toBeLessThan(b.x);
      await expect(tabs.nth(1)).toContainText('You');
      for (const v of await tabs.locator('.vn').all()) await expect(v).toContainText('AI voice');
      const shapes = await tabs.locator('.mk').evaluateAll((els) => els.map((e) => e.innerHTML));
      expect(new Set(shapes).size).toBe(2);
      for (const m of await tabs.locator('.mk').all()) await expect(m).toHaveAttribute('aria-hidden', 'true');
    }
  });

  for (const [name, w, h] of [['phone', 375, 640], ['wide phone', 412, 915], ['laptop', 1280, 800]] as const) {
    test(`d17s1 has no horizontal overflow (${name}), for both learner variants`, async ({ page }) => {
      for (const variant of ['m', 'f']) {
        await page.addInitScript((v) => localStorage.setItem('bch:settings', JSON.stringify({ variant: v })), variant);
        await openScene(page, 'd17s1', { width: w, height: h });
        await allLines(page);
        const over = await page.evaluate(() => ({ page: document.documentElement.scrollWidth - innerWidth,
          rows: [...document.querySelectorAll('.ln')].filter((r) => r.scrollWidth > r.clientWidth + 1).length }));
        expect(over.page).toBeLessThanOrEqual(0);
        expect(over.rows).toBe(0);
        await page.goto('about:blank');
      }
    });
  }

  test('their sheets are white, yours have the colour of the part, with ink text in both themes', async ({ page }) => {
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await openScene(page, 'd01s1');
      const look = (sel: string) => page.locator(sel).first().evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.color, c.borderLeftWidth]; });
      const you = await look('.line-page.you'), them = await look('.line-page:not(.you)');
      expect(you[1]).toBe('rgb(10, 16, 51)'); expect(them[1]).toBe('rgb(10, 16, 51)');
      expect(you[0]).not.toBe(them[0]);
      expect([you[2], them[2]]).toEqual(['0px', '0px']); // no coloured side bar
      if (theme === 'light') { expect(them[0]).toBe('rgb(255, 255, 255)'); expect(you[0]).toBe('rgb(255, 194, 51)'); }
      await page.goto('about:blank');
    }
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
