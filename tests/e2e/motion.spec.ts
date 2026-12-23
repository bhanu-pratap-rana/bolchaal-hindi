import { test, expect, Page } from '@playwright/test';

// Slice 4 (plan step 18, section 7): the one signature motion, "the rekha passes the turn", and its reduced-motion path.
// CSS transitions keyed on data-active / data-heard, transform and opacity only, 240 ms in all; no element.animate().

const SCENE = 'd07s1';

/** Keep a handle on the scene's <audio> (it is never in the DOM) so a test can read the audio clock */
const holdAudio = (page: Page) => page.addInitScript(() => {
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) { (window as any).__audio = this; return play.call(this); };
});

async function openScene(page: Page, id = SCENE) {
  await page.goto(`./#/scene/${id}`);
  await expect(page.locator('.lines .ln').first()).toBeVisible();
  await expect(page.locator('.play')).toBeEnabled({ timeout: 15_000 });
}

/** Seek with the player's own slider, to a time in seconds */
const seekTo = (page: Page, sec: number, duration: number) => page.locator('.timeline input').evaluate((el: HTMLInputElement, v) => {
  el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true }));
}, Math.round((sec / duration) * 1000));

const cuesOf = (page: Page, id = SCENE) => page.evaluate(async (sid) => {
  const lesson = await (await fetch(`data/lessons/${sid.replace(/s\d+$/, '')}.json`)).json();
  const v = lesson.scenes.find((s: any) => s.id === sid).variants.m;
  return { cues: v.cues as [number, number][], duration: v.duration as number };
}, id);

