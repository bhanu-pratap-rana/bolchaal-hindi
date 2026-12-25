import { test, expect, Page } from '@playwright/test';
import { answer, atLine, drag, nextQuestion, noNotice, openScene, seekTo, sheet, still, topSheet, turnOf } from './scene';

// What a hand can do in a scene, and the plain keys that do the same: Check tiles, your turn, the end of a scene, the passport.

const quiz = (page: Page) => page.locator('.quiz');
const tiles = (page: Page) => page.locator('.tile-w');
const texts = (page: Page) => tiles(page).evaluateAll((els) => els.map((e) => e.querySelector('i')!.textContent!).sort());
const bare = (s: string) => s.replace(/[।,?!.]/g, '');
/** The words of the first "Build the line" question, in order, from the lesson itself */
async function wordsOf(page: Page, day: string, n: number) {
  const L = await (await page.request.get(`data/lessons/${day}.json`)).json();
  const there = (await texts(page)).map(bare);
  const line = L.scenes[n].lines.map((l: any) => l.roman.split(/\s+/)).find((w: string[]) => w.length >= 3 && w.length === there.length - 2 && w.every((x) => there.includes(bare(x))));
  return line as string[];
}
const tile = (page: Page, w: string) => tiles(page).filter({ has: page.getByText(w, { exact: true }) }).first();
const centre = async (page: Page, w: string) => { const b = (await tile(page, w).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
async function openTray(page: Page, id = 'd03s1') {
  await openScene(page, `${id}?mode=check`);
  await expect(quiz(page)).toHaveAttribute('data-kind', 'build');
  await page.waitForTimeout(700);
  await still(page);
}

test.describe('Check: falling word tiles', () => {
  test('every tile has its Roman; tapping them in order builds the line, and the answer is a full sheet', async ({ page }) => {
    await openTray(page);
    const words = await wordsOf(page, 'd03', 0);
    for (const t of await tiles(page).all()) { await expect(t.locator('b')).toBeVisible(); await expect(t.locator('i')).toBeVisible(); }
    for (const w of words) { await tile(page, w).click(); await page.waitForTimeout(500); }
    await expect(page.locator('.verdict')).toHaveText('Right, first time');
    await expect(tiles(page)).toHaveCount(0);
    for (const c of ['.hang-line', '.hang-ro', '.hang-en']) await expect(page.locator(`.q-sheet ${c}`)).toBeVisible();
    await expect(page.locator('.q-sheet')).toHaveClass(/on-stock/);
    await expect(page.getByRole('button', { name: 'Next question' })).toBeFocused();
    if (page.viewportSize()!.width < 700) { // the lower half of a phone is not left empty
      const b = (await page.locator('.q-sheet').boundingBox())!;
      expect(b.y + b.height).toBeGreaterThan(page.viewportSize()!.height * 0.68);
    }
  });

  test('a tile pulled up through its neighbours goes alone, and only that tile is judged', async ({ page }) => {
    await openTray(page);
    const words = await wordsOf(page, 'd03', 0), before = await texts(page);
    const wrong = words[2], a = await centre(page, wrong), slot = (await page.locator('.hw.slot').boundingBox())!;
    // sweep along the whole row first, then up and out
    const tray = (await page.locator('.tray').boundingBox())!;
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(tray.x + 20, a.y, { steps: 10 }); await page.mouse.move(tray.x + tray.width - 20, a.y, { steps: 14 });
    await page.mouse.move(slot.x + slot.width / 2, slot.y + 10, { steps: 10 });
    await page.mouse.up();
    await expect(page.locator('.check-panel .msg')).toContainText('Not that one yet');
    await page.waitForTimeout(500);
    await still(page);
    expect(await texts(page), 'nothing was carried out').toEqual(before);
    // and the right word by hand, let go on its place
    const b = await centre(page, words[0]);
    await drag(page, b, { x: slot.x + slot.width / 2, y: slot.y + 10 }, 200);
    await expect(page.locator('.check-panel .msg')).toContainText(`fits. ${words.length - 1} to go`);
    await page.waitForTimeout(400);
    expect(await tiles(page).count()).toBe(before.length - 1);
    // every tile that is left lies inside the tray
    const out = await page.evaluate(() => { const t = document.querySelector('.tray')!.getBoundingClientRect(); return [...document.querySelectorAll('.tile-w')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < t.left - 6 || r.right > t.right + 6 || r.top < t.top - 6 || r.bottom > t.bottom + 6; }).length; });
    expect(out).toBe(0);
  });

  for (const [name, gap, dy] of [['very fast', 8, 22], ['fast', 12, 16], ['easy', 16, 11]] as const) {
    test(`a quick upward throw of the right word is accepted (${name})`, async ({ page }) => {
      await openTray(page);
      const words = await wordsOf(page, 'd03', 0), before = await tiles(page).count(), at = await centre(page, words[0]);
      // event times decide the speed, so the throw is sent from inside the page; the finger lets go over the tray
      await page.evaluate(async ({ x, y, gap, dy }) => {
        const el = document.elementFromPoint(x, y)!.closest('.tile-w')!;
        const send = (type: string, k: number) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 9, pointerType: 'touch', button: 0, clientX: x, clientY: y - k }));
        send('pointerdown', 0);
        let k = 0;
        for (let n = 0; n < 5; n++) { await new Promise((r) => setTimeout(r, gap)); k += dy; send('pointermove', k); }
        send('pointerup', k);
      }, { ...at, gap, dy });
      await expect(page.locator('.check-panel .msg')).toContainText('fits');
      await page.waitForTimeout(300);
      expect(await tiles(page).count()).toBe(before - 1);
    });
  }

  test('by keyboard: Enter on a tile sends it up, and the focus stays with the tiles', async ({ page }) => {
    await openTray(page);
    const words = await wordsOf(page, 'd03', 0);
    await tile(page, words[0]).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.check-panel .msg')).toContainText('fits');
    expect(await page.evaluate(() => !!document.activeElement?.closest('.tile-w'))).toBe(true);
  });

  test('"Show the next word" helps, and the line then does not count as right', async ({ page }) => {
    await openTray(page);
    await answer(page);
    await expect(page.locator('.verdict')).toHaveText('You built the line');
    await expect(page.locator('.qdots i').first()).toHaveClass('part');
    expect(await page.locator('.qdots i').evaluateAll((all) => all.map((e) => [e.clientWidth, e.clientHeight].join()))).toEqual(Array(5).fill('12,12')); // round, whatever its state
    // one consistent result: the same state, words and mark on the answer, on the dot and on the score page; no cross, no point
    await expect(page.locator('.check-panel .msg')).toContainText('With help');
    await nextQuestion(page);
    while (await quiz(page).getAttribute('data-kind') !== 'score') { await answer(page); await nextQuestion(page); }
    const row = page.locator('.results > li').first();
    await expect(row).toHaveAttribute('data-r', 'part');
    await expect(row.locator('.res-how')).toHaveText('With help');
    await expect(row.locator('.res-half')).toBeVisible();
    await expect(row.locator('.res-mark svg')).toHaveCount(0);
    const right = await page.locator('.results > li[data-r="ok"]').count();
    await expect(page.getByRole('heading', { name: `You got ${right} of` })).toBeVisible();
  });

  // Finding B1: every tile between the sheet and the dock, on the first question of the opening scene (nine words)
  for (const [w, h, notice] of [[320, 568, false], [360, 640, false], [390, 664, false], [390, 844, false], [390, 844, true], [1440, 900, false]] as const) {
    test(`nine word tiles rest clear of the slots and of the dock (${w}x${h}${notice ? ', notice open' : ''})`, async ({ page }) => {
      if (!notice) await noNotice(page);
      await openScene(page, 'd01s2?mode=check', { width: w, height: h });
      await expect(page.locator('#preview-banner')).toBeVisible({ visible: notice });
      await page.waitForTimeout(900);
      await still(page);
      const m = await page.evaluate(() => {
        const box = (e: Element) => e.getBoundingClientRect(), sheet = box(document.querySelector('.q-sheet')!), dock = box(document.querySelector('.dock .panel-in')!);
        const all = [...document.querySelectorAll('.tile-w')].map(box);
        return { n: all.length, slots: document.querySelectorAll('.hw').length, high: all.filter((r) => r.top < sheet.bottom - 1).length, low: all.filter((r) => r.bottom > dock.top + 1).length, side: all.filter((r) => r.left < -1 || r.right > innerWidth + 1).length, small: all.filter((r) => r.width < 44 || r.height < 44).length,
          cut: [...document.querySelectorAll('.hw')].filter((e) => box(e).bottom > sheet.bottom).length };
      });
      expect(m.n).toBeGreaterThanOrEqual(m.slots);
      expect({ ...m, n: 0, slots: 0 }).toEqual({ n: 0, slots: 0, high: 0, low: 0, side: 0, small: 0, cut: 0 });
    });
  }

  test('an empty place gives no letter away: the string runs unbroken over it', async ({ page }) => {
    await openScene(page, 'd01s2?mode=check'); // भारत has an open letter, which breaks the string once the word stands there
    const moves = () => page.locator('.q-sheet .wire path').first().evaluate((p) => p.getAttribute('d')!.match(/M/g)!.length);
    expect(await moves()).toBe(1);
  });

  test('the five questions ask about five different lines when the scene has them', async ({ page }) => {
    await openScene(page, 'd01s2?mode=check');
    const L = await (await page.request.get('data/lessons/d01.json')).json();
    const seen = await page.evaluate(async (lesson) => {
      const { buildQuestions } = await import(new URL('js/check.js', location.href.split('#')[0]).href);
      return lesson.scenes.flatMap((s: any) => [0, 1, 2].map((a) => { const q = buildQuestions(lesson, s, 'm', a); return { lines: new Set(q.map((x: any) => x.line)).size, n: q.length, can: s.lines.length, id: s.id }; }));
    }, L);
    for (const s of seen) if (s.can >= 7) expect(s.lines, s.id).toBe(s.n);
  });

  test('a scene with no line short enough for tiles asks about meaning and words instead', async ({ page }) => {
    await openScene(page, 'd13s3?mode=check');
    const kinds: string[] = [];
    for (let k = 0; k < 6 && await quiz(page).getAttribute('data-kind') !== 'score'; k++) { kinds.push((await quiz(page).getAttribute('data-kind'))!); await answer(page); await nextQuestion(page); }
    expect(kinds.length).toBeGreaterThan(0);
    expect(kinds).not.toContain('build');
    await expect(page.getByRole('heading', { name: /You got \d of \d/ })).toBeVisible();
  });

  test('with reduced motion the tiles lie still from the start and can be tapped', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openScene(page, 'd03s1?mode=check');
    await page.waitForTimeout(200);
    const at = () => tiles(page).evaluateAll((els) => els.map((e) => (e as HTMLElement).style.transform).join());
    const a = await at(); await page.waitForTimeout(400);
    expect(await at()).toBe(a);
    const words = await wordsOf(page, 'd03', 0);
    for (const w of words) { await tile(page, w).click(); await page.waitForTimeout(80); }
    await expect(page.locator('.verdict')).toHaveText('Right, first time');
  });
});

