import { test, expect } from '@playwright/test';
import { activeIndex, allLines, answer, atLine, closeList, nextQuestion, openScene as open, sheet, stage, topSheet, turnOf } from './scene';

const SCENE = '#/scene/d07s13';
const openScene = (page: Parameters<typeof open>[0], hash = SCENE) => open(page, hash);

test.describe('course', () => {
  test('home shows all 20 days and the preview notice', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('.strip .ticket')).toHaveCount(20);
    // on home the full preview sentence is part of the page instead of the top banner
    await expect(page.locator('main .preview-note')).toBeVisible();
    await expect(page.locator('main .preview-note')).toContainText('AI-generated');
  });

  test('loads nothing from third-party hosts', async ({ page }) => {
    const foreign: string[] = [];
    page.on('request', (r) => { if (!r.url().startsWith(`http://localhost:${process.env.E2E_PORT || '8788'}/bolchaal-hindi/`)) foreign.push(r.url()); });
    await openScene(page);
    expect(foreign).toEqual([]);
  });

  test('day page lists scenes and links to words', async ({ page }) => {
    await page.goto('./#/day/d03');
    await expect(page.locator('h1')).toContainText('Day 3');
    expect(await page.locator('.scene-card').count()).toBeGreaterThan(3);
    await page.getByRole('link', { name: /^All \d+ words$/ }).click();
    await expect(page.locator('.word').first()).toBeVisible();
  });
});

test.describe('listening', () => {
  test('play highlights lines in order; pause resumes in the same line', async ({ page }) => {
    await openScene(page);
    await page.locator('.play').click();
    await atLine(page, 0);
    await expect.poll(() => activeIndex(page), { timeout: 15_000 }).toBe('1');
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.waitForTimeout(300);
    const t1 = await page.evaluate(() => (document.querySelector('.timeline input') as HTMLInputElement).value);
    const i1 = await activeIndex(page);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => (document.querySelector('.timeline input') as HTMLInputElement).value)).toBe(t1);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForTimeout(300);
    expect(Number(await activeIndex(page))).toBeGreaterThanOrEqual(Number(i1));
  });

  test('line replay plays one line and stops', async ({ page }) => {
    await openScene(page);
    await page.getByRole('button', { name: 'Next line' }).click();
    await atLine(page, 1);
    // a tap on the line itself (or R) hears it once

    await page.keyboard.press('r');
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await activeIndex(page)).toBe('1');
  });

  test('next and previous line move exactly one line', async ({ page }) => {
    await openScene(page);
    await page.getByRole('button', { name: 'Next line' }).click();
    await atLine(page, 1);
    await page.getByRole('button', { name: 'Next line' }).click();
    await atLine(page, 2);
    await page.getByRole('button', { name: 'Previous line' }).click();
    await atLine(page, 1);
  });

  test('space toggles play on the scene page', async ({ page }) => {
    await openScene(page);
    await page.locator('main h1').click();
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  });

  test('finishing a scene marks it heard', async ({ page }) => {
    await openScene(page, '#/scene/d08s3');
    await page.locator('.speed').click(); // 1.2x
    await page.locator('.play').click();
    await expect(page.locator('.end-card')).toBeVisible({ timeout: 40_000 });
    await page.goto('./#/day/d08');
    await expect(page.locator('a.scene-card[href="#/scene/d08s3"]')).toHaveAttribute('data-done', 'true');
  });

});

