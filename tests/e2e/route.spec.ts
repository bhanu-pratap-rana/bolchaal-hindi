import { expect, test } from '@playwright/test';

// The course page: every day at once, in day order, gathered in the four parts of the course; a switcher jumps to a part.
test.describe('course page', () => {
  test.use({ viewport: { width: 1024, height: 860 } });

  test('every day is on the page, in order, in four parts', async ({ page }) => {
    await page.goto('./#/course');
    await expect(page.locator('.route .stop')).toHaveCount(20);
    await expect(page.locator('section.part')).toHaveCount(4);
    const names = await page.locator('.route a').evaluateAll((els) => els.map((e) => Number(/Day (\d+)\./.exec(e.textContent || '')?.[1])));
    expect(names).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    for (const n of [1, 10, 20]) await expect(page.getByRole('link', { name: new RegExp(`Day ${n}\\.`) })).toBeVisible();
  });

  test('the part switcher works by keyboard, with 44 px targets and a visible focus ring; a day opens its page', async ({ page }) => {
    await page.goto('./#/course');
    const tab = page.getByRole('navigation', { name: 'Parts of the course' }).getByRole('button').nth(2);
    const box = (await tab.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    await page.locator('main h1').focus();
    for (let k = 0; k < 3; k++) await page.keyboard.press('Tab');
    await expect(tab).toBeFocused();
    expect(await tab.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe('none');
    await page.keyboard.press('Enter');
    await expect(page.locator('section.part').nth(2).locator('h2')).toBeFocused();
    await expect(page.locator('section.part').nth(2).locator('h2')).toBeInViewport();
    await page.getByRole('link', { name: /Day 12\./ }).click();
    await expect(page.locator('h1')).toContainText('Day 12');
  });

  test('progress shows on the day it belongs to', async ({ page }) => {
    await page.goto('./');
    const course = await (await page.request.get('data/course.json')).json();
    await page.evaluate((c) => {
      const p: Record<string, unknown> = {};
      c.days[6].scenes.slice(0, 2).forEach((s: { id: string }) => { p[s.id] = { heard: true }; });
      localStorage.setItem('bch:progress', JSON.stringify(p));
      localStorage.setItem('bch:last', JSON.stringify({ day: c.days[6].id, scene: c.days[6].scenes[1].id }));
    }, course);
    await page.goto('./#/course');
    await page.reload();
    const started = page.locator('.stop[data-state="started"]');
    await expect(started).toHaveCount(1);
    await expect(started).toContainText('Day 7.');
    await expect(started).toContainText('2 of');
    await expect(page.locator('.stop[data-next]')).toContainText('Day 7.');
  });

  test('a finished day is stamped in the passport, and only that one', async ({ page }) => {
    await page.goto('./');
    const course = await (await page.request.get('data/course.json')).json();
    await page.evaluate((c) => localStorage.setItem('bch:progress', JSON.stringify(Object.fromEntries(c.days[3].scenes.map((s: { id: string }) => [s.id, { heard: true }])))), course);
    await page.goto('./#/passport');
    await page.reload();
    await expect(page.locator('main h1')).toHaveText('Passport');
    await expect(page.locator('.place')).toHaveCount(20);
    await expect(page.locator('.place[data-state="done"]')).toHaveCount(1);
    await expect(page.locator('.place[data-state="done"]')).toContainText('Day 4.');
  });

  test('empty search results hide the empty Words heading', async ({ page }) => {
    await page.goto('./#/words?q=zzzzqq');
    await expect(page.getByRole('heading', { name: 'No match for \u201czzzzqq\u201d' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Words', exact: true })).toBeHidden();
  });
});
