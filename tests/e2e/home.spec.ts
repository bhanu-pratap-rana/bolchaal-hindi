import { test, expect, Page } from '@playwright/test';
import { activeIndex, allLines, atLine, closeList, sheet, topSheet } from './scene';

// Home and the first run. Home is a pile of covers, each with one real line of the course (course.json "covers", chosen at
// build time); under it "I am learning as" and "Start day 1", with the CTA inside the first screen. Start day 1 opens at the
// immigration desk (#/start), where the passport is handed over by a throw or by a button. Viewports are set explicitly because the
// phone project is a Pixel 7 profile.

const settle = (page: Page) => page.evaluate(async () => { await document.fonts.ready; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
const course = (page: Page) => page.evaluate(async () => (await fetch('data/course.json')).json());

async function firstRun(page: Page, size = { width: 375, height: 640 }) {
  await page.setViewportSize(size);
  await page.goto('./');
  await expect(page.getByRole('link', { name: 'Start day 1' })).toBeVisible();
  await settle(page);
}

test.describe('first run', () => {
  for (const size of [{ width: 375, height: 640 }, { width: 375, height: 812 }, { width: 320, height: 568 }]) {
    test(`the Start button is fully inside the first screen (${size.width}x${size.height})`, async ({ page }) => {
      await firstRun(page, size);
      expect(await page.evaluate(() => scrollY)).toBe(0);
      const cta = (await page.getByRole('link', { name: 'Start day 1' }).boundingBox())!;
      expect(cta.y).toBeGreaterThanOrEqual(0);
      expect(cta.y + cta.height).toBeLessThanOrEqual(size.height);
      expect(cta.height).toBeGreaterThanOrEqual(44);
      // the promise on the photo is not covered by the badge or the Preview control
      const covered = await page.evaluate(() => {
        const r = document.createRange(); r.selectNodeContents(document.querySelector('#home-title')!);
        const text = [...r.getClientRects()].filter((b) => b.width && b.height);
        return [...document.querySelectorAll('.bar .badge img, .preview-chip span')].filter((el) => { const b = el.getBoundingClientRect();
          return text.some((t) => t.left < b.right && t.right > b.left && t.top + 4 < b.bottom && t.bottom > b.top); }).map((el) => el.className || el.tagName);
      });
      expect(covered).toEqual([]);
      // the learner choice comes before it, also on the first screen, and the two do not touch
      const choice = (await page.getByRole('group', { name: 'I am learning as' }).boundingBox())!;
      expect(choice.y).toBeGreaterThanOrEqual(0);
      expect(choice.y + choice.height).toBeLessThanOrEqual(size.height);
      expect(choice.x + choice.width).toBeLessThanOrEqual(cta.x);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
    });
  }

  // Linux and Android give a search box a wider default size than macOS; force that here so every machine catches it.
  test('a wide platform search box cannot push the page sideways', async ({ page }) => {
    await firstRun(page, { width: 320, height: 568 });
    await page.locator('#home-q').evaluate((el: HTMLInputElement) => { el.size = 60; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  test('each cover says a line of the course, word for word, with the speaker\'s AI-voice label', async ({ page }) => {
    await firstRun(page);
    const c = await course(page);
    expect(c.covers.length).toBeGreaterThanOrEqual(2);
    await expect(page.locator('.cover')).toHaveCount(c.covers.length);
    for (const [i, x] of c.covers.entries()) {
      const lesson = await page.evaluate(async (id) => (await fetch(`data/lessons/${id}.json`)).json(), x.day);
      const scene = lesson.scenes.find((s: any) => s.id === x.scene), line = scene.lines.find((l: any) => l.hi === x.hi);
      expect(line, `${x.scene} has the line`).toBeTruthy();
      const cover = page.locator('.cover').nth(i);
      await expect(cover.locator('.hang-line p')).toHaveAttribute('lang', 'hi');
      // the words are separate elements that hang from the string; read as one line they are the lesson's own text
      expect((await cover.locator('.hang-line').textContent())!.replace(/\s+/g, ' ').trim()).toBe(line.hi);
      expect((await cover.locator('.hang-ro').textContent())!.replace(/\s+/g, ' ').trim()).toBe(line.roman);
      await expect(cover.locator('.hang-en')).toHaveText(line.en);
      await expect(cover.locator('.ai')).toHaveText(`${x.voice.m}, AI voice`);
      // the Roman is read from arm's length: 22 px or more on a phone, and nothing is clipped
      expect(await cover.locator('.hang-ro').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(22);
      expect(await cover.locator('.hw').evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetLeft < 0 || (e as HTMLElement).offsetLeft + (e as HTMLElement).offsetWidth > innerWidth).length)).toBe(0);
    }
    // choosing "A woman" changes the voice at once
    await page.getByRole('group', { name: 'I am learning as' }).getByRole('button', { name: 'A woman' }).click();
    await expect(page.locator('.cover').first().locator('.ai')).toHaveText(`${c.covers[0].voice.f}, AI voice`);
  });

  test('the covers turn with the arrows and with a throw; only the one on top can be reached', async ({ page }) => {
    await firstRun(page, { width: 390, height: 844 });
    const c = await course(page);
    const top = () => page.locator('.cover').evaluateAll((els) => els.findIndex((e) => !(e as HTMLElement).inert));
    await expect.poll(top).toBe(0);
    await page.getByRole('button', { name: 'Next cover' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(top).toBe(1);
    await page.getByRole('button', { name: 'Previous cover' }).click();
    await expect.poll(top).toBe(0);
    await page.waitForTimeout(700);
    const ph = (await page.locator('.cover .ph').first().boundingBox())!, y = ph.y + ph.height * 0.6;
    await page.mouse.move(300, y); await page.mouse.down();
    for (const x of [270, 220, 160, 100, 50]) { await page.mouse.move(x, y); await page.waitForTimeout(16); } // a hand takes time
    await page.mouse.up();
    await expect.poll(top).not.toBe(0);
    expect(new URL(page.url()).hash, 'a throw is not a tap on the photo').not.toContain('scene');
    expect(await page.locator('.cover').count()).toBe(c.covers.length);
  });

  test('the Start button is on the first screen with fallback fonts too, before the web fonts arrive', async ({ page }) => {
    await page.route('**/*.woff2', (r) => r.abort());
    await firstRun(page);
    expect(await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').length)).toBe(0);
    const cta = (await page.getByRole('link', { name: 'Start day 1' }).boundingBox())!;
    expect(cta.y + cta.height).toBeLessThanOrEqual(640);
  });

  test('cumulative layout shift on first-run home stays at or under 0.05 on a throttled network', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    // roughly Lighthouse "Slow 4G": 150 ms RTT, 1.6 Mbps down, 750 kbps up
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
    await page.addInitScript(() => {
      const w = window as any;
      w.__cls = 0; w.__shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as any[]) {
          if (e.hadRecentInput) continue;
          w.__cls += e.value;
          w.__shifts.push({ v: e.value, at: Math.round(e.startTime), src: (e.sources || []).map((s: any) => s.node?.className || s.node?.nodeName) });
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.setViewportSize({ width: 375, height: 640 });
    await page.goto('./');
    await expect(page.getByRole('link', { name: 'Start day 1' })).toBeVisible({ timeout: 30_000 });
    await settle(page);
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => ({ cls: (window as any).__cls as number, shifts: (window as any).__shifts }));
    test.info().annotations.push({ type: 'cls', description: `${r.cls.toFixed(4)} ${JSON.stringify(r.shifts)}` });
    expect(r.cls, JSON.stringify(r.shifts)).toBeLessThanOrEqual(0.05);
  });

  test('home idle-prefetches day 1 and the chosen variant\'s first scene audio', async ({ page }) => {
    const seen: string[] = [];
    page.on('request', (r) => seen.push(new URL(r.url()).pathname));
    await firstRun(page);
    const c = await course(page);
    await expect.poll(() => seen.filter((p) => p.endsWith(`/data/lessons/${c.open.day}.json`)).length).toBe(1);
    await expect.poll(() => seen.some((p) => p.endsWith('/media/' + c.open.audio.m))).toBe(true);
    expect(seen.some((p) => p.endsWith('/media/' + c.open.audio.f))).toBe(false);
    // picking the other variant fetches that file instead
    await page.getByRole('group', { name: 'I am learning as' }).getByRole('button', { name: 'A woman' }).click();
    await expect.poll(() => seen.some((p) => p.endsWith('/media/' + c.open.audio.f))).toBe(true);
    expect(seen.filter((p) => p.includes('/media/')).length).toBe(2);
  });

  // Plan step 12: the scene page's script is imported on a scene route only. The service worker is blocked so that its
  // own precache requests do not count as the page asking for these files.
  test.describe('lazy scene script', () => {
    test.use({ serviceWorkers: 'block' });
    test('home never loads the scene modules; opening a scene does', async ({ page }) => {
      const js: string[] = [];
      page.on('request', (r) => { const m = /\/js\/([\w-]+\.js)$/.exec(new URL(r.url()).pathname); if (m) js.push(m[1]); });
      await firstRun(page);
      await page.waitForTimeout(800); // past the idle prefetch
      const sceneOnly = ['scene.js', 'scene-lines.js', 'scene-player-ui.js', 'scene-deck.js', 'scene-speak.js', 'scene-check.js', 'scene-finish.js', 'scene-hand.js', 'world.js', 'player.js', 'check.js', 'record.js', 'report.js'];
      expect(js.filter((f) => sceneOnly.includes(f))).toEqual([]);
      expect(new Set(js).size, 'each module is requested once').toBe(js.length);
      await page.getByRole('link', { name: 'Start day 1' }).click();
      await page.getByRole('link', { name: 'Skip this' }).click();
      await expect(sheet(page, 0)).toBeVisible();
      expect(js.filter((f) => sceneOnly.includes(f)).sort()).toEqual([...sceneOnly].sort());
    });

    test('a scene script that fails to load shows the error with Try again, which recovers', async ({ page }) => {
      let fail = true;
      await page.route('**/js/scene-lines.js', (r) => (fail ? r.abort() : r.continue()));
      await page.goto('./#/scene/d07s13');
      await expect(page.getByRole('alert')).toContainText('didn\'t load');
      fail = false;
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(sheet(page, 0)).toBeVisible();
    });
  });

  test('Save-Data skips the prefetch', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }));
    const seen: string[] = [];
    page.on('request', (r) => seen.push(new URL(r.url()).pathname));
    await firstRun(page);
    await page.waitForTimeout(1500);
    expect(seen.filter((p) => p.includes('/data/lessons/') || p.includes('/media/'))).toEqual([]);
  });

  test('Start opens the passport desk; the button hands the passport over and the scene follows, ready to play', async ({ page }) => {
    await firstRun(page);
    const c = await course(page);
    await page.getByRole('link', { name: 'Start day 1' }).click();
    await expect(page).toHaveURL(/#\/start$/);
    const lesson = await page.evaluate(async (id) => (await fetch(`data/lessons/${id}.json`)).json(), c.open.day);
    const lines = lesson.scenes.find((s: any) => s.id === c.open.scene).lines;
    const text = async (i: number) => (await page.locator('.desk-page .hang-line').nth(i).textContent())!.replace(/\s+/g, ' ').trim();
    for (const i of [0, 1, 2]) expect(await text(i)).toBe(lines[i].hi);
    for (const l of await page.locator('.desk-page .ai').all()) await expect(l).toContainText('AI voice');
    const give = page.getByRole('button', { name: 'Hand it over' });
    const box = (await give.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(640);
    await give.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'You handed over your passport' })).toBeAttached();
    const go = page.getByRole('link', { name: 'Go on with the conversation' });
    await expect(go).toBeFocused();
    await go.click();
    await expect(page).toHaveURL(new RegExp(`#/scene/${c.open.scene}$`));
    const play = page.locator('.play');
    await expect(play).toBeEnabled({ timeout: 5000 });
    await expect(play).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(0);
    const b = (await play.boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(640);
    // one press of the focused button plays on after what was heard at the desk (the question the passport answered)
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(Number(await activeIndex(page))).toBeGreaterThanOrEqual(1);
    await expect(page.locator('.passport')).toHaveCount(0);
  });

  test('the scene goes on where the desk stopped, does not ask for the passport again, and still earns its stamp', async ({ page }) => {
    await firstRun(page, { width: 390, height: 844 });
    await page.getByRole('link', { name: 'Start day 1' }).click();
    await page.getByRole('button', { name: 'Hand it over' }).click();
    await expect(page.locator('#desk-ask')).toContainText('is waiting for your answer', { timeout: 30_000 });
    await page.getByRole('link', { name: 'Go on with the conversation' }).click();
    await expect(page.locator('.play')).toBeFocused();
    await expect(sheet(page, 3)).not.toHaveAttribute('inert');
    await page.keyboard.press('Enter');
    await atLine(page, 4);
    await expect(page.locator('.passport')).toHaveCount(0);
    await expect(page.locator('.space[data-scene="d01s2"]')).toHaveAttribute('data-stamped', 'true', { timeout: 40_000 });
  });

  test('styles of the scene do not reach the pages after a visit to one', async ({ page }) => {
    const box = (sel: string) => page.locator(sel).first().evaluate((el) => { const s = getComputedStyle(el); return [s.display, s.position, s.fontSize, s.margin, el.clientWidth]; });
    const look = async () => { await page.goto('./#/about'); await expect(page.locator('.about')).toBeVisible(); const a = await box('.about'); await page.goto('./#/'); await expect(page.locator('.cover').first()).toBeVisible(); await settle(page); return [a, await box('.cover .from'), await box('.front .pile')]; };
    const before = await look();
    await page.goto('./#/scene/d02s1');
    await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
    const list = await allLines(page);
    expect(await list.first().locator('.play-from').evaluate((b) => getComputedStyle(b).position)).toBe('absolute');
    await closeList(page);
    expect(await look()).toEqual(before);
    await page.goto('./#/scene/d02s1'); // and they are back for the next scene
    await expect(page.locator('.dock')).toHaveCSS('position', (page.viewportSize()!.width >= 1100 ? 'static' : 'fixed'));
  });

  test('Repeat, Slow and the scene link answer the mouse on a wide screen: nothing lies over them', async ({ page }) => {
    await firstRun(page, { width: 1366, height: 860 });
    const cover = page.locator('.cover').first();
    for (const name of ['Repeat this line', 'Slow down']) {
      await cover.getByRole('button', { name }).click({ timeout: 3000 });
      await expect(cover.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    }
    await cover.locator('.from a').click({ timeout: 3000 });
    await expect(page).toHaveURL(/#\/scene\//);
  });

  test('the passport can be thrown over the desk; a small drag lets it fall back', async ({ page }) => {
    await firstRun(page, { width: 390, height: 844 });
    await page.goto('./#/start');
    const pass = page.locator('.passport'), go = page.getByRole('link', { name: 'Go on with the conversation' });
    await expect(pass).toBeVisible();
    await page.waitForTimeout(500);
    const b = (await pass.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 20, y - 20, { steps: 5 }); await page.waitForTimeout(150); await page.mouse.up();
    await page.waitForTimeout(500);
    await expect(page.getByRole('button', { name: 'Hand it over' })).toBeVisible();
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 60, y - 380, { steps: 6 }); await page.mouse.up();
    await expect(go).toBeVisible();
    await expect.poll(async () => (await pass.boundingBox())!.y).toBeLessThan(y - 250);
  });

  test('the desk is for the first visit: afterwards Start goes straight to a scene', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('bch:setupDone', 'true'));
    await page.goto('./');
    await expect(page.getByRole('link', { name: 'Start day 1' })).toHaveAttribute('href', '#/scene/d01s1');
  });

  test('the full preview sentence comes after the Start button; the top banner does not push the first screen', async ({ page }) => {
    await firstRun(page);
    await expect(page.locator('#preview-banner')).toBeHidden();
    const note = page.locator('main .preview-note');
    await expect(note).toBeVisible();
    await expect(note).toContainText('AI-generated');
    const cta = (await page.getByRole('link', { name: 'Start day 1' }).boundingBox())!;
    const n = (await note.boundingBox())!;
    expect(n.y).toBeGreaterThan(cta.y + cta.height);
    // the header keeps a persistent Preview control that opens the full notice
    const chip = page.locator('.preview-chip');
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute('aria-expanded', 'false');
    await chip.click();
    await expect(page.locator('#preview-banner')).toBeVisible();
    await expect(chip).toHaveAttribute('aria-expanded', 'true');
    // on other routes the banner still shows until "Got it"
    await page.goto('./#/day/d01');
    await expect(page.locator('#preview-banner')).toBeVisible();
    await page.getByRole('button', { name: 'Got it' }).click();
    await expect(page.locator('#preview-banner')).toBeHidden();
  });
});

test.describe('returning learner', () => {
  test('finds the scene to go on with on top, titles from course.json, and no lesson fetch (last = d17s1)', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('bch:last', JSON.stringify({ day: 'd17', scene: 'd17s1' }));
      localStorage.setItem('bch:progress', JSON.stringify({ d01s1: { heard: true } }));
    });
    const lessons: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/data/lessons/') || r.url().includes('/media/')) lessons.push(r.url()); });
    await page.setViewportSize({ width: 375, height: 640 });
    await page.goto('./');
    const go = page.getByRole('link', { name: 'Go on with day 17' });
    await expect(go).toBeVisible();
    await settle(page);
    await expect(go).toHaveAttribute('href', '#/scene/d17s1');
    const c = await course(page);
    const day = c.days.find((d: any) => d.id === 'd17');
    const scene = day.scenes.find((s: any) => s.id === 'd17s1');
    const block = page.getByRole('article', { name: scene.title_en, exact: true });
    await expect(block).toContainText(`Day ${day.day}: ${day.title_en}`);
    expect((await block.locator('.hang-line').textContent())!.replace(/\s+/g, ' ').trim()).toBe(scene.title_hi);
    await expect(block.getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'I am learning as' })).toHaveCount(0);
    await expect(page.locator('.band')).toContainText(`0 of ${day.scenes.length} scene`);
    await expect(page.getByRole('link', { name: 'Passport: 0 of 20' })).toHaveAttribute('href', '#/passport');
    const box = (await go.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(640);
    await page.waitForTimeout(800);
    expect(lessons).toEqual([]);
  });
});

