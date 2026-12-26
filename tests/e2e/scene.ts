import { expect, Page } from '@playwright/test';

// What the scene tests share. The scene is a pile of sheets, one per line. The whole conversation is listed beside it from
// 1100 px; on narrower screens the same list comes up as a sheet, so it is not in the page until it is asked for.
export async function openScene(page: Page, hash: string, size?: { width: number; height: number }) {
  if (size) await page.setViewportSize(size);
  await page.goto(`./#/scene/${hash.replace(/^#\/scene\//, '')}`);
  await sceneReady(page, hash.includes('mode=check'));
}
/** The notice at the top has been read before: the scene has the whole window */
export const noNotice = (page: Page) => page.addInitScript(() => localStorage.setItem('bch:previewSeen', 'true'));
export async function sceneReady(page: Page, check = false) {
  await expect(page.locator(check ? '.quiz' : '.pile .line-page:not([inert])').first()).toBeVisible();
  if (!check) await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
  await faded(page); // a click on the fade makes Playwright scroll the page to try again
}
/** The line the sound is at */
export const stage = (page: Page) => page.locator('.stage');
export const activeIndex = (page: Page) => stage(page).getAttribute('data-line');
export const atLine = (page: Page, i: number, timeout = 15_000) => expect(stage(page)).toHaveAttribute('data-line', String(i), { timeout });
/** The sheet of one line, and the one on top of the pile (the others are inert) */
export const sheet = (page: Page, i: number) => page.locator(`.line-page[data-i="${i}"]`);
export const topSheet = (page: Page) => page.locator('.pile > .page:not([inert])');
/** The list of all lines, wherever this screen has it */
export async function allLines(page: Page) {
  const key = page.getByRole('button', { name: 'All lines', exact: true });
  if (!(await page.locator('.lines .ln').first().isVisible()) && await key.isVisible()) await key.click();
  await expect(page.locator('.lines .ln').first()).toBeVisible();
  return page.locator('.lines .ln');
}
export async function closeList(page: Page) { if (await page.locator('#all-lines').isVisible()) await page.keyboard.press('Escape'); }
export const seekTo = (page: Page, v: number) => page.locator('.timeline input').evaluate((el: HTMLInputElement, x) => { el.value = String(x); el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
export const position = (page: Page) => page.locator('.timeline input').evaluate((el: HTMLInputElement) => Number(el.value));
export const turnOf = (page: Page) => page.getByRole('group', { name: 'Your turn' });
/** The cross-fade between two pages is over; it takes the clicks while it runs, and the old page is still there */
export const faded = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
/** Until nothing on the pile moves any more */
export async function still(page: Page) {
  await faded(page);
  let was = '';
  await expect.poll(async () => { const now = await page.locator('.pile, .tray').first().evaluate((el) => [...el.children].map((c) => (c as HTMLElement).style.transform).join()); const same = now === was; was = now; return same; }, { intervals: [120], timeout: 8000 }).toBe(true);
}
/** Drag with the mouse in real time; ms decides how fast it is let go */
export async function drag(page: Page, a: { x: number; y: number }, b: { x: number; y: number }, ms = 120, rest = 0) {
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  const n = Math.max(3, Math.round(ms / 16));
  for (let i = 1; i <= n; i++) { await page.mouse.move(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n); await page.waitForTimeout(10); }
  if (rest) await page.waitForTimeout(rest);
  await page.mouse.up();
}
/** Answer whatever Check asks: build the line with help, or take the first choice */
export async function answer(page: Page, choice = 0) {
  const quiz = page.locator('.quiz');
  if (await quiz.getAttribute('data-kind') === 'build') {
    for (let k = 0; k < 12 && await quiz.getAttribute('data-done') !== 'true'; k++) { await page.getByRole('button', { name: 'Show the next word' }).click(); await page.waitForTimeout(450); }
  } else await page.locator('.opt').nth(choice).click();
  await expect(quiz).toHaveAttribute('data-done', 'true');
}
export const nextQuestion = (page: Page) => page.getByRole('button', { name: /Next question|See my score/ }).click();
