import { expect, test } from '@playwright/test';

// Plan step 22: the course route is one vertical rule with day rows hanging from it, days gathered in ranges of five.
// From 1280 px all 20 days are on the page as a plain list.
test.describe('course route', () => {
  test.use({ viewport: { width: 1024, height: 860 } });

  test('from 1280 px every day is visible at once, without groups, in day order', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 860 });
    await page.goto('./');
    await expect(page.locator('.route .stop')).toHaveCount(20);
    await expect(page.locator('.route details.grp')).toHaveCount(0);
    const names = await page.locator('.route a').evaluateAll((els) => els.map((e) => Number(/\d+/.exec(e.getAttribute('aria-label') || e.textContent || '')?.[0])));
    expect(names).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    for (const n of [1, 10, 20]) await expect(page.getByRole('link', { name: new RegExp(`Day ${n}\\.`) })).toBeVisible();
    // crossing the width swaps the layout without a reload
    await page.setViewportSize({ width: 1024, height: 860 });
    await expect(page.locator('.route details.grp')).toHaveCount(4);
  });

  test('four range groups, one open at a time, 20 days in all', async ({ page }) => {
    await page.goto('./');
    const groups = page.locator('.route details.grp');
    await expect(groups).toHaveCount(4);
    await expect(page.locator('.route .stop')).toHaveCount(20);
    await expect(groups.locator('summary').first()).toContainText('Days 1\u20135');
    await expect(groups.locator('summary').nth(3)).toContainText('Days 16\u201320');
    // a first visit opens the group of the day to start with, and only that one
    await expect(page.locator('.route details.grp[open]')).toHaveCount(1);
    await expect(groups.first()).toHaveAttribute('open', '');
    await expect(page.getByRole('link', { name: /Day 6\./ })).toBeHidden();
    // opening another group closes the first (details[name])
    await groups.nth(1).locator('summary').click();
    await expect(page.locator('.route details.grp[open]')).toHaveCount(1);
    await expect(page.getByRole('link', { name: /Day 6\./ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Day 1\./ })).toBeHidden();
  });

  test('group headers are 44 px keyboard targets with a visible focus ring; a day opens its page', async ({ page }) => {
    await page.goto('./');
    const sum = page.locator('.route details.grp summary').nth(2);
    const box = await sum.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await sum.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.route details.grp').nth(2)).toHaveAttribute('open', '');
    const outline = await sum.evaluate((e) => getComputedStyle(e).outlineStyle);
    expect(outline).not.toBe('none');
    await page.getByRole('link', { name: /Day 12\./ }).click();
    await expect(page.locator('h1')).toContainText('Day 12');
  });

  test('progress shows in the open group and the group holding the last place opens', async ({ page }) => {
    await page.goto('./');
    const course = await (await page.request.get('data/course.json')).json();
    await page.evaluate((c) => {
      const p: Record<string, unknown> = {};
      c.days[6].scenes.slice(0, 2).forEach((s: { id: string }) => { p[s.id] = { heard: true }; });
      localStorage.setItem('bch:progress', JSON.stringify(p));
      localStorage.setItem('bch:last', JSON.stringify({ day: c.days[6].id, scene: c.days[6].scenes[1].id }));
    }, course);
    await page.reload();
    await expect(page.locator('.route details.grp[open] summary')).toContainText('Days 6\u201310');
    await expect(page.locator('.route details.grp[open] summary')).toContainText('2 of');
    await expect(page.locator('.stop[data-state="started"]')).toHaveCount(1);
  });

  test('empty search results hide the empty Words heading', async ({ page }) => {
    await page.goto('./#/words?q=zzzzqq');
    await expect(page.getByRole('heading', { name: 'No match for “zzzzqq”' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Words', exact: true })).toBeHidden();
  });
});
