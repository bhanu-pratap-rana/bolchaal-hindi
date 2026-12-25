import { test, expect, Page } from '@playwright/test';
import { atLine, faded, noNotice, openScene, sheet, still, topSheet } from './scene';

// One test for each behaviour the two design reviews of the city design found broken (December 2026).

const PHONES = [[390, 844], [360, 640]] as const;
const rem = (page: Page, size: string) => page.addInitScript((s) => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = s; }); }, size);
const save = (page: Page, data: Record<string, unknown>) => page.addInitScript((d) => { for (const [k, v] of Object.entries(d)) localStorage.setItem(`bch:${k}`, typeof v === 'string' && v.startsWith('raw:') ? v.slice(4) : JSON.stringify(v)); }, data);

test.describe('the place is seen on a phone', () => {
  for (const id of ['d01s1', 'd03s8', 'd04s1', 'd14s6', 'd17s1']) test(`${id}: a quiet header, and more than half of the photo above the sheet is not shaded`, async ({ page }) => {
    await noNotice(page);
    await openScene(page, id, { width: 390, height: 844 });
    await expect(page.locator('.scene-head').getByRole('link', { name: 'Back to day' })).toHaveAttribute('href', `#/day/${id.slice(0, 3)}`);
    for (const name of ['Course', 'Words', 'Passport']) await expect(page.locator('.bar').getByRole('link', { name, exact: true })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
    await expect(page.locator('.scene-head .where')).toHaveText(/^Scene \d+ of \d+$/);
    const m = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect(), head = box('.scene-head');
      return { shade: head.bottom - box('.scene-photo').top, seen: box('.pile').top - box('.scene-photo').top, over: getComputedStyle(document.querySelector('.scene-photo')!, '::after').content, title: box('.titles').right, badge: box('.bar .badge').left };
    });
    expect(m.shade / m.seen).toBeLessThan(0.5);
    expect(m.over, 'no wash over the whole picture').toBe('none');
    expect(m.title).toBeLessThanOrEqual(m.badge);
  });
});

test.describe('voice bars', () => {
  /** Bars that touch a word, or anything that stands over the phrase, at full loudness */
  const touching = (page: Page) => page.evaluate(() => {
    const bad: string[] = [];
    for (const hang of document.querySelectorAll<HTMLElement>('.hang')) {
      if (!hang.offsetWidth || getComputedStyle(hang).visibility === 'hidden' || hang.closest('[inert]')) continue;
      const words = [...hang.querySelectorAll('.hw')], label = hang.previousElementSibling?.getBoundingClientRect();
      for (const line of hang.querySelectorAll('.wire line')) {
        const b = line.getBoundingClientRect();
        for (const w of words) { const r = w.getBoundingClientRect(); if (b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom - 1) bad.push(`${w.textContent} ${[b.top, r.bottom, b.left, r.right].map((n) => n.toFixed(1))}`); }
        if (label && label.height && b.top < label.bottom && b.bottom > label.top && b.right > label.left && b.left < label.right) bad.push('label');
        const edge = hang.closest('[data-sheet]')?.getBoundingClientRect();
        if (edge && b.right > edge.right) bad.push('page edge');
      }
    }
    return bad;
  });
  for (const script of ['both', 'roman']) test(`never stand on a word, a label or the edge (${script})`, async ({ page }) => {
    test.setTimeout(90_000);
    await noNotice(page);
    await save(page, { settings: { script } });
    for (const id of ['d01s2', 'd03s8', 'd07s13', 'd10s1', 'd12s1', 'd17s1']) for (const width of [390, 1280]) {
      await openScene(page, id, { width, height: 844 });
      await still(page);
      expect(await touching(page), `${id} at ${width}`).toEqual([]);
      await page.goto('about:blank');
    }
    for (const hash of ['#/', '#/start']) for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`./${hash}`);
      await expect(page.locator('.hang-line').first()).toBeVisible();
      await faded(page);
      expect(await touching(page), `${hash} at ${width}`).toEqual([]);
    }
  });

  test('while the voice speaks they rise, and still clear the speaker tabs', async ({ page }) => {
    await noNotice(page);
    await openScene(page, 'd01s2', { width: 390, height: 844 });
    await page.locator('.play').click();
    let high = 0;
    for (let k = 0; k < 14; k++) {
      await page.waitForTimeout(120);
      const m = await page.evaluate(() => { const top = document.querySelector('.pile > .page:not([inert])')!; const l = [...top.querySelectorAll('.wire line')].map((e) => e.getBoundingClientRect()); return l.length ? { top: Math.min(...l.map((r) => r.top)), tall: Math.max(...l.map((r) => r.height)), tabs: document.querySelector('.cast')!.getBoundingClientRect().bottom } : null; });
      if (m) { expect(m.top).toBeGreaterThanOrEqual(m.tabs - 1); high = Math.max(high, m.tall); }
    }
    expect(high).toBeGreaterThan(6);
  });
});

