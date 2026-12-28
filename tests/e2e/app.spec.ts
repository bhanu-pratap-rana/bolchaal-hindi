// The new app (app.html): tabs, Watch, Speak, Check, and the moving picture that follows the sound.
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const open = async (page: Page, hash = '#/') => { await page.goto('about:blank'); await page.goto(`app.html${hash}`); };
const playing = (page: Page) => page.evaluate(() => [...document.querySelectorAll('video')].filter((v) => !v.paused && v.classList.contains('on')).map((v) => v.src.split('/').pop()!.replace(/\.mp4$/, '')));
const store = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(`bch:${k}`) || 'null'), key);

// Playwright's own lookups count as a user gesture in Chromium. On a slow machine one runs before the lesson has loaded, and the
// app then starts the sound by itself, as it should after a tap. Only real clicks and keys count here.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let used = false;
    for (const type of ['pointerdown', 'keydown']) addEventListener(type, (e) => { used ||= e.isTrusted; }, true);
    Object.defineProperty(navigator.userActivation, 'hasBeenActive', { get: () => used });
  });
});

test('four tabs, the current one marked, hidden inside a conversation', async ({ page }) => {
  await open(page);
  for (const [name, hash] of [['Practise', 'practise'], ['Words', 'words'], ['Progress', 'progress'], ['Learn', '']]) {
    await page.locator('#tabs').getByRole('link', { name, exact: true }).click();
    await expect(page.locator('#tabs [aria-current=page]')).toHaveText(name);
    expect(new URL(page.url()).hash).toBe(`#/${hash}`);
  }
  await open(page, '#/scene/d07s13');
  await expect(page.locator('#tabs')).toBeHidden();
});

test('Learn: the path of a day opens its lessons, and closing one comes back to that day', async ({ page }) => {
  await open(page);
  await expect(page.locator('.day-row button')).toHaveCount(20);
  await expect(page.locator('.stop')).toHaveCount(6);
  await page.getByRole('button', { name: /^Day 8, / }).click();
  await expect(page.locator('.stop')).toHaveCount(14);
  await expect(page.locator('.way-head h2')).toHaveText('Taxi and auto-rickshaw');
  await page.locator('.stop a', { hasText: 'Asking for the meter' }).click();
  await expect(page).toHaveURL(/#\/scene\/d08s7$/);
  await page.getByRole('link', { name: /^Close/ }).click();
  await expect(page.locator('.way-head h2')).toHaveText('Taxi and auto-rickshaw');
});

// phone, small phone, phone on its side, tablet both ways, laptops, large screen
for (const [width, height] of [[390, 844], [360, 640], [844, 390], [768, 1024], [1024, 768], [1180, 820], [1366, 768], [1512, 860], [1920, 1080]]) {
  test(`Learn at ${width}x${height}: nothing lies on anything else, from top to bottom`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await expect(page.locator('.warm')).toBeVisible();
    for (const part of [0, 0.5, 1]) {
      await page.evaluate((k) => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * k), part);
      await page.waitForTimeout(100);
      expect(await page.evaluate(() => {
        const box = [...document.querySelectorAll('.top, .today, .warm, .way, .team')].map((e) => ({ n: e.className, r: e.getBoundingClientRect() }));
        return box.flatMap((a, i) => box.slice(i + 1).filter((b) => Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1).map((b) => `${a.n} and ${b.n}`));
      })).toEqual([]);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if (width >= 700) expect(await page.evaluate(() => [...document.querySelectorAll('.day-row button')].filter((b) => { const r = b.getBoundingClientRect(), w = b.closest('.path')!.getBoundingClientRect(); return r.left < w.left - 1 || r.right > w.right + 1; }).length)).toBe(0);
  });
}

test('word cards: turn, know it or not yet; an unknown word comes back, the list agrees', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // fifty clicks: no waiting for the turn to end
  await open(page, '#/words');
  const word = page.locator('.card-word b'), turn = page.getByRole('button', { name: 'Turn the card' });
  const first = await word.textContent(), total = Number((await page.locator('.card .lead span').textContent())!.split(' of ')[1]);
  await expect(page.locator('.card-mean')).toBeHidden();
  await turn.click();
  await expect(page.locator('.card-mean')).toBeVisible();
  await page.getByRole('button', { name: 'Not yet' }).click();
  await expect(word).not.toHaveText(first!);
  for (let k = 1; k < total; k++) { await turn.click(); await page.getByRole('button', { name: 'I knew it' }).click(); }
  await expect(word).toHaveText(first!); // the one not known is the last
  await expect(page.locator('.words-page > .sub')).toHaveText(`${total - 1} of ${total} words known`);
  await turn.click();
  await page.getByRole('button', { name: 'I knew it' }).click();
  await expect(page.getByRole('heading', { name: `${total} of ${total} words known` })).toBeVisible();
  await page.getByRole('radio', { name: 'List' }).check();
  await expect(page.locator('.know[aria-pressed=true]')).toHaveCount(total);
  await page.getByRole('radio', { name: 'Cards' }).check();
  await page.getByRole('button', { name: 'Turn the card' }).click(); // all known: the whole deck again
  await page.getByRole('button', { name: 'Not yet' }).click();
  await expect(page.locator('.words-page > .sub')).toHaveText(`${total - 1} of ${total} words known`);
});