/** Every time a line becomes active: the audio time, what the previous line and the player show in that same task, and the transitions it starts */
const recordFlips = (page: Page) => page.evaluate(() => {
  const w = window as any;
  w.__flips = [];
  const describe = (a: Animation) => {
    const fx = a.effect as KeyframeEffect;
    const el = fx.target as Element;
    const t = fx.getComputedTiming();
    return { kind: a.constructor.name, prop: (a as any).transitionProperty ?? (a as any).animationName ?? '', line: el.closest('.ln')?.getAttribute('data-i') ?? null,
      on: el.classList.contains('rekha') ? 'rekha' : el.classList.contains('ln') ? 'ln' : el.className, pseudo: fx.pseudoElement ?? '',
      delay: Number(t.delay), end: Number(t.endTime) };
  };
  new MutationObserver((recs) => {
    for (const r of recs) {
      const el = r.target as HTMLElement;
      if (r.attributeName !== 'data-active' || el.dataset.active !== 'true' || r.oldValue === 'true') continue;
      const i = Number(el.dataset.i);
      const prev = document.querySelector<HTMLElement>(`.ln[data-i="${i - 1}"]`);
      getComputedStyle(el, '::after').transform; // flush style so this change's transitions exist
      w.__flips.push({ i, t: w.__audio?.currentTime ?? -1, playing: !!w.__audio && !w.__audio.paused,
        prevHeard: prev?.dataset.heard ?? null, prevActive: prev?.dataset.active ?? null,
        nn: document.querySelector('.player .nn')?.textContent, who: el.querySelector('.who-l b')?.textContent,
        anims: document.getAnimations().map(describe) });
    }
  }).observe(document.querySelector('.lines')!, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-active'] });
});
const flips = (page: Page) => page.evaluate(() => (window as any).__flips as any[]);

/** Largest number of running animations seen on any frame, and what they were */
const sampleAnimations = (page: Page) => page.evaluate(() => {
  const w = window as any;
  w.__most = 0; w.__seen = [];
  const tick = () => {
    const a = document.getAnimations();
    if (a.length > w.__most) { w.__most = a.length; w.__seen = a.map((x) => `${x.constructor.name} ${(x as any).transitionProperty ?? (x as any).animationName ?? ''}`); }
    w.__raf = requestAnimationFrame(tick);
  };
  tick();
});

/** Computed state of a line's handoff layers: tint, left bar, rekha track, fill, ink */
const layers = (page: Page, sel: string) => page.locator(sel).evaluate((li) => {
  const r = li.querySelector('.rekha')!;
  const cs = (el: Element, p?: string) => getComputedStyle(el, p);
  return { tint: cs(li, '::before').opacity, bar: cs(li, '::after').transform, barW: cs(li, '::after').width, barH: cs(li, '::after').height,
    rule: parseFloat(cs(li).borderTopWidth), barColor: cs(li, '::after').backgroundColor, color: (() => { const d = document.createElement('i'); d.style.color = 'var(--c)'; li.append(d); const c = cs(d).color; d.remove(); return c; })(),
    liH: li.getBoundingClientRect().height, track: cs(r).transform, fill: cs(r, '::after').transform, fillOpacity: cs(r, '::after').opacity,
    ink: cs(r, '::before').opacity, p: (r as HTMLElement).style.getPropertyValue('--p') };
});

const FULL = ['none', 'matrix(1, 0, 0, 1, 0, 0)'];

test.describe('the rekha passes the turn', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the handoff flips at cue boundaries, with the player in the same task, as a 240 ms transform and opacity sequence', async ({ page }) => {
    await holdAudio(page);
    await openScene(page);
    const { cues, duration } = await cuesOf(page);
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
      expect(f.prevHeard, `line ${f.i - 1} is heard when ${f.i} starts`).toBe('true');
      expect(f.prevActive).toBe('false');
      expect(f.nn, 'the player names the new speaker in the same frame').toBe(f.who);
      const tr = f.anims.filter((a: any) => a.kind === 'CSSTransition');
      expect(f.anims.filter((a: any) => a.kind !== 'CSSTransition'), 'no script or keyframe animation').toEqual([]);
      for (const a of tr) {
        expect(['transform', 'opacity'], JSON.stringify(a)).toContain(a.prop);
        expect(a.end, JSON.stringify(a)).toBeLessThanOrEqual(240);
      }
      const has = (line: number, on: string, pseudo: string, prop: string) =>
        tr.find((a: any) => a.line === String(line) && a.on === on && a.pseudo === pseudo && a.prop === prop);
      // 1. the finished line's rekha thins (scaleY) and turns to ink (opacity)
      expect(has(f.i - 1, 'rekha', '', 'transform'), `thin, line ${f.i - 1}`).toBeTruthy();
      expect(has(f.i - 1, 'rekha', '::before', 'opacity'), `ink, line ${f.i - 1}`).toBeTruthy();
      // 2. 60 ms later the next line's bar grows (scaleY) and its tint fades in (opacity)
      expect(has(f.i, 'ln', '::after', 'transform')?.delay, `bar, line ${f.i}`).toBe(60);
      expect(has(f.i, 'ln', '::before', 'opacity')?.delay, `tint, line ${f.i}`).toBe(60);
      expect(has(f.i, 'rekha', '', 'transform')?.delay, `track, line ${f.i}`).toBe(60);
      // 3. the fill itself never transitions: it follows the audio through --p
      expect(has(f.i, 'rekha', '::after', 'transform')).toBeFalsy();
    }
    expect(seen.map((f) => f.i)).toEqual([1, 2, 3]);
  });

  test('after the handoff: a full bar and tint, a fill that tracks the audio, thin ink on heard lines', async ({ page }) => {
    await openScene(page);
    await page.locator('.play').click();
    await expect(page.locator('.ln[data-active="true"]')).toHaveAttribute('data-i', '1', { timeout: 15_000 });
    await page.waitForTimeout(400);
    const now = await layers(page, '.ln[data-active="true"]');
    expect(now.tint).toBe('1');
    expect(FULL).toContain(now.bar);
    expect(now.barW).toBe('3px');
    expect(parseFloat(now.barH)).toBeCloseTo(now.liH - now.rule, 0); // full height of the row inside its border, if it has one
    expect(now.barColor).toBe(now.color);
    expect(FULL).toContain(now.track);
    expect(Number(now.p)).toBeGreaterThan(0);
    expect(now.fill).toMatch(/^matrix\(0\.\d+, 0, 0, 1, 0, 0\)$/);
    const heard = await layers(page, '.ln[data-i="0"]');
    expect(heard.ink).toBe('1');
    expect(heard.fillOpacity).toBe('0');
    expect(heard.track).toBe('matrix(1, 0, 0, 0.3334, 0, 0)');
    expect(heard.tint).toBe('0');
    expect(heard.bar).toBe('matrix(1, 0, 0, 0, 0, 0)');
    const unheard = await layers(page, '.ln[data-i="3"]');
    expect(unheard.ink).toBe('0');
    expect(unheard.fill).toBe('matrix(0, 0, 0, 1, 0, 0)');
    expect(unheard.track).toBe('matrix(1, 0, 0, 0.3334, 0, 0)');
  });

  test('a heard line that plays again shows the active rekha, not the heard one', async ({ page }) => {
    await openScene(page);
    await page.locator('.play').click();
    await expect(page.locator('.ln[data-active="true"]')).toHaveAttribute('data-i', '1', { timeout: 15_000 });
    await page.getByRole('button', { name: 'Play line 1' }).click();
    const first = page.locator('.ln[data-i="0"]');
    await expect(first).toHaveAttribute('data-active', 'true');
    await expect(first).toHaveAttribute('data-heard', 'true');
    await page.waitForTimeout(400);
    const l = await layers(page, '.ln[data-i="0"]');
    expect(FULL).toContain(l.track);
    expect(l.ink).toBe('0');
    expect(l.fillOpacity).toBe('1');
    expect(l.tint).toBe('1');
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('during playback document.getAnimations() stays empty; the active line shows a static full rekha, bar and tint, and --p is never written', async ({ page }) => {
    await holdAudio(page);
    await openScene(page);
    const { cues, duration } = await cuesOf(page);
    await recordFlips(page);
    await sampleAnimations(page);
    await seekTo(page, cues[1][0] - 0.6, duration);
    await page.locator('.play').click();
    await expect.poll(async () => (await flips(page)).filter((f) => f.playing).map((f) => f.i), { timeout: 15_000 }).toEqual(expect.arrayContaining([1, 2]));
    // the instant the turn passes, everything is already in place
    for (const f of (await flips(page)).filter((x) => x.playing)) {
      expect(f.anims).toEqual([]);
      expect(f.prevHeard).toBe('true');
      expect(f.nn).toBe(f.who);
    }
    const l = await layers(page, '.ln[data-active="true"]');
    expect(l.p).toBe('');
    expect(FULL).toContain(l.fill);
    expect(FULL).toContain(l.track);
    expect(FULL).toContain(l.bar);
    expect(l.tint).toBe('1');
    expect(await page.locator('.rekha[style*="--p"]').count()).toBe(0);
    // the player's timeline still shows the position
    expect(await page.locator('.timeline input').inputValue()).not.toBe('0');
    expect(await page.evaluate(() => (window as any).__most), String(await page.evaluate(() => (window as any).__seen))).toBe(0);
  });

  test('turning reduced motion on mid-scene switches to the static path without a reload', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openScene(page);
    await page.locator('.play').click();
    await expect.poll(() => page.locator('.ln[data-active="true"] .rekha').first().evaluate((r: HTMLElement) => r.style.getPropertyValue('--p')), { timeout: 15_000 }).not.toBe('');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => page.locator('.rekha[style*="--p"]').count()).toBe(0);
    await expect(page.locator('.ln[data-active="true"]')).toHaveAttribute('data-i', '0');
    await sampleAnimations(page);
    await expect(page.locator('.ln[data-active="true"]')).toHaveAttribute('data-i', '1', { timeout: 15_000 });
    await page.waitForTimeout(600);
    expect(await page.locator('.rekha[style*="--p"]').count()).toBe(0);
    expect(FULL).toContain((await layers(page, '.ln[data-active="true"]')).fill);
    expect(await page.evaluate(() => (window as any).__most)).toBe(0);
    // and back: the fill follows the audio again
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(() => page.locator('.rekha[style*="--p"]').count()).toBeGreaterThan(0);
  });
});
