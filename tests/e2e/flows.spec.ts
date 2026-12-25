import { test, expect, Page } from '@playwright/test';

// What a learner does across pages: practising a turn, coming back, searching, and recovering from errors.

async function openScene(page: Page, id: string) {
  await page.goto(`./#/scene/${id}`);
  await expect(page.locator(id.includes('mode=check') ? '.quiz' : '.lines .ln').first()).toBeVisible();
  await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
}
const seekTo = (page: Page, v: number) => page.locator('.timeline input').evaluate((el: HTMLInputElement, x) => { el.value = String(x); el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const position = (page: Page) => page.locator('.timeline input').evaluate((el: HTMLInputElement) => Number(el.value));
const turnOf = (page: Page) => page.getByRole('group', { name: 'Your turn' });
const cover = (page: Page) => page.locator('.cover').first();
const player = (page: Page, name: string) => page.getByRole('region', { name: 'Player' }).getByRole('button', { name, exact: true });

test.describe('a line on a cover', () => {
  test('plays on the home page, lights Hindi and Roman together, and can be stopped', async ({ page }) => {
    await page.goto('./');
    const key = cover(page).getByRole('button', { name: /^Play: / });
    await key.click();
    await expect(key).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => key.evaluate((el) => Number(el.style.getPropertyValue('--prog') || 0)), { timeout: 10_000 }).toBeGreaterThan(0.1);
    const lit = await cover(page).evaluate((el) => ({ hi: el.querySelectorAll('.hw.said').length, ro: el.querySelectorAll('.rw.said').length, now: el.querySelectorAll('.rw.now').length }));
    expect(lit.hi).toBeGreaterThan(0);
    expect(lit.ro).toBeGreaterThan(0);
    expect(lit.now).toBe(1);
    await key.click();
    await expect(key).toHaveAttribute('aria-pressed', 'false');
    await expect(cover(page).locator('.said')).toHaveCount(0);
  });

  test('a line that cannot load says so', async ({ page, context }) => {
    await context.route('**/media/**', (r) => r.abort());
    await page.goto('./');
    await cover(page).getByRole('button', { name: /^Play: / }).click();
    await expect(page.getByText(/Couldn.t play this line/).first()).toBeVisible({ timeout: 10_000 });
  });
});

test.describe('Speak turns', () => {
  test('only one turn is ever open; stepping away closes it and hides its line again', async ({ page }) => {
    await openScene(page, 'd07s1?mode=speak');
    await player(page, 'Play').click();
    await expect(turnOf(page)).toBeVisible({ timeout: 15_000 });
    await seekTo(page, 0);
    await expect(turnOf(page)).toHaveCount(0);
    await expect(page.locator('.ln').first()).toHaveAttribute('data-hidden', 'turn');
    await player(page, 'Play').click();
    await expect(turnOf(page)).toHaveCount(1);
    // Play during a turn goes back to the turn instead of playing the answer
    await player(page, 'Play').click();
    await expect(turnOf(page)).toHaveCount(1);
    await expect(turnOf(page).getByRole('button', { name: 'Record myself' })).toBeFocused();
  });

  test('a recording stops by itself after 15 seconds and the page follows', async ({ page }) => {
    await page.clock.install();
    await page.goto('./#/scene/d07s1?mode=speak');
    await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
    await player(page, 'Play').click();
    await turnOf(page).getByRole('button', { name: 'Record myself' }).click();
    await expect(turnOf(page).getByRole('button', { name: /Stop recording/ })).toBeVisible();
    // the running take offers nothing but Stop
    await expect(turnOf(page).getByRole('button')).toHaveCount(1);
    await page.clock.fastForward(15_500);
    await expect(turnOf(page).getByRole('button', { name: 'Play mine, then the model' })).toBeVisible();
    await expect(turnOf(page).locator('.btn.hot')).toHaveCount(1);
  });

  test('skipping every line ends with an honest message, not praise', async ({ page }) => {
    await openScene(page, 'd07s1?mode=speak');
    await player(page, 'Play').click();
    for (let k = 0; k < 6 && !(await page.locator('.end-card').count()); k++) {
      const next = turnOf(page).getByRole('button', { name: 'Next line' });
      await expect(next.or(page.locator('.end-card'))).toBeVisible({ timeout: 20_000 });
      if (await next.count()) await next.click();
    }
    await expect(page.locator('.end-card')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.end-card')).toContainText('Try the lines you skipped.');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('bch:progress') || '{}').d07s1?.spoke)).toBeFalsy();
  });

  test('without a microphone the turn says why and still leads somewhere', async ({ page }) => {
    await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); });
    await openScene(page, 'd07s1?mode=speak');
    await player(page, 'Play').click();
    await turnOf(page).getByRole('button', { name: 'Record myself' }).click();
    await expect(turnOf(page)).toContainText(/microphone/i);
    await expect(turnOf(page).locator('.btn.hot')).toHaveText(['Hear it']);
  });
});