test.describe('your turn', () => {
  test('your voice stands on the empty headline while you record; then your bars can be moved along the voice by keyboard', async ({ page }) => {
    await page.goto('./'); await page.evaluate(() => navigator.serviceWorker.ready); // the voice is read from the copy the worker keeps
    await openScene(page, 'd03s1?mode=speak');
    await page.locator('.play').click();
    await turnOf(page).getByRole('button', { name: 'Record myself' }).click();
    await page.waitForTimeout(1500);
    const inked = await page.locator('.own-bars').evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0));
    expect(inked).toBe(true);
    await turnOf(page).getByRole('button', { name: /Stop recording/ }).click();
    const slider = page.getByRole('slider', { name: 'Move your bars along the voice' });
    await expect(slider).toBeAttached({ timeout: 20_000 });
    const x = () => page.locator('.lane .mine').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m41);
    const was = await x();
    await slider.focus();
    await page.keyboard.press('Home');
    await expect.poll(x).not.toBe(was);
    await expect(slider).toHaveAttribute('aria-valuetext', /early|late|In line/);
    await expect(turnOf(page).locator('.btn.hot')).toHaveCount(1);
  });

  test('holding the microphone key down records until it is let go', async ({ page }) => {
    await openScene(page, 'd03s1?mode=speak');
    await page.locator('.play').click();
    const b = (await turnOf(page).getByRole('button', { name: 'Record myself' }).boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + 30); await page.mouse.down();
    await expect(turnOf(page)).toHaveAttribute('data-state', 'recording');
    await page.waitForTimeout(900);
    await page.mouse.up();
    await expect(turnOf(page)).toHaveAttribute('data-state', 'recorded');
  });
});