test.describe('regressions', () => {
  test('skip link moves focus to the content without changing page', async ({ page }) => {
    await openScene(page);
    await page.keyboard.press('Tab');
    await page.getByRole('link', { name: 'Skip to content' }).press('Enter');
    await expect(sheet(page, 0)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('This page doesn\'t exist');
  });

  test('a saved speed is applied to the audio, also after switching learner', async ({ page }) => {
    await page.goto('./');
    await page.evaluate(() => localStorage.setItem('bch:settings', JSON.stringify({ speed: 0.6 })));
    await page.reload();
    await openScene(page);
    await page.locator('.play').click();
    await expect(page.locator('.speed')).toHaveAttribute('data-rate', '0.6');
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('radio', { name: /A woman/ }).check();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await page.locator('.play').click({ trial: true });
    await expect.poll(() => page.locator('.speed').getAttribute('data-rate')).toBe('0.6');
  });

  test('leaving a scene before it loads does not leave its player behind', async ({ page }) => {
    await page.route('**/data/lessons/d09.json', async (r) => { await new Promise((res) => setTimeout(res, 1200)); await r.continue(); });
    await page.goto('./#/scene/d09s1');
    await page.goto('./#/');
    await page.waitForTimeout(1600);
    await expect(page.locator('.strip .ticket')).toHaveCount(20);
    await expect(page.locator('.player')).toHaveCount(0);
  });
});

test.describe('audio failure', () => {
  // Block the service worker so the route below sees every audio request.
  test.use({ serviceWorkers: 'block' });
  test('missing audio shows a clear error with Try again', async ({ page }) => {
    await page.route('**/media/scenes/**', (r) => r.abort());
    await page.goto('./' + SCENE);
    await expect(page.getByRole('alert')).toContainText('didn\'t load');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });
});

test.describe('settings', () => {
  test('woman learner gets feminine forms and the feminine audio file', async ({ page }) => {
    await openScene(page, '#/scene/d07s5');
    const audioSrc = () => page.evaluate(() => [...document.querySelectorAll('audio')].map((a) => a.src).join(' '));
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('radio', { name: /A woman/ }).check();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await allLines(page);
    await expect(page.locator('.ln .fem').first()).toBeVisible();
    // The learner's own line changes, not only the waiter's words to her.
    await expect(page.locator('.ln').filter({ has: page.locator('.fem') }).filter({ hasText: 'सकती' })).toHaveCount(1);
    await page.reload();
    await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
    await allLines(page);
    await expect(page.locator('.ln .fem').first()).toBeVisible();
  });

  test('Roman only hides every Devanagari line; Hindi only hides Roman', async ({ page }) => {
    await openScene(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('radio', { name: 'Roman only' }).check();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(topSheet(page).locator('.hang-line p')).toHaveAttribute('lang', 'hi-Latn'); // the Roman itself hangs now
    await allLines(page);
    const visibleDevanagari = await page.evaluate(() => [...document.querySelectorAll('.lines *, .pile *')]
      .filter((el) => el.children.length === 0 && /[ऀ-ॿ]/.test(el.textContent || '') && (el as HTMLElement).offsetParent !== null).length);
    expect(visibleDevanagari).toBe(0);
    await expect(page.locator('.ln .t-ro').first()).toBeVisible();
    await closeList(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('radio', { name: 'Hindi only' }).check();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(topSheet(page).locator('.hang-ro')).toHaveCount(0);
    await allLines(page);
    await expect(page.locator('.ln .t-ro').first()).toBeHidden();
    await expect(page.locator('.ln .t-hi').first()).toBeVisible();
  });
});

test.describe('practice', () => {
  test('speak mode stops before the learner line and continues after', async ({ page }) => {
    await openScene(page, SCENE + '?mode=speak');
    await page.locator('.play').click();
    const turn = page.getByRole('group', { name: 'Your turn' });
    await expect(turn).toBeVisible({ timeout: 15_000 });
    await turn.getByRole('button', { name: 'Show the words' }).click();
    await turn.getByRole('button', { name: 'Next line' }).click();
    await expect(turn).toHaveCount(0);
  });

  test('record and compare never uploads the recording', async ({ page, browserName }) => {
    const posts: string[] = [];
    page.on('request', (r) => { if (r.method() !== 'GET') posts.push(r.url()); });
    await openScene(page, SCENE + '?mode=speak');
    await page.locator('.play').click();
    const turn = page.getByRole('group', { name: 'Your turn' });
    await expect(turn).toBeVisible({ timeout: 15_000 });
    await turn.getByRole('button', { name: 'Record myself' }).click();
    await expect(turn.getByRole('button', { name: /Stop recording/ })).toBeVisible();
    await page.waitForTimeout(700);
    await turn.getByRole('button', { name: /Stop recording/ }).click();
    await expect(turn.getByRole('button', { name: 'Play mine, then the AI voice' })).toBeVisible();
    expect(posts).toEqual([]);
  });

  test('check mode asks questions, scores and saves the best score', async ({ page }) => {
    await openScene(page, SCENE + '?mode=check');
    const quiz = page.locator('.quiz');
    await expect(quiz).toContainText('Question 1 of');
    for (let i = 0; i < 6; i++) {
      if (await quiz.getByRole('heading', { name: /You got/ }).count()) break;
      await answer(page);
      await nextQuestion(page);
    }
    await expect(quiz.getByRole('heading', { name: /You got \d of \d/ })).toBeVisible();
    await page.goto('./#/day/d07');
    await expect(page.locator('a.scene-card[href="#/scene/d07s13"]')).toContainText('best check');
  });

  test('tapping a word opens its meaning and marks it known', async ({ page }) => {
    await openScene(page, '#/scene/d07s3');
    const word = page.locator('.line-page button.hw').first();
    const i = Number(await word.evaluate((e) => e.closest('.line-page')!.getAttribute('data-i')));
    for (let k = 0; k < i; k++) await page.keyboard.press('l');
    await word.click();
    const dlg = page.locator('#gloss');
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: 'I know it' }).click();
    await expect(dlg.getByRole('button', { name: 'I know it' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('report sheet collects the problem without needing an account', async ({ page }) => {
    await openScene(page);
    await page.getByRole('button', { name: 'Report a problem with line 1' }).click();
    const dlg = page.getByRole('dialog', { name: 'Report a problem with line 1' });
    await expect(dlg).toBeVisible();
    await dlg.getByRole('radio', { name: 'The voice says it wrong' }).check();
    await expect(dlg.getByRole('button', { name: 'Copy the report' })).toBeVisible();
    await expect(dlg.getByRole('link', { name: 'Open a GitHub issue' })).toHaveCount(0); // GitHub only for reviewers
  });

  test('phrase search finds a line and opens it', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('searchbox').fill('how much');
    await page.getByRole('button', { name: 'Find' }).click();
    const first = page.locator('a.phrase').first();
    await expect(first).toBeVisible();
    await first.click();
    await expect(page.locator('.line-page.found')).toBeVisible();
  });

  test('first visit asks how to learn and starts day 1', async ({ page }) => {
    await page.goto('./');
    const start = page.getByRole('region', { name: /Spoken Hindi for real/ });
    await start.getByRole('button', { name: 'A woman' }).click();
    await start.getByRole('link', { name: 'Start day 1' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'At the immigration desk' })).toBeVisible();
    await page.getByRole('link', { name: 'Skip this' }).click();
    await expect(sheet(page, 0)).toBeVisible();
    // the script question is not in the first-run form: it stands above the list of lines
    await allLines(page);
    await page.getByRole('group', { name: 'Show the Hindi as' }).getByRole('button', { name: 'Roman only' }).click();
    await expect(page.locator('.ln .t-hi').first()).toBeHidden();
  });

  test('speak turn shows the English cue but hides the answer', async ({ page }) => {
    await openScene(page, SCENE + '?mode=speak');
    await page.locator('.play').click();
    const turn = page.getByRole('group', { name: 'Your turn' });
    await expect(turn).toBeVisible({ timeout: 15_000 });
    const line = topSheet(page);
    await expect(line).toHaveAttribute('data-hidden', 'turn');
    await expect(line.locator('.hang-en')).toBeVisible();
    // the empty headline: no word can be read, by eye or by a screen reader
    expect(await line.locator('.hw').evaluateAll((els) => els.every((e) => getComputedStyle(e).color === 'rgba(0, 0, 0, 0)'))).toBe(true);
    const i = await line.getAttribute('data-i');
    const said = (await (await page.request.get('data/lessons/d07.json')).json()).scenes[0].lines[Number(i)];
    expect(await page.locator('main').ariaSnapshot()).not.toContain(said.roman.slice(0, 12));
    await expect(turn).toContainText('Say it in Hindi');
  });
});

test.describe('reviewers and offline', () => {
  test('reviewer marks persist and export as CSV', async ({ page }) => {
    await page.goto('./?review=1' + SCENE);
    await expect(page.locator('#review-banner')).toBeVisible();
    await page.getByRole('group', { name: 'Review line 1' }).getByRole('button', { name: 'OK' }).click();
    await page.getByRole('textbox', { name: 'Note for line 2' }).fill('Pause too short');
    await page.getByRole('textbox', { name: 'Note for line 2' }).press('Tab');
    await page.reload();
    await expect(page.getByRole('group', { name: 'Review line 1' }).getByRole('button', { name: 'OK' })).toHaveAttribute('aria-pressed', 'true');
    await page.goto('./#/day/d07');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export review CSV' }).click()]);
    const csv = await (await dl.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8'));
    expect(csv).toContain('"d07s13","1","m"');
    expect(csv).toContain('"OK"');
    expect(csv).toContain('Pause too short');
  });

  test('a saved day plays offline', async ({ page, context }) => {
    await page.goto('./#/day/d08');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.getByRole('button', { name: 'Save for offline' }).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible({ timeout: 30_000 });
    await page.reload();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await context.setOffline(true);
    await page.goto('./#/scene/d08s1');
    await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
    await page.locator('.play').click();
    await expect.poll(() => activeIndex(page), { timeout: 15_000 }).toBe('1');
    await context.setOffline(false);
  });
});

test.describe('settings', () => {
  test('a real line in the sheet follows the choices and is gone when the sheet closes; a scene has none', async ({ page }) => {
    await page.goto('./#/course');
    await page.getByRole('button', { name: 'Settings' }).click();
    const box = page.locator('#settings-try');
    const ai = await box.locator('.ai').textContent();
    expect(ai).toContain('AI voice');
    await page.getByRole('radio', { name: 'Roman only' }).check({ force: true });
    await expect(box.locator('.hang-line p')).toHaveAttribute('lang', 'hi-Latn');
    await page.getByRole('checkbox', { name: 'Show English' }).uncheck({ force: true });
    await expect(box.locator('.hang-en')).toBeHidden();
    await page.getByRole('radio', { name: /^A woman/ }).check({ force: true });
    await expect(box.locator('.ai')).not.toHaveText(ai!);
    await page.keyboard.press('Escape');
    await expect(box).toBeHidden();
    await openScene(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    await page.waitForTimeout(400);
    await expect(box).toBeHidden();
  });

  test('a full stop does not hang from the string, where it would read as ा', async ({ page }) => {
    await page.goto('./#/start');
    const box = page.locator('.desk-page .hang-line').first();
    await expect(box).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2500); // the first wave has passed
    const joined = await box.evaluate((b) => {
      const words = [...b.querySelectorAll<HTMLElement>('.hw')].filter((e) => /।$/.test(e.textContent!));
      if (!words.length) return 'no full stop in this line';
      return words.some((w) => {
        const r = document.createRange(), t = w.firstChild!; r.setStart(t, t.textContent!.length - 1); r.setEnd(t, t.textContent!.length);
        const stop = r.getBoundingClientRect(), o = b.querySelector('.wire')!.getBoundingClientRect();
        return [...b.querySelectorAll<SVGPathElement>('.wire path')].some((p) => { for (let y = stop.top; y < stop.top + stop.height * 0.6; y += 2) if (p.isPointInStroke(new DOMPoint(stop.left + stop.width / 2 - o.left, y - o.top))) return true; return false; });
      });
    });
    expect(joined).toBe(false);
  });

  // भ, ध and थ have an opening in the headline; a string drawn across it turns them into म, घ and य
  test('the string leaves the opening of भ, ध and थ open', async ({ page }) => {
    await page.goto('./#/day/d17');
    const words = page.locator('.day-t .hw, .day-t .hang-line .hw');
    await expect(words.first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const covered = await page.locator('.day-t .hang-line').evaluate((box) => {
      const w = [...box.querySelectorAll<HTMLElement>('.hw')].find((e) => /[थधभ]/.test(e.textContent!))!;
      const p = w.parentElement!, l = p.offsetLeft + w.offsetLeft, r = l + w.offsetWidth;
      return [...box.querySelectorAll<SVGPathElement>('.wire path')].some((path) => {
        const y = path.getBBox().y + path.getBBox().height / 2, at = w.offsetTop + p.offsetTop;
        if (y < at || y > at + w.offsetHeight) return false;
        const pt = new DOMPoint(l + (r - l) / 2, y);
        return path.isPointInStroke(pt);
      });
    });
    expect(covered).toBe(false);
  });
});