test('Practise is of use before the first lesson: a line to hear and repeat', async ({ page }) => {
  await open(page, '#/practise');
  await expect(page.locator('.drill .hi')).toBeVisible();
  await expect(page.locator('.lead')).toContainText('1 of 5');
  await page.getByRole('button', { name: 'Hear it' }).click();
  await expect(page.getByRole('button', { name: 'Record yourself' })).toBeVisible();
});

test('Learn: today shows the three steps, what is done and what comes next', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('link', { name: 'Start', exact: true })).toHaveAttribute('href', '#/scene/d01s1');
  await page.evaluate(() => { localStorage.setItem('bch:progress', JSON.stringify({ d07s13: { heard: true } })); localStorage.setItem('bch:last', JSON.stringify({ day: 'd07', scene: 'd07s13' })); });
  await open(page);
  await expect(page.locator('.todo a').first()).toHaveText(/Watchdone/);
  await expect(page.locator('.todo [aria-current=step]')).toContainText('Speak');
  await expect(page.locator('.stop').first()).toContainText('1 of 3 steps done');
});

test('the quick question: the sound plays, one answer is right, another question follows', async ({ page }) => {
  await open(page);
  const warm = page.locator('.warm');
  await expect(warm.locator('.option')).toHaveCount(3);
  const line = await warm.locator('.warm-line b').textContent();
  await warm.locator('.option').first().click();
  await expect(warm.locator('.option[data-ok=true]')).toHaveCount(1);
  await expect(warm.locator('.warm-foot')).toContainText(/Correct|Not quite/);
  await warm.getByRole('button', { name: 'Another one' }).click();
  await expect(warm.locator('.warm-line b')).not.toHaveText(line!);
  await expect(warm.locator('.option:enabled')).toHaveCount(3);
});

test('the team is named on the first page and on the about page', async ({ page }) => {
  for (const hash of ['#/', '#/about']) {
    await open(page, hash);
    for (const [name, role] of [['Prof. Dhanji Prasad', 'Project Coordinator'], ['Dr. Akash Bhadauria', 'Content Development'], ['Bhanu Pratap Rana', 'Web App Development']]) await expect(page.locator('.team li', { hasText: name })).toContainText(role);
    const faces = page.locator('.team li img');
    await expect(faces).toHaveCount(3);
    await expect.poll(() => faces.evaluateAll((all) => all.every((i) => (i as HTMLImageElement).naturalWidth === 288))).toBe(true);
  }
});

test('the waiter talks on his lines and listens on yours; the still stays at the end', async ({ page }) => {
  await open(page, '#/scene/d07s13');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.talk')).toHaveAttribute('data-you', 'true');
  await expect.poll(() => playing(page)).toEqual(['waiter-listen']);
  await expect(page.locator('.talk')).toHaveAttribute('data-you', 'false', { timeout: 9000 });
  await expect.poll(() => playing(page)).toEqual(['waiter-talk']);
  await page.getByRole('button', { name: 'Pause' }).click();
  expect(await page.evaluate(() => [...document.querySelectorAll('video')].every((v) => v.paused))).toBe(true);
  for (let k = 0; k < 6; k++) await page.getByRole('button', { name: 'Next line' }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Now you speak' })).toBeVisible({ timeout: 15000 });
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('video')].filter((v) => !v.paused || v.classList.contains('on')).length)).toBe(0);
});

test('the word being said is coloured where it stands: the text does not move', async ({ page }) => {
  await open(page, '#/scene/d07s13');
  await page.getByRole('button', { name: 'Next line' }).click();
  const hi = page.locator('.phrase .hi'), box = () => hi.evaluate((el) => [...el.querySelectorAll('.w')].map((w) => { const r = w.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); }));
  const still = await box();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(hi.locator('.w.now')).toHaveCount(1);
  expect(await box()).toEqual(still);
});

test('ten quick skips end on the right line and picture', async ({ page }) => {
  await open(page, '#/scene/d07s13');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  for (const n of ['Next line', 'Next line', 'Next line', 'Line before', 'Next line', 'Line before', 'Next line', 'Line before', 'Line before', 'Next line']) await page.getByRole('button', { name: n }).click();
  await expect(page.locator('.lead span')).toHaveText('3 of 7');
  await expect.poll(() => playing(page)).toEqual(['waiter-listen']);
});

