import { test, expect, Page } from '@playwright/test';

// The shared parts that can be held, pulled and thrown, and the plain keys that do the same:
// the hanging line (js/line.js, js/voice.js), the rail and the deck (js/touch.js), the tile tray (js/world.js).

const spyAudio = (page: Page) => page.addInitScript(() => {
  const Real = window.Audio;
  (window as any).__audios = [];
  window.Audio = function (...a: any[]) { const x = new Real(...a); (window as any).__audios.push(x); return x; } as any;
});
const audio = (page: Page) => page.evaluate(() => { const a = (window as any).__audios.at(-1) as HTMLAudioElement | undefined; return a ? { t: a.currentTime, rate: a.playbackRate, paused: a.paused } : { t: 0, rate: 1, paused: true }; });
const key = (page: Page) => page.locator('.cover').first().getByRole('button', { name: /^Play: / });

async function home(page: Page) {
  await spyAudio(page);
  await page.goto('./');
  await expect(key(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700); // the first wave along the string
}
const middle = async (page: Page, sel: string) => { const b = (await page.locator(sel).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height * 0.6 }; };

test.describe('the hanging line', () => {
  test('a tap plays it once; holding repeats it; pulling down slows it; letting go returns to normal', async ({ page }) => {
    await home(page);
    const at = await middle(page, '.cover .hw >> nth=0');
    await page.mouse.click(at.x, at.y);
    await expect.poll(async () => (await audio(page)).t).toBeGreaterThan(0);
    await expect(key(page)).toHaveAttribute('aria-pressed', 'false', { timeout: 15_000 }); // once, then quiet
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await expect(page.locator('.cover .say').first()).toHaveClass(/held/);
    await expect(key(page)).toHaveAttribute('aria-pressed', 'true');
    // held: it comes back to its start by itself
    let high = 0, again = false;
    await expect.poll(async () => { const { t } = await audio(page); if (t < high - 0.5) again = true; high = Math.max(high, t); return again; }, { timeout: 20_000, intervals: [80] }).toBe(true);
    await page.mouse.move(at.x, at.y + 200, { steps: 8 });
    await expect.poll(async () => (await audio(page)).rate).toBeLessThan(0.75);
    // the word is under the finger, within the room that is reserved for it
    const drop = await page.locator('.cover >> nth=0 >> .hw').first().evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42 / parseFloat(getComputedStyle(el).fontSize));
    expect(drop).toBeGreaterThan(0.15);
    expect(drop).toBeLessThanOrEqual(0.37);
    await page.mouse.up();
    await expect(page.locator('.cover .say').first()).not.toHaveClass(/held/);
    await expect.poll(async () => (await audio(page)).rate).toBe(1);
    await expect(key(page)).toHaveAttribute('aria-pressed', 'false', { timeout: 15_000 });
  });

  test('the same by keyboard: Enter plays and stops, keeping it down repeats', async ({ page }) => {
    await home(page);
    await key(page).focus();
    await page.keyboard.press('Enter');
    await expect(key(page)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(key(page)).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.down('Enter');
    let high = 0, again = false;
    await expect.poll(async () => { const { t } = await audio(page); if (t < high - 0.5) again = true; high = Math.max(high, t); return again; }, { timeout: 20_000, intervals: [80] }).toBe(true);
    await page.keyboard.up('Enter');
    await expect(key(page)).toHaveAttribute('aria-pressed', 'false', { timeout: 15_000 });
  });

  test('Repeat and Slow keys switch what holding and pulling do', async ({ page }) => {
    await home(page);
    const calls = await page.evaluate(async () => {
      const { holdKeys } = await import(new URL('js/voice.js', location.href.split('#')[0]).href);
      const out: string[] = [];
      const [repeat, slow] = holdKeys({ play: (o: any) => out.push(`play ${o.loop}`), loop: (x: boolean) => out.push(`loop ${x}`), rate: (r: number | null) => out.push(`rate ${r}`) });
      document.querySelector('main')!.append(repeat, slow);
      slow.click(); repeat.click(); repeat.click(); slow.click();
      return { out, names: [repeat.getAttribute('aria-label'), slow.getAttribute('aria-label')], pressed: [repeat, slow].map((b: Element) => b.getAttribute('aria-pressed')) };
    });
    expect(calls).toEqual({ out: ['rate 0.7', 'play true', 'rate 0.7', 'loop false', 'rate null'], names: ['Repeat this line', 'Slow down'], pressed: ['false', 'false'] });
  });

  test('with reduced motion the words stay still while the voice lights them', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await home(page);
    await key(page).click();
    await expect(page.locator('.cover .hw.said').first()).toBeAttached({ timeout: 10_000 });
    const moved = await page.locator('.cover >> nth=0 >> .hw').evaluateAll((els) => els.filter((e) => (e as HTMLElement).style.transform).length);
    expect(moved).toBe(0);
  });
});

