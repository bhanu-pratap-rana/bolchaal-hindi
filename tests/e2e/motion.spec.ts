import { test, expect, Page } from '@playwright/test';
import { atLine, openScene, sheet, still, topSheet } from './scene';

// The one signature motion of a scene, "the sheet passes the turn": in the pause between two lines the sheet is turned, the
// tab of the next speaker comes forward, and the words light as they are spoken. Springs move transform and opacity only;
// with reduced motion the same changes happen at once.

const SCENE = 'd07s13';
const holdAudio = (page: Page) => page.addInitScript(() => {
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) { (window as any).__audio = this; return play.call(this); };
});

/** Seek with the player's own slider, to a time in seconds */
const seekTo = (page: Page, sec: number, duration: number) => page.locator('.timeline input').evaluate((el: HTMLInputElement, v) => {
  el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true }));
}, Math.round((sec / duration) * 1000));

const cuesOf = (page: Page, id = SCENE) => page.evaluate(async (sid) => {
  const lesson = await (await fetch(`data/lessons/${sid.replace(/s\d+$/, '')}.json`)).json();
  const v = lesson.scenes.find((s: any) => s.id === sid).variants.m;
  return { cues: v.cues as [number, number][], duration: v.duration as number };
}, id);

/** Every time a line becomes active: the audio time, and what the pile and the tabs show in that same task */
const recordFlips = (page: Page) => page.evaluate(() => {
  const w = window as any;
  w.__flips = []; w.__props = {}; w.__anims = [];
  new MutationObserver(() => {
    const i = Number(document.querySelector<HTMLElement>('.stage')!.dataset.line), top = document.querySelector<HTMLElement>('.pile > .page:not([inert])')!;
    w.__flips.push({ i, t: w.__audio?.currentTime ?? -1, playing: !!w.__audio && !w.__audio.paused, top: Number(top.dataset.i),
      who: document.querySelector('.cast .who[data-on="true"] .nm')?.textContent, name: top.getAttribute('aria-label')!.split(', ').slice(1).join(', ') });
  }).observe(document.querySelector('.stage')!, { attributes: true, attributeFilter: ['data-line'] });
  // what the springs write, and what CSS or scripts animate, on every frame
  new MutationObserver((recs) => { for (const r of recs) for (const p of (r.target as HTMLElement).style) w.__props[p] = 1; })
    .observe(document.querySelector('.pile')!, { attributes: true, attributeFilter: ['style'], subtree: true });
  const tick = () => { for (const a of document.getAnimations()) w.__anims.push(`${a.constructor.name} ${(a as any).transitionProperty ?? (a as any).animationName ?? ''}`); requestAnimationFrame(tick); };
  tick();
});
const flips = (page: Page) => page.evaluate(() => (window as any).__flips as any[]);