test.describe('long lines', () => {
  for (const [w, h] of PHONES) test(`every long line of day 17 can be read whole, in all three scripts, and no row is cut (${w}x${h})`, async ({ page }) => {
    test.setTimeout(120_000);
    await noNotice(page);
    const L = (await (await page.request.get('data/lessons/d17.json')).json()).scenes[0].lines;
    for (const i of [1, 7, 9, 11, 13, 15, 23]) {
      await openScene(page, `d17s1?line=${i}`, { width: w, height: h });
      await atLine(page, i);
      await still(page);
      const top = topSheet(page), got = { hi: '', ro: '', en: '' };
      const more = top.locator('.more');
      for (let k = 0, was = ''; k < 14; k++) {
        const m = await top.evaluate((page_) => {
          const inner = page_.querySelector<HTMLElement>('.page-in')!, b = inner.getBoundingClientRect(), clip = /inset\(([\d.]+)px 0(?:px)? ([\d.]+)px/.exec(inner.style.clipPath), lo = b.top + Number(clip?.[1] || 0), hi = b.bottom - Number(clip?.[2] || 0);
          const flag = page_.querySelector('.flag .i')!.getBoundingClientRect(), range = document.createRange(), cut: string[] = [], seen: Record<string, boolean> = {};
          for (const e of page_.querySelectorAll('.hw, .rw, .hang-en')) { // a row's box is 5 px larger than its letters at both ends
            range.selectNodeContents(e);
            for (const r of e.matches('.hw') ? [e.getBoundingClientRect()] : [...range.getClientRects()]) {
              const mid = (r.top + r.bottom) / 2;
              if (mid > lo && mid < hi) { if (r.top < lo - 5 || r.bottom > hi + 5) cut.push(`${e.textContent} ${[r.top, r.bottom, lo, hi].map(Math.round)}`); if (r.right > flag.left && r.bottom > flag.top && r.top < flag.bottom) cut.push(`flag on ${e.textContent}`); }
              if (e.matches('.hang-en') && r === [...range.getClientRects()].at(-1)) seen.en = true;
            }
          }
          const en = page_.querySelector('.hang-en')!, last = (range.selectNodeContents(en), [...range.getClientRects()].at(-1)!);
          const t = (s: string) => [...page_.querySelectorAll(s)].map((e) => e.textContent).join(' ');
          return { cut, end: last.bottom <= hi + 5, hi: t('.hw'), ro: t('.rw'), en: en.textContent! };
        });
        expect(m.cut, `line ${i + 1}, view ${k + 1}`).toEqual([]);
        if (m.hi !== was) { was = m.hi; got.hi += ` ${m.hi}`; got.ro += ` ${m.ro}`; got.en += ` ${m.en}`; }
        if (!(await more.isVisible()) || !(await more.textContent())!.startsWith('More')) { expect(m.end, `the English of line ${i + 1} is seen to its end`).toBe(true); break; }
        await more.click();
        await page.waitForTimeout(550);
      }
      expect(got.hi.trim()).toBe(L[i].hi.trim()); expect(got.ro.trim()).toBe(L[i].roman.trim()); expect(got.en.trim()).toBe(L[i].en.trim());
      await page.goto('about:blank');
    }
  });
});

test.describe('home', () => {
  for (const [w, h] of [[360, 640], [390, 844], [768, 1024], [1440, 900]]) test(`a full pull on the cover leaves the Roman, the English and the links alone (${w}x${h})`, async ({ page }) => {
    await noNotice(page);
    await page.setViewportSize({ width: w, height: h });
    await page.goto('./');
    const cover = page.locator('.deck > :not([inert])').first();
    await expect(cover.locator('.hang-line')).toBeVisible();
    await faded(page);
    const read = () => cover.evaluate((c) => { const b = (s: string) => { const r = c.querySelector(s)!.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }; return { ro: b('.hang-ro'), en: b('.hang-en'), page: c.getBoundingClientRect().bottom, low: Math.max(...[...c.querySelectorAll('.hw')].map((e) => { const r = e.getBoundingClientRect(); return r.bottom - r.height * 0.12; })) }; });
    const rest = await read(), word = (await cover.locator('.hw').last().boundingBox())!, x = word.x + word.width / 2, y = word.y + word.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(260);
    for (let k = 1; k <= 20; k++) { await page.mouse.move(x, y + k * 12); await page.waitForTimeout(12); }
    const pulled = await read();
    await page.mouse.up();
    expect(pulled.low).toBeGreaterThan(rest.low + 8);
    expect(pulled.low, 'the Hindi stays above the Roman').toBeLessThanOrEqual(pulled.ro.top + 2);
    expect([pulled.ro, pulled.en]).toEqual([rest.ro, rest.en]);
    expect(pulled.en.bottom).toBeLessThan(pulled.page);
  });

  test('nothing of the pages under the cover shows at its edge', async ({ page }) => {
    await page.goto('./');
    const under = page.locator('.deck > [data-under]');
    await expect(under.first()).toBeAttached();
    for (const v of await under.evaluateAll((els) => els.flatMap((e) => [...e.children].map((c) => getComputedStyle(c).visibility)))) expect(v).toBe('hidden');
  });

  for (const w of [375, 390, 768]) test(`the passport is one tap away in the masthead (${w} px)`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 844 });
    await page.goto('./');
    const link = page.locator('.bar').getByRole('link', { name: 'Passport', exact: true }), b = (await link.boundingBox())!;
    expect(b.width).toBeGreaterThanOrEqual(44); expect(b.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    await link.click();
    await expect(page).toHaveURL(/#\/passport$/);
    await expect(link).toHaveAttribute('aria-current', 'page');
  });

  test('a day that was opened but not heard is the next step on home, course and passport alike', async ({ page }) => {
    await save(page, { last: { day: 'd17', scene: 'd17s1' }, previewSeen: true });
    for (const hash of ['#/', '#/course', '#/passport']) {
      await page.goto(`./${hash}`);
      const go = page.locator('main .btn.hot.large').first();
      await expect(go, hash).toHaveText('Start day 17');
      await expect(go, hash).toHaveAttribute('href', '#/scene/d17s1');
      await page.goto('about:blank');
    }
  });
});