test.describe('hidden lines', () => {
  test('a line hidden until heard is hidden from assistive technology and the keyboard too', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('bch:settings', JSON.stringify({ listenFirst: true })));
    await openScene(page, 'd07s1');
    const lesson = await (await page.request.get('data/lessons/d07.json')).json();
    const line = lesson.scenes[0].lines[0];
    const tree = await page.locator('.ln').first().ariaSnapshot();
    for (const secret of [line.hi, line.roman, line.en]) expect(tree).not.toContain(secret.slice(0, 10));
    const takesFocus = await page.locator('.ln').first().locator('button.w').first().evaluate((el: HTMLElement) => { el.focus(); return document.activeElement === el; });
    expect(takesFocus).toBe(false);
    await page.getByRole('button', { name: 'Play line 1' }).click();
    await expect.poll(() => page.locator('.ln').first().ariaSnapshot()).toContain(line.roman.slice(0, 10));
  });
});

test.describe('player', () => {
  test('the position slider moves by the keyboard: ends, lines and seconds', async ({ page }) => {
    await openScene(page, 'd07s1');
    const range = page.getByRole('slider', { name: 'Position in the conversation' });
    await range.focus();
    await page.keyboard.press('PageDown');
    await page.keyboard.press('PageUp');
    await expect(range).toHaveAttribute('aria-valuetext', /^Line 2 of 5/);
    const at = await position(page);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => position(page)).toBeGreaterThan(at);
    await page.keyboard.press('Home');
    await expect.poll(() => position(page)).toBeLessThanOrEqual(1);
  });

  test('the audio error and its Try again survive a change of mode', async ({ page, context }) => {
    await context.route('**/media/scenes/**', (r) => r.abort());
    await page.goto('./#/scene/d07s1');
    await expect(page.getByRole('alert')).toContainText('didn\'t load', { timeout: 15_000 });
    await page.getByRole('button', { name: /Speak/ }).click();
    await expect(page.getByRole('alert')).toContainText('didn\'t load');
    await page.getByRole('button', { name: /Check/ }).click();
    await expect(page.getByRole('alert').getByRole('button', { name: 'Try again' })).toBeVisible();
    await context.unroute('**/media/scenes/**');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('hearing a glossary word pauses the conversation: one voice at a time', async ({ page }) => {
    await openScene(page, 'd07s3');
    await player(page, 'Play').click();
    await expect(player(page, 'Pause')).toBeVisible();
    await page.locator('.vocab-strip .chip').first().click();
    await page.locator('#gloss').getByRole('button', { name: 'Hear it' }).click();
    await expect(page.locator('.player .play')).toHaveAttribute('aria-label', 'Play');
  });
});

test.describe('Check', () => {
  test('results do not rest on colour: the right and the chosen answer are named', async ({ page }) => {
    await openScene(page, 'd07s1?mode=check');
    // answer until one is wrong, then look at it
    for (let i = 0; i < 6; i++) {
      await page.locator('.opt').nth(i % 2).click();
      await expect(page.locator('.opt[data-r="ok"]')).toContainText('Correct answer');
      if (await page.locator('.opt[data-r="no"]').count()) break;
      await page.getByRole('button', { name: /Next question|See my score/ }).click();
      if (await page.locator('.score').count()) await page.getByRole('button', { name: 'Try new questions' }).click();
    }
    await expect(page.locator('.opt[data-r="no"]')).toContainText('Your answer');
    await expect(page.locator('.feedback')).toContainText('The line was:');
  });
});

test.describe('search', () => {
  test('every example in the placeholder finds something', async ({ page }) => {
    await page.goto('./');
    const hint = (await page.locator('#home-q').getAttribute('placeholder'))!;
    for (const q of hint.replace(/^Try:\s*/, '').split(/,\s*/)) {
      await page.goto(`./#/words?q=${encodeURIComponent(q)}`);
      await expect(page.locator('.count'), q).toContainText(`match “${q}”`);
      expect(await page.locator('a.phrase, .word').count(), q).toBeGreaterThan(0);
    }
  });

  for (const q of ['toilet', 'kahan', 'dhanyawad']) {
    test(`"${q}" finds lines although the course spells it another way`, async ({ page }) => {
      await page.goto(`./#/words?q=${q}`);
      await expect(page.locator('.count')).toContainText('match');
      expect(await page.locator('a.phrase, .word').count()).toBeGreaterThan(0);
    });
  }

  test('the search is still there after Back', async ({ page }) => {
    await page.goto('./#/words');
    await page.getByRole('searchbox').fill('ticket');
    await expect(page).toHaveURL(/#\/words\?q=ticket$/);
    await page.locator('a.phrase').first().click();
    await expect(page.locator('.lines .ln').first()).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('searchbox')).toHaveValue('ticket');
    await expect(page.locator('a.phrase').first()).toBeVisible();
  });

  test('a long list starts with 60 words; the button shows the rest and moves the focus there', async ({ page }) => {
    await page.goto('./#/words');
    const more = page.getByRole('button', { name: /^Show all \d+ words$/ });
    await expect(more).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.word')).toHaveCount(60);
    await more.click();
    expect(await page.locator('.word').count()).toBeGreaterThan(60);
    expect(await page.evaluate(() => [...document.querySelectorAll('.word')].indexOf(document.activeElement!.closest('.word')!))).toBe(60);
  });

  test('marking a word known under "Still learning" keeps the focus in the list', async ({ page }) => {
    await page.goto('./#/words/d07');
    await page.getByRole('combobox', { name: 'Show' }).selectOption('learning');
    const n = await page.locator('.word').count();
    await page.locator('.know-btn').nth(1).click();
    await expect(page.locator('.word')).toHaveCount(n - 1);
    await expect(page.locator('.know-btn').nth(1)).toBeFocused();
  });
});

test.describe('finding the way', () => {
  for (const hash of ['#/nope', '#/day/d99', '#/scene/d07s99', '#/words/d99']) {
    test(`${hash} is a page-not-found with its own title and a way back`, async ({ page }) => {
      await page.goto(`./${hash}`);
      await expect(page.locator('main h1')).toBeVisible();
      await expect(page).toHaveTitle(/not found/i);
      await expect(page.locator('main a[href="#/course"]').first()).toBeVisible();
    });
  }

  test('home goes on with the next unheard scene once the last one is finished', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('bch:last', JSON.stringify({ day: 'd07', scene: 'd07s1' }));
      localStorage.setItem('bch:progress', JSON.stringify({ d07s1: { heard: true }, d07s2: { heard: true } }));
    });
    await page.goto('./');
    await expect(page.getByRole('link', { name: 'Go on with day 7' })).toHaveAttribute('href', '#/scene/d07s3');
  });

  test('Back restores the scroll position on the course page', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 640 });
    await page.goto('./#/course');
    const link = page.getByRole('link', { name: /Day 12\./ });
    await link.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const y = await page.evaluate(() => scrollY);
    expect(y).toBeGreaterThan(100);
    await link.click();
    await expect(page.locator('h1')).toContainText('Day 12');
    expect(await page.evaluate(() => scrollY)).toBeLessThan(5);
    await page.goBack();
    await expect(link).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y - 40);
  });

  test.describe('on a slow network', () => {
    test.use({ serviceWorkers: 'block' });
    test('a tap answers with a loading bar and one announcement', async ({ page }) => {
      await page.goto('./');
      await expect(page.locator('.strip .ticket').first()).toBeAttached();
      let release = () => {};
      const gate = new Promise<void>((r) => { release = r; });
      await page.route('**/data/lessons/d02.json', async (r) => { await gate; await r.continue(); });
      await page.evaluate(() => { location.hash = '#/day/d02'; });
      await expect(page.locator('.wait')).toBeVisible();
      await expect(page.locator('main')).toHaveAttribute('aria-busy', 'true');
      release();
      await expect(page.locator('h1')).toContainText('Day 2');
      await expect(page.locator('.wait')).toBeHidden();
    });
  });
});