test.describe('script choice in the scene', () => {
  test('the list of lines has the two script options; Settings keeps all three', async ({ page }) => {
    await page.goto('./#/scene/d01s1');
    await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
    await allLines(page);
    const seg = page.getByRole('group', { name: 'Show the Hindi as' });
    await expect(seg.getByRole('button')).toHaveCount(2);
    await expect(seg.getByRole('button', { name: 'Hindi + Roman' })).toHaveAttribute('aria-pressed', 'true');
    await seg.getByRole('button', { name: 'Roman only' }).click();
    await expect(seg.getByRole('button', { name: 'Roman only' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.ln .t-hi').first()).toBeHidden();
    // the Roman takes the place of the Hindi on the string, without a reload
    await closeList(page);
    await expect(topSheet(page).locator('.hang-line p')).toHaveAttribute('lang', 'hi-Latn');
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('radio', { name: 'Roman only' })).toBeChecked();
    await page.getByRole('radio', { name: 'Hindi + Roman' }).check();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(topSheet(page).locator('.hang-line p')).toHaveAttribute('lang', 'hi');
    await allLines(page);
    await expect(seg.getByRole('button', { name: 'Hindi + Roman' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.ln .t-hi').first()).toBeVisible();
    for (const b of await seg.getByRole('button').all()) {
      const r = (await b.boundingBox())!;
      expect(Math.round(r.height * 100) / 100).toBeGreaterThanOrEqual(44);
      expect(Math.round(r.width * 100) / 100).toBeGreaterThanOrEqual(44);
    }
  });
});