test.describe('the end of a scene', () => {
  const finish = async (page: Page, id: string) => { await openScene(page, id); await page.locator('.play').click(); for (let k = 0; k < 12 && !(await page.locator('.end-card').count()); k++) { await page.keyboard.press('l'); await page.waitForTimeout(350); } await expect(page.locator('.end-card')).toBeVisible({ timeout: 20_000 }); };
  const known = (page: Page, ids: string[]) => page.addInitScript((x) => { localStorage.setItem('bch:handed', 'true'); if (!localStorage.getItem('bch:progress')) localStorage.setItem('bch:progress', JSON.stringify(Object.fromEntries(x.map((i) => [i, { heard: true }])))); }, ids);

  for (const motion of ['no-preference', 'reduce'] as const) test(`the stamp falls on this scene's space of the passport page (motion: ${motion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await known(page, []);
    await finish(page, 'd01s2');
    const space = page.locator('.space[data-scene="d01s2"]');
    await expect(space).toHaveAttribute('data-stamped', 'true');
    await expect(space).toContainText('At the immigration desk');
    await expect(page.locator('.passport-page .stamped')).toHaveText('1 of 6 stamped');
    await expect(page.locator('.knob')).toHaveCount(0);
    await expect(page.locator('.space')).toHaveCount(6);
    await page.getByRole('button', { name: 'A line to keep' }).click();
    await expect(page.locator('.photo-card .ai')).toContainText('AI voice');
    await expect(page.locator('.badge-stamp')).toBeHidden(); // the badge is for a whole day
    await page.getByRole('button', { name: 'Play your line' }).click();
    await expect(page.getByRole('button', { name: 'Play your line' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('the last scene of a day puts the owner\'s badge, undistorted, on the photo card', async ({ page }) => {
    await known(page, ['d01s1', 'd01s3', 'd01s4', 'd01s5', 'd01s6']);
    await finish(page, 'd01s2');
    await expect(page.getByRole('heading', { name: 'Day 1 complete' })).toBeVisible();
    const badge = page.getByRole('img', { name: 'Day 1 complete' });
    await expect(badge).toBeVisible({ timeout: 10_000 });
    expect(await badge.evaluate((i: HTMLImageElement) => [i.currentSrc.includes('img/badge'), Math.abs(i.offsetWidth / i.offsetHeight - i.naturalWidth / i.naturalHeight) < 0.02])).toEqual([true, true]);
  });

  test('one orange key at the end, and the sheets can be turned back to the conversation', async ({ page }) => {
    await known(page, []);
    await finish(page, 'd01s2');
    await expect(page.locator('.end-card .btn.hot')).toHaveText(['Practise my lines']);
    await still(page);
    const b = (await page.locator('.pile').boundingBox())!;
    await drag(page, { x: b.x + 40, y: b.y + b.height / 2 }, { x: b.x + 40 + b.width * 0.6, y: b.y + b.height / 2 }, 100);
    await atLine(page, 6);
    await expect(page.locator('.end-card')).toHaveCount(0);
  });
});

test.describe('day 1, scene 2: the passport', () => {
  test('on the first visit the officer waits for it; the button hands it over; it is asked only once', async ({ page }) => {
    await openScene(page, 'd01s2');
    await page.locator('.play').click();
    const give = page.getByRole('button', { name: 'Hand it over' });
    await expect(give).toBeFocused({ timeout: 15_000 });
    await expect(page.locator('.passport')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(give).toHaveCount(0);
    await expect(page.locator('.passport')).toHaveCount(0);
    await atLine(page, 1);
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.reload();
    await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
    await page.locator('.play').click();
    await atLine(page, 1);
    await expect(give).toHaveCount(0);
  });

  test('or it is thrown: the passport flies, the sheet under it stays', async ({ page }) => {
    await openScene(page, 'd01s2');
    await page.locator('.play').click();
    await expect(page.locator('.passport')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(700);
    const b = (await page.locator('.passport').boundingBox())!;
    await drag(page, { x: b.x + 50, y: b.y + 60 }, { x: b.x + 10, y: b.y - 90 }, 100);
    await expect(topSheet(page)).toHaveAttribute('data-i', '0');
    await atLine(page, 1);
    await expect(page.locator('.passport')).toHaveCount(0);
  });
});