test.describe('footer and About', () => {
  test('the footer opens About, the voice list and the report link', async ({ page }) => {
    await page.goto('./');
    const foot = page.locator('#foot');
    await foot.getByRole('link', { name: 'About this course' }).click();
    await expect(page.locator('main h1')).toHaveText('About this course');
    await expect(page).toHaveTitle(/About/);
    await expect(page.locator('main')).toContainText('AI-generated text-to-speech, not a recording of a person');
    // the licence text opens in place, also with the service worker in charge of navigations
    await page.locator('details.licence summary').first().click();
    await expect(page.locator('details.licence pre').first()).toContainText('SIL OPEN FONT LICENSE');
    await foot.getByText('Voice names and licences').click();
    await expect(page.locator('.about-voices summary')).toBeFocused();
    await expect(page.locator('#voice-list li').first()).toBeVisible();
  });

  test('the counts on About come from the course data', async ({ page }) => {
    await page.goto('./#/about');
    const c = await (await page.request.get('data/course.json')).json();
    const n = c.days.reduce((k: number, d: any) => k + d.scenes.length, 0);
    await expect(page.locator('.about')).toContainText(`${c.days.length} days, ${n} scenes.`);
  });
});

test.describe('large text and forced colours', () => {
  test('200% text at 390 px never scrolls sideways', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.addInitScript(() => addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '200%'; }));
    for (const r of ['', '#/start', '#/course', '#/passport', '#/day/d01', '#/day/d17', '#/scene/d07s1', '#/scene/d07s1?mode=check', '#/words', '#/about']) {
      await page.goto('about:blank');
      await page.goto('./' + r);
      await page.locator('main h1').first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), r).toBeLessThanOrEqual(390);
    }
  });

  test('with forced colours the active line and the chosen mode keep an outline', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openScene(page, 'd07s1');
    await page.getByRole('button', { name: 'Play line 1' }).click();
    await expect(page.locator('.ln[data-active="true"]')).toHaveCSS('outline-style', 'solid');
    await expect(page.locator('.modes button[aria-pressed="true"]')).toHaveCSS('border-bottom-style', 'solid');
  });
});