test('Speak: the waiter keeps moving during your turn, you record, compare and go on', async ({ page }) => {
  await open(page, '#/scene/d07s13?mode=speak');
  await expect(page.locator('.lead')).toContainText('Your turn');
  await expect.poll(() => playing(page)).toEqual(['waiter-listen']);
  await page.getByRole('button', { name: 'Record yourself' }).click();
  await page.waitForTimeout(500);
  expect(await playing(page)).toEqual(['waiter-listen']);
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(page.getByRole('button', { name: 'Yours' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.lead')).toContainText('Waiter says');
  await expect(page.locator('.lead')).toContainText('Your turn', { timeout: 12000 });
  await expect(page.locator('.lead span')).toHaveText('3 of 7');
});

test('Check: five questions, a result, and it is saved', async ({ page }) => {
  await open(page, '#/scene/d07s13?mode=check');
  for (let k = 0; k < 5; k++) {
    await expect(page.locator('.lead span')).toHaveText(`${k + 1} of 5`);
    if (await page.locator('.options[data-kind=build]').count()) {
      const go = page.getByRole('button', { name: 'Check', exact: true }).last();
      while (await go.isDisabled()) await page.locator('.bank .tile:enabled').first().click();
      await go.click();
    } else await page.locator('.option').first().click();
    await expect(page.locator('.verdict')).toContainText(/Correct|Not quite/);
    await page.locator('.verdict .btn').click();
  }
  await expect(page.getByRole('link', { name: 'Next lesson' })).toBeVisible();
  expect((await store(page, 'progress')).d07s13.total).toBe(5);
});

test('3D driver: each line has its own clip, in step with the sound, also when slowed down', async ({ page }) => {
  await open(page, '#/scene/d08s2');
  await page.getByRole('button', { name: /^Speed 1 / }).click(); // 0.85
  await page.getByRole('button', { name: 'Next line' }).click();
  await page.evaluate(async () => { // the sound element is not in the page, so catch it as it plays
    const cue = (await (await fetch('data/lessons/d08.json')).json()).scenes.find((x: any) => x.id === 'd08s2').variants.m.cues[1];
    (window as any).gap = new Promise<number[]>((ok) => { const out: number[] = [], play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { if (this instanceof HTMLAudioElement) { const t = setInterval(() => { const v = [...document.querySelectorAll('video')].find((x) => x.src.includes('d08s2-m-1') && x.classList.contains('on')); if (v && !v.paused) out.push(Math.abs(v.currentTime - (this.currentTime - cue[0]))); if (out.length >= 15) { clearInterval(t); ok(out); } }, 100); } return play.call(this); }; });
  });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const g = (await page.evaluate(() => (window as any).gap as Promise<number[]>)).sort((a, b) => a - b);
  expect(g[Math.floor(g.length / 2)]).toBeLessThan(0.1);
  expect(g.at(-1)).toBeLessThan(0.2);
  await expect.poll(() => playing(page), { timeout: 8000 }).toEqual(['auto-listen']);
  await expect(page.locator('.who')).toContainText('3D animation');
});

test('progress saved by the published site is kept and read', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { localStorage.setItem('bch:progress', JSON.stringify({ d07s13: { heard: true } })); localStorage.setItem('bch:last', JSON.stringify({ day: 'd07', scene: 'd07s13' })); });
  await open(page);
  await expect(page.getByRole('link', { name: 'Continue: speak' })).toHaveAttribute('href', '#/scene/d07s13?mode=speak');
  await open(page, '#/practise');
  await expect(page.locator('.drill')).toBeVisible();
  await page.getByRole('button', { name: 'Hear it' }).click();
  await expect(page.locator('.drill .hi')).toBeVisible();
});

test('reduced motion: the still only, no video is asked for, the sound goes on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const asked: string[] = [];
  page.on('request', (r) => { if (r.url().endsWith('.mp4')) asked.push(r.url()); });
  await open(page, '#/scene/d07s13');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.lead')).toContainText('Waiter says', { timeout: 9000 });
  expect(asked).toEqual([]);
});

test('a video that fails leaves the still and the lesson', async ({ page }) => {
  await page.route('**/*.mp4', (r) => r.abort());
  await open(page, '#/scene/d07s13');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.lead')).toContainText('Waiter says', { timeout: 9000 });
  await expect(page.locator('.video img')).toBeVisible();
});

test('a scene without video shows its photo; every voice is labelled', async ({ page }) => {
  await open(page, '#/scene/d09s1');
  await expect(page.locator('.picture .ph img')).toBeVisible();
  await expect(page.locator('.who')).toContainText('AI voice');
  await open(page, '#/scene/d07s13');
  await expect(page.locator('.who')).toContainText('AI voice and video');
});

test('a low phone shows the whole word card above the tabs', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page, '#/words');
  const button = (await page.getByRole('button', { name: 'Turn the card' }).boundingBox())!, tabs = (await page.locator('#tabs').boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual(tabs.y);
});

for (const hash of ['#/', '#/day/d07', '#/scene/d07s13', '#/scene/d07s13?mode=speak', '#/scene/d07s13?mode=check', '#/practise', '#/words', '#/progress', '#/about']) {
  test(`accessible, no sideways scroll, targets of 44 px: ${hash}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page, hash);
    await page.locator('main h1').first().waitFor({ state: 'attached' });
    await page.waitForTimeout(300);
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0].target} ${v.nodes[0].failureSummary}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => [...document.querySelectorAll('a, button:not(.w), select, .seg label')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && !e.classList.contains('skip') && (r.height < 43.5 || r.width < 43.5); }).map((e) => `${e.className} ${e.textContent}`))).toEqual([]);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}