test.describe('the sheet passes the turn', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the turn is taken in the pause, and at every cue the sheet, the tab and the sound agree', async ({ page }) => {
    await holdAudio(page);
    await openScene(page, SCENE);
    const { cues, duration } = await cuesOf(page);
    await still(page);
    await recordFlips(page);
    await seekTo(page, cues[1][0] - 0.8, duration);
    await page.locator('.play').click();
    await expect.poll(async () => (await flips(page)).filter((f) => f.playing).map((f) => f.i), { timeout: 15_000 }).toEqual(expect.arrayContaining([1, 2, 3]));
    await page.getByRole('button', { name: 'Pause' }).click();
    const seen = (await flips(page)).filter((f) => f.playing && f.i >= 1 && f.i <= 3);
    for (const f of seen) {
      const start = cues[f.i][0];
      // the player switches 50 ms before a cue (ScenePlayer.lineAt); allow one or two animation frames after it
      expect(f.t, `line ${f.i}`).toBeGreaterThanOrEqual(start - 0.05 - 0.02);
      expect(f.t, `line ${f.i}`).toBeLessThanOrEqual(start + 0.12);
      expect(f.top, `sheet at line ${f.i}`).toBe(f.i);
      expect(f.who, 'the tab in front is the speaker of this sheet').toBe(f.name);
    }
    expect(seen.map((f) => f.i)).toEqual([1, 2, 3]);
    // nothing that costs a layout is moved, frame by frame
    const props = await page.evaluate(() => Object.keys((window as any).__props));
    expect(props.filter((p) => !['transform', 'transform-origin', 'visibility', 'z-index', 'will-change', 'opacity', 'font-size'].includes(p) && !p.startsWith('--'))).toEqual([]);
    expect((await page.evaluate(() => [...new Set((window as any).__anims as string[])])).filter((a) => !/^CSSTransition (transform|opacity)$/.test(a))).toEqual([]);
  });

  test('Hindi and Roman light together, word by word, and stay lit once said', async ({ page }) => {
    await openScene(page, SCENE);
    await page.locator('.play').click();
    await atLine(page, 1);
    const lit = () => sheet(page, 1).evaluate((el) => ({ hi: el.querySelectorAll('.hw.said').length, ro: el.querySelectorAll('.rw.said').length, now: el.querySelectorAll('.rw.now').length }));
    await expect.poll(async () => (await lit()).ro, { timeout: 5000 }).toBeGreaterThan(0);
    const a = await lit();
    expect(a.now).toBe(1);
    expect(a.hi).toBeGreaterThan(0);
    // the spoken word is underlined, so it never rests on colour alone
    await expect(sheet(page, 1).locator('.rw.now')).toHaveCSS('text-decoration-line', 'underline');
  });

  test('a sheet in flight can be caught and thrown on: two quick throws turn two sheets', async ({ page }) => {
    await openScene(page, SCENE);
    await still(page);
    const b = (await page.locator('.pile').boundingBox())!, y = b.y + b.height * 0.55;
    // The page measures the speed of a throw from the times of the events, and a slow machine sends them too far apart to be a
    // throw. So each event carries the time it has in a real one: 8 ms after the last.
    const mouse = await page.context().newCDPSession(page);
    const flick = async (x0: number, x1: number) => {
      const t0 = Date.now() / 1000 - 0.06, at = (k: number) => x0 + ((x1 - x0) * k) / 6;
      const send = (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', k: number, ms: number, held: boolean) => mouse.send('Input.dispatchMouseEvent', { type, x: at(k), y, button: held || type === 'mouseReleased' ? 'left' : 'none', buttons: held ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1, timestamp: t0 + ms / 1000 });
      await send('mouseMoved', 0, 0, false);
      await send('mousePressed', 0, 1, true);
      for (let k = 1; k <= 6; k++) await send('mouseMoved', k, 1 + k * 8, true);
      await send('mouseReleased', 6, 52, false);
    };
    await flick(b.x + b.width - 30, b.x + b.width - 190);
    await page.waitForTimeout(130); // the first sheet is still in the air, the finger lands on the next one
    await flick(b.x + b.width - 30, b.x + b.width - 190);
    await expect(topSheet(page)).toHaveAttribute('data-i', '2');
    await atLine(page, 2);
    await still(page);
    await flick(b.x + 60, b.x + 240); // and back
    await atLine(page, 1);
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('sheets change at once, words light without moving, and nothing animates', async ({ page }) => {
    await holdAudio(page);
    await openScene(page, SCENE);
    const { cues, duration } = await cuesOf(page);
    await recordFlips(page);
    await seekTo(page, cues[1][0] - 0.6, duration);
    await page.locator('.play').click();
    await expect.poll(async () => (await flips(page)).filter((f) => f.playing).map((f) => f.i), { timeout: 15_000 }).toEqual(expect.arrayContaining([1, 2]));
    for (const f of (await flips(page)).filter((x) => x.playing)) { expect(f.top).toBe(f.i); expect(f.who).toBe(f.name); }
    await expect.poll(() => topSheet(page).locator('.hw.said').count()).toBeGreaterThan(0);
    expect(await topSheet(page).locator('.hw').evaluateAll((els) => els.filter((e) => (e as HTMLElement).style.transform).length)).toBe(0);
    expect(await page.evaluate(() => (window as any).__anims)).toEqual([]);
    // one step of the key: the new sheet lies flat in the same frame
    const flat = await page.evaluate(() => { document.querySelector<HTMLElement>('.next')!.click(); const t = document.querySelector<HTMLElement>('.pile > .page:not([inert])')!; return new DOMMatrix(getComputedStyle(t).transform); });
    expect([flat.m41, flat.m42, flat.a]).toEqual([0, 0, 1]);
    expect(await page.locator('.timeline input').inputValue()).not.toBe('0');
  });

  test('turning reduced motion on mid-scene switches to the still path without a reload', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openScene(page, SCENE);
    await page.locator('.play').click();
    await atLine(page, 0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await atLine(page, 1);
    await expect.poll(() => topSheet(page).locator('.hw.said').count()).toBeGreaterThan(0);
    expect(await topSheet(page).locator('.hw').evaluateAll((els) => els.filter((e) => (e as HTMLElement).style.transform).length)).toBe(0);
  });
});
