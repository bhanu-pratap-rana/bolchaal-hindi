import { expect, test } from '@playwright/test';

// Plan step 22: the course route is one vertical rule with day rows hanging from it, days gathered in ranges of five.
test.describe('course route', () => {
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
    await expect(page.getByText('Nothing matches.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Words', exact: true })).toBeHidden();
  });
});