test.describe('the strip of days', () => {
  test('the arrow keys beside it move it one day; a throw moves it and does not open the day under the finger', async ({ page }) => {
    await page.goto('./');
    const strip = page.locator('.strip');
    await strip.scrollIntoViewIfNeeded();
    const x = (n: number) => page.locator('.strip .ticket').nth(n).evaluate((e) => e.getBoundingClientRect().left);
    const before = await x(0);
    await page.getByRole('button', { name: 'Later days' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => x(0)).toBeLessThan(before - 100);
    await page.getByRole('button', { name: 'Earlier days' }).click();
    await expect.poll(async () => Math.abs((await x(0)) - before)).toBeLessThan(2);
    const b = (await page.locator('.strip .ticket').nth(0).boundingBox())!;
    const vp = page.viewportSize()!;
    const y = Math.min(b.y + b.height / 2, vp.height - 20), x0 = Math.min(b.x + b.width - 20, vp.width - 20);
    await page.mouse.move(x0, y);
    await page.mouse.down();
    await page.mouse.move(x0 - 240, y, { steps: 8 }); // far enough to count without its speed, which a busy machine loses
    await page.mouse.up();
    await expect.poll(() => x(0)).toBeLessThan(before - 100);
    expect(new URL(page.url()).hash).not.toContain('day');
  });
});

test.describe('the deck', () => {
  test('next and previous turn one sheet; sheets below are inert', async ({ page }) => {
    await page.goto('./#/about');
    const r = await page.evaluate(async () => {
      const { deck } = await import(new URL('js/touch.js', location.href.split('#')[0]).href);
      const el = document.createElement('div'); el.style.cssText = 'position:relative;width:300px;height:300px';
      const pages = [0, 1, 2].map((n) => { const p = document.createElement('div'); p.className = 'page'; p.style.cssText = 'position:absolute;inset:0'; p.textContent = String(n); el.append(p); return p; });
      document.querySelector('main')!.prepend(el);
      const seen: any[] = [];
      const d = deck(el, pages, { onChange: (i: number, by: string) => seen.push([i, by]) });
      const inert = () => pages.map((p) => p.inert);
      const a = inert(); d.next(); await new Promise((r) => setTimeout(r, 900)); const b = inert(); d.prev(); await new Promise((r) => setTimeout(r, 900));
      const out = { a, b, c: inert(), seen, i: d.i }; d.destroy(); return out;
    });
    expect(r.a).toEqual([false, true, true]);
    expect(r.b).toEqual([true, false, true]);
    expect(r.c).toEqual([false, true, true]);
    expect(r.i).toBe(0);
    expect(r.seen.map((x: any) => x[0])).toEqual([1, 0]);
  });
});

// The three rules that keep a Check answer honest
test.describe('the tile tray', () => {
  async function tray(page: Page) {
    await page.goto('./#/about');
    await page.locator('main h1').waitFor();
    await page.evaluate(async () => {
      const { world } = await import(new URL('js/world.js', location.href.split('#')[0]).href);
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;left:20px;top:300px;width:320px;height:200px;z-index:999;background:#fff';
      document.body.append(box);
      const w = window as any; w.__lifted = []; w.__tapped = [];
      w.__world = world({ w: 320, h: 200, onLift: (b: any) => { w.__lifted.push(b.name); w.__world.remove(b); }, onTap: (b: any) => w.__tapped.push(b.name) });
      for (const [name, x, y] of [['under', 160, 170], ['top', 160, 110], ['side', 50, 170]] as const) {
        const el = document.createElement('button'); el.textContent = name; el.style.cssText = 'position:absolute;left:0;top:0;width:90px;height:50px;touch-action:none';
        box.append(el);
        w.__world.add({ name, el, x, y, w: 90, h: 50 });
      }
    });
    await expect.poll(() => page.evaluate(() => (window as any).__world.awake), { timeout: 8000 }).toBe(false);
  }
  const at = (page: Page, name: string) => page.evaluate((n) => { const b = (window as any).__world.bodies.find((x: any) => x.name === n); return b && { x: 20 + b.x, y: 300 + b.y }; }, name);
  const lifted = (page: Page) => page.evaluate(() => (window as any).__lifted);

  test('lifting a tile out from below a neighbour takes only that tile', async ({ page }) => {
    await tray(page);
    const p = (await at(page, 'under'))!;
    await page.mouse.move(p.x, p.y); await page.mouse.down();
    await page.mouse.move(p.x, 240, { steps: 12 });
    await page.waitForTimeout(150);
    await page.mouse.up();
    expect(await lifted(page)).toEqual(['under']);
    await page.waitForTimeout(600);
    expect(await lifted(page)).toEqual(['under']);
    const left = await page.evaluate(() => (window as any).__world.bodies.map((b: any) => [b.name, b.y - b.h / 2 >= -1 && b.y + b.h / 2 <= 203 && b.x > 0 && b.x < 320]));
    expect(left.sort()).toEqual([['side', true], ['top', true]]);
  });

  test('a quick upward throw counts, also when the finger lets go over the tray; a slow release does not', async ({ page }) => {
    await tray(page);
    const p = (await at(page, 'side'))!;
    await page.mouse.move(p.x, p.y); await page.mouse.down();
    await page.mouse.move(p.x + 12, p.y - 30, { steps: 4 });
    await page.waitForTimeout(250); // came to rest in the hand
    await page.mouse.up();
    expect(await lifted(page)).toEqual([]);
    await expect.poll(() => page.evaluate(() => (window as any).__world.awake), { timeout: 8000 }).toBe(false);
    const q = (await at(page, 'side'))!;
    // real event times decide the speed, so send the throw from inside the page
    await page.evaluate(async ({ x, y }) => {
      const el = document.elementFromPoint(x, y)!;
      const send = (type: string, dy: number) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 7, pointerType: 'touch', button: 0, clientX: x, clientY: y + dy }));
      send('pointerdown', 0);
      for (const dy of [-15, -32, -50, -68]) { await new Promise((r) => setTimeout(r, 14)); send('pointermove', dy); }
      send('pointerup', -70);
    }, q);
    expect(await lifted(page)).toEqual(['side']);
  });

  test('Enter on a tile is a tap', async ({ page }) => {
    await tray(page);
    await page.getByRole('button', { name: 'side' }).focus();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => (window as any).__tapped)).toEqual(['side']);
  });
});