test('the title of a day runs edge to edge on a phone, on the same surface as its button', async ({ page }) => {
  for (const width of [390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('./#/day/d03');
    const m = await page.locator('.day-t').evaluate((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, bg: getComputedStyle(e).backgroundColor, photo: document.querySelector('.day-top > .ph')!.getBoundingClientRect().bottom, top: r.top }; });
    expect([m.l, m.r]).toEqual([0, width]);
    expect(m.bg).toBe('rgba(0, 0, 0, 0)');
    expect(m.top).toBeGreaterThanOrEqual(m.photo - 1);
  }
});

test('a word that is the same in Roman and English is said once', async ({ page }) => {
  await openScene(page, 'd03s1');
  await page.evaluate(async () => { const { openGloss } = await import(new URL('js/gloss.js', location.href.split('#')[0]).href); openGloss({ hi: 'ट्रेन', roman: 'train', en: 'Train' }); });
  await expect(page.locator('#gloss-roman')).toHaveText('train');
  await expect(page.locator('#gloss-en')).toBeHidden();
});

test('Check: the signs over the first word keep clear of the play key', async ({ page }) => {
  for (const [width, height] of [[390, 844], [360, 640], [1440, 900]]) {
    await openScene(page, 'd03s1?mode=check', { width, height });
    const gap = await page.evaluate(() => document.querySelector('.q-sheet .hang-line')!.getBoundingClientRect().top - document.querySelector('.q-play')!.getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThanOrEqual(12);
  }
});

test.describe('enlarged text', () => {
  /** Buttons and links that a finger cannot reach: outside the page's width, or under something else once scrolled to */
  const lost = (page: Page) => page.evaluate(async () => {
    const out: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>('.bar a, .bar button, main a, main button:not(.hw)')) {
      if (e.closest('[inert], [hidden], .rail, .deck') || !e.offsetWidth || getComputedStyle(e).visibility === 'hidden' || (e as HTMLButtonElement).disabled) continue;
      e.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = e.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (r.left < -1 || r.right > innerWidth + 1 || !at || !(e.contains(at) || at.contains(e))) out.push(`${e.getAttribute('aria-label') || e.textContent} ${Math.round(r.left)}-${Math.round(r.right)}`);
    }
    return { out, wide: document.documentElement.scrollWidth - innerWidth };
  });
  for (const size of ['150%', '200%']) for (const [w, h] of [[390, 844], [1440, 900]]) test(`every key can be reached, nothing is cut (${size}, ${w}x${h})`, async ({ page }) => {
    test.setTimeout(90_000);
    await rem(page, size);
    await noNotice(page);
    await page.setViewportSize({ width: w, height: h });
    for (const hash of ['#/', '#/start', '#/passport', '#/day/d01', '#/scene/d01s2', '#/scene/d01s2?mode=check']) {
      await page.goto(`./${hash}`);
      await page.locator('main h1').first().waitFor();
      await page.waitForTimeout(1800);
      expect(await lost(page), hash).toEqual({ out: [], wide: 0 });
      const cut = await page.locator('main h1').first().evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return b.right > innerWidth || b.left < 0; });
      expect(cut, `${hash} heading`).toBe(false);
      if (hash.includes('scene')) expect(await page.locator('.dock').evaluate((e) => getComputedStyle(e).position), 'the dock does not cover the page').toBe('static');
      await page.goto('about:blank');
    }
  });

  test('at 320 px the AI-voice label is whole and the EN key is there', async ({ page }) => {
    await noNotice(page);
    for (const height of [568, 640]) {
      await openScene(page, 'd01s2', { width: 320, height });
      await expect(page.getByRole('button', { name: 'EN: show English' })).toBeVisible();
      for (const v of await page.locator('.cast .who:visible .vn').all()) {
        await expect(v).toHaveText(/, AI voice$/);
        expect(await v.evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis')).toBe(true);
      }
      await page.goto('about:blank');
    }
  });

  test('a wide fallback font does not push the Passport heading off the page', async ({ page }) => {
    await page.route(/\.woff2$/, (r) => r.abort());
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.head.append(Object.assign(document.createElement('style'), { textContent: 'h1{font-family:Verdana,sans-serif!important}' })); }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./#/passport');
    const right = await page.locator('main h1').evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right; });
    expect(right).toBeLessThanOrEqual(390);
  });
});

test.describe('saved data of the wrong type', () => {
  const day16 = Object.fromEntries(Array.from({ length: 20 }, (_, k) => [`d16s${k + 1}`, { heard: true }]));
  const CASES: [string, Record<string, unknown>][] = [
    ['progress is null', { progress: null }], ['a progress entry is null', { progress: { d01s1: null } }], ['progress is a list', { progress: [1] }], ['words is null', { words: null }],
    ['the speed is a word', { settings: { speed: 'fast' } }], ['the speed is 99', { settings: { speed: 99 } }], ['settings is a number', { settings: 7 }], ['the dates are null', { progress: day16, heardOn: null, stampsSeen: null }],
    ['the last place is a number', { last: 5 }], ['broken JSON', { progress: 'raw:{', settings: 'raw:nope' }]];
  for (const [name, data] of CASES) test(`${name}: every page still opens`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await save(page, { previewSeen: true, ...data });
    for (const hash of ['#/', '#/course', '#/passport', '#/day/d01', '#/words']) {
      await page.goto(`./${hash}`);
      await expect(page.locator('main h1').first(), hash).toBeVisible();
      await expect(page.locator('main .btn, main .word-days').first(), hash).toBeVisible();
      await expect(page.getByRole('heading', { name: /didn't load/ })).toHaveCount(0);
    }
    await openScene(page, 'd01s1');
    await page.locator('.play').click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('a page that fails to draw says so, and offers to clear what is saved', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('bch:words', '{"x":"known"}'));
    await page.route('**/js/course.js', async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replace('export function renderPassport(main, course) {', 'export function renderPassport(main, course) { throw new Error("test");') }); });
    await page.goto('./#/passport');
    await expect(page.getByRole('heading', { name: /didn't load/ })).toBeVisible();
    page.on('dialog', (d) => d.accept());
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Reset saved data' }).click()]);
    expect(await page.evaluate(() => localStorage.getItem('bch:words'))).toBe('{"x":"known"}'); // put back by the script above: the page did reload
  });
});

test.describe('word times', () => {
  /** The first scene of day 1 with word times from the audio build: every word but the last early, so an estimate cannot look the same */
  async function stub(page: Page, words: (cue: number[], n: number) => number[][] | null) {
    await page.route('**/data/lessons/d01.json', async (r) => {
      const res = await r.fetch(), L = await res.json(), s = L.scenes[1];
      for (const v of ['m', 'f']) s.variants[v].words = s.lines.map((ln: any, i: number) => words(s.variants[v].cues[i], ((v === 'f' && ln.f?.hi) || ln.hi).trim().split(/\s+/).length));
      await r.fulfill({ response: res, json: L });
    });
  }
  const at = (page: Page, sec: number) => page.evaluate(async (t) => { // what is lit at second t of the file
    const deck = document.querySelector('.pile > .page:not([inert])')!;
    return { t, hi: [...deck.querySelectorAll('.hw')].findIndex((e) => e.classList.contains('now')), ro: [...deck.querySelectorAll('.rw')].findIndex((e) => e.classList.contains('now')) };
  }, sec);

  test('the times of the audio build light the words, in the Hindi and the Roman', async ({ page }) => {
    await noNotice(page);
    // line 1 has four words: three within 0.15 s, then the last one for the rest of the line
    await stub(page, ([a, b], n) => Array.from({ length: n }, (_, k) => (k < n - 1 ? [a + k * 0.05, a + (k + 1) * 0.05] : [a + (n - 1) * 0.05, b])));
    await openScene(page, 'd01s2', { width: 390, height: 844 });
    const n = await sheet(page, 0).locator('.hw').count();
    await page.locator('.play').click();
    await expect.poll(() => at(page, 0).then((x) => x.hi), { intervals: [30], timeout: 4000 }).toBe(n - 1);
    expect(Number(await page.locator('.timeline input').inputValue()), 'long before the voice is half way through the line').toBeLessThan(60);
    expect((await at(page, 0)).ro).toBe(n - 1);
  });

  for (const [name, words] of [['null', () => null], ['a list of the wrong length', () => [[0, 1]]]] as const) test(`${name}: the estimate stands in, word after word`, async ({ page }) => {
    await noNotice(page);
    await stub(page, words as any);
    await openScene(page, 'd01s2', { width: 390, height: 844 });
    const n = await sheet(page, 0).locator('.hw').count(), seen = new Set<number>();
    await page.locator('.play').click();
    for (let k = 0; k < 60 && !seen.has(n - 1); k++) { seen.add((await at(page, 0)).hi); await page.waitForTimeout(40); }
    seen.delete(-1);
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  test('a cover on home uses them too', async ({ page }) => {
    await noNotice(page);
    await page.route('**/data/course.json', async (r) => {
      const res = await r.fetch(), c = await res.json(), x = c.covers[0], n = x.hi.trim().split(/\s+/).length;
      x.words = Object.fromEntries(['m', 'f'].map((v) => [v, Array.from({ length: n }, (_, k) => (k < n - 1 ? [x.cue[v][0] + k * 0.05, x.cue[v][0] + (k + 1) * 0.05] : [x.cue[v][0] + (n - 1) * 0.05, x.cue[v][1]]))]));
      await r.fulfill({ response: res, json: c });
    });
    await page.goto('./');
    const cover = page.locator('.deck > :not([inert])').first(), n = await cover.locator('.hw').count();
    await cover.locator('.key').first().click();
    await expect(cover.locator('.hw').nth(n - 1)).toHaveClass(/now/, { timeout: 4000 });
    const prog = await cover.locator('.key').first().evaluate((e) => Number((e as HTMLElement).style.getPropertyValue('--prog')));
    expect(prog).toBeLessThan(0.6);
  });
});

test('About credits the maker of the voices and of the codec, and still says they are AI-generated', async ({ page }) => {
  await page.goto('./#/about');
  const s = page.locator('section[aria-labelledby="about-voices"]');
  await expect(s).toContainText('Every voice in this course is AI-generated');
  await expect(s).toContainText('Maya 2 Native by Maya Research (Apache-2.0)');
  await expect(s.getByRole('link', { name: 'Mimi' })).toHaveAttribute('href', 'https://huggingface.co/kyutai/mimi');
  await expect(s.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
});

test.describe('nothing covers a label', () => {
  test('Roman only, Check: the question sheet starts below the Preview chip', async ({ page }) => {
    await noNotice(page);
    await page.addInitScript(() => localStorage.setItem('bch:settings', '{"script":"roman"}'));
    await openScene(page, 'd03s1?mode=check', { width: 390, height: 844 });
    const chip = (await page.locator('.preview-chip>span').boundingBox())!, card = (await page.locator('.q-sheet').boundingBox())!;
    expect(card.y).toBeGreaterThanOrEqual(chip.y + chip.height);
  });
  test('200% text: a role name stays inside its tab', async ({ page }) => {
    await noNotice(page);
    await page.addInitScript(() => addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '200%'; }));
    await openScene(page, 'd03s1', { width: 390, height: 844 });
    const out = await page.locator('.cast .who').evaluateAll((tabs) => tabs.flatMap((t) => {
      const b = t.getBoundingClientRect(), mark = t.querySelector('.mk')?.getBoundingClientRect(), r = document.createRange();
      return [...t.querySelectorAll('.nm, .vn')].flatMap((e) => { r.selectNodeContents(e); return [...r.getClientRects()].filter((c) => c.left < b.left || c.right > b.right || (mark?.width && c.left < mark.right && c.right > mark.left && c.top < mark.bottom && c.bottom > mark.top)).map(() => e.textContent); });
    }));
    expect(out).toEqual([]);
  });
  test('home on a laptop: the pile of covers stands clear of the row under it', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('bch:last', '{"day":"d01","scene":"d01s2"}'); localStorage.setItem('bch:progress', '{"d01s2":{"heard":true}}'); localStorage.setItem('bch:handed', 'true'); });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./'); await still(page);
    const pile = Math.max(...await page.locator('.front .pile>*').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().bottom)));
    for (const b of await page.locator('.band .btn, .band a, .band .choose').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().top))) expect(b).toBeGreaterThan(pile + 5);
  });
});
