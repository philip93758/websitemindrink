// Run node tools/more-serving-sizes-qa.cjs with the existing Playwright setup.
// Optional MINDRINK_QA_SCREENSHOT_DIR must be an existing private directory.
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { calculatorSetup, origin } = require('./calculator-qa-context.cjs');
const pages = require('../tests/fixtures/calculator-examples.json');
const expected = require('../tests/fixtures/more-serving-sizes.json');
const { servings } = require('../tests/fixtures/servings.cjs');
const comparisons = require('../tests/fixtures/drink-comparisons.json');
const out = process.env.MINDRINK_QA_SCREENSHOT_DIR;
const sizes = [
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [1280, 900],
];
const metrics = {},
  counts = {},
  errors = [],
  missing = [],
  external = [],
  failures = [],
  skipped = [];
const capture = async (p, name) => {
  if (out) await p.screenshot({ path: path.join(out, name + '.png') });
};
const url = (lang) => origin + '/' + pages[lang].path.slice(0, -10);
const guideEdition = (lang) => lang === 'en-gb' ? 'en' : pages[lang]?.guideArrivals === false ? 'pt' : lang;
const guide = (lang) => {
  const edition = guideEdition(lang);
  return origin + '/' + (edition === 'en' ? '' : edition + '/') + 'alcohol-units.html#drink-examples';
};
const snap = (p) =>
  p.evaluate(() => ({
    fields: [...document.querySelectorAll('.drink-editor input,.drink-editor select')].map((e) => [
      e.value,
      e.validity.valid,
      e.getAttribute('aria-invalid'),
      e.validationMessage,
    ]),
    content: [
      '#total-rows',
      '#total-totals',
      '#total-equivalent-container',
      '#selected-calculator-status',
      '.example-choice',
      '.example-selected',
      '.serving-return',
      '.example-back',
    ].map((s) => document.querySelector(s)?.outerHTML),
    storage: [{ ...localStorage }, { ...sessionStorage }],
    location: [location.href, history.length, history.state],
  }));
const align = (l) =>
  l.evaluate((e) =>
    scrollBy({
      top:
        e.getBoundingClientRect().top - document.querySelector('header').getBoundingClientRect().bottom - 8,
      behavior: 'instant',
    }),
  );
async function measure(p, open) {
  const result = await p.evaluate(() => {
    const d = document.querySelector('.more-servings'),
      s = d.closest('section'),
      r = (e) => e.getBoundingClientRect(),
      top = r(s.querySelector('h2')).top;
    const bad = [];
    for (const e of d.querySelectorAll('summary,th,td,a,p')) {
      if (!d.open && e.tagName !== 'SUMMARY') continue;
      const b = r(e),
        range = document.createRange();
      range.selectNodeContents(e);
      if (
        !b.height ||
        b.left < 0 ||
        b.right > innerWidth + 1 ||
        e.scrollWidth > e.clientWidth + 1 ||
        e.scrollHeight > e.clientHeight + 1 ||
        [...range.getClientRects()].some(
          (t) => t.left < b.left - 1 || t.right > b.right + 1 || t.top < b.top - 2 || t.bottom > b.bottom + 2,
        )
      )
        bad.push(e.tagName);
      if (e.matches('th') && e.nextElementSibling && b.right > r(e.nextElementSibling).left + 1)
        bad.push('overlap');
    }
    const bottom = r(d.querySelector('tbody tr:last-child')).bottom;
    return {
      open: d.open,
      summary: r(d.querySelector('summary')).height,
      bad,
      overflow: Math.max(document.documentElement.scrollWidth - innerWidth, d.scrollWidth - d.clientWidth),
      height: r(s).height,
      next: r(s.nextElementSibling).top - top,
      last: d.open ? bottom - top : null,
      travel: d.open
        ? Math.max(0, bottom - top + r(document.querySelector('header')).bottom + 8 - innerHeight)
        : null,
    };
  });
  assert.equal(result.open, open);
  assert.ok(result.summary >= 44);
  assert.deepEqual(result.bad, []);
  assert.ok(result.overflow <= 1, 'overflow ' + result.overflow);
  return result;
}
async function inspect(p, lang) {
  const d = p.locator('.more-servings');
  const f = expected[lang];
  assert.equal(await d.getByRole('table', { name: /.+/ }).count(), 1);
  assert.deepEqual(await d.getByRole('columnheader').allTextContents(), f.headers);
  assert.equal(await d.getByRole('rowheader').count(), f.rows.length);
  assert.deepEqual(
    await d
      .locator('tbody tr')
      .evaluateAll((rows) =>
        rows.map((r) => [
          r.cells[0].firstChild.textContent.trim(),
          r.cells[0].querySelector('span').textContent,
          r.cells[1].innerText.replace(/\n/g, ' / '),
        ]),
      ),
    f.rows.map((row) => row.slice(0, 3)),
  );
  const link = d.locator('a');
  assert.ok(
    (await link.getAttribute('aria-label')).startsWith(
      (await link.textContent()).split('↗')[0].trim() + ' — ',
    ),
  );
  assert.ok(await d.locator('.bottle-and-pour').isVisible());
  if (lang === 'en-gb') assert.ok(await d.locator('a + p').isVisible());
}
async function visit(p, lang, keyboard, js = true, shot) {
  const link = p.locator('.more-servings a');
  await link.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  if (keyboard) await link.focus();
  const start = await p.evaluate(() => scrollY);
  const context = p.context();
  const popup = context.waitForEvent('page', { timeout: 8000 });
  await (keyboard ? link.press('Enter') : link.click());
  const other = await popup;
  other.setDefaultTimeout(8000);
  try {
    await other.waitForLoadState('load');
    assert.equal(context.pages().length, 2);
    assert.equal(other.url(), guide(lang));
    assert.equal(await other.evaluate(() => window.opener === null), true);
    const marker = other.locator('#drink-examples');
    await marker.waitFor();
    assert.ok(
      await marker.evaluate((e) => {
        const b = e.getBoundingClientRect();
        return (
          b.top >= document.querySelector('header').getBoundingClientRect().bottom - 1 &&
          b.bottom <= innerHeight
        );
      }),
      'guide anchor position',
    );
    const source = guideEdition(lang);
    assert.deepEqual(
      (await other.locator('.serving-table thead th').allTextContents()).slice(0, 2),
      expected[source].headers,
    );
    if (shot) await capture(other, shot + '-guide');
    if (js) {
      const row = servings(source)[0];
      await other.locator(row.hash).click();
      await other.waitForURL(url(source) + row.hash);
      assert.equal(await other.locator('#total-rows .total-row').count(), 0);
      assert.deepEqual(
        (await snap(other)).fields.slice(1).map((a) => +a[0]),
        [row.ml, row.abv, 1],
      );
      await other.goBack();
      assert.equal(other.url(), guide(lang));
      await other.goForward();
      assert.equal(other.url(), url(source) + row.hash);
    }
  } finally {
    await other.close();
  }
  assert.ok(await p.locator('.more-servings[open]').isVisible());
  assert.ok(Math.abs((await p.evaluate(() => scrollY)) - start) < 2, 'original scroll');
  assert.ok(await link.evaluate((a) => a === document.activeElement), 'original focus');
}
async function matrix(p, lang, width, mode) {
  const key = lang + width,
    js = mode !== 'static',
    zoom = mode === 'zoom';
  const d = p.locator('.more-servings'),
    s = d.locator('summary'),
    link = d.locator('a');
  const activate = () => (width < 768 ? s.tap() : s.click());
  assert.equal(await d.count(), 1);
  assert.ok(await link.isHidden());
  if (zoom) await p.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  const editor = await p.evaluate(() =>
    [
      ...document.querySelectorAll(
        'h1,.drink-editor input,.drink-editor select,#selected-grams,#total-add-row',
      ),
    ].map((e) => {
      const r = e.getBoundingClientRect();
      return [e.value || e.innerText, r.x, r.y, r.width, r.height];
    }),
  );
  const closed = await measure(p, false);
  const label = await d.locator('table').getAttribute('aria-label');
  assert.equal((await s.textContent()).trim(), label + ' ' + expected[lang].rows.length);
  assert.equal(await d.locator('a,button,input,select').count(), 1);
  assert.equal(await p.locator('.drink-examples tbody tr').count(), pages[lang].rows.length);
  await align(p.locator('.drink-examples tbody tr').last());
  if (js) await capture(p, key + (zoom ? '-zoom' : '') + '-closed');
  await activate();
  const open = await measure(p, true);
  assert.ok(
    await s.evaluate(
      (el) =>
        !document.activeElement.matches('select,input,textarea') &&
        el.getBoundingClientRect().bottom > document.querySelector('header').getBoundingClientRect().bottom,
    ),
  );
  await inspect(p, lang);
  if (js) {
    // Allow the native touch highlight to fade before capturing.
    await p.waitForTimeout(350);
    await capture(p, key + (zoom ? '-zoom' : '') + '-open');
  }
  await link.scrollIntoViewIfNeeded();
  assert.ok(await link.isVisible());
  const next = p.locator('section:has(.drink-examples) + section h2').first();
  await next.scrollIntoViewIfNeeded();
  assert.ok(await next.isVisible());
  if (zoom) {
    await align(link);
    await capture(p, key + '-zoom-bottom');
    await activate();
    await measure(p, false);
    return;
  }
  if (!js) await visit(p, lang, false, false);
  await activate();
  assert.ok(await link.isHidden());
  assert.equal((await measure(p, false)).height, closed.height);
  if (!js) return;
  metrics[key] = { editor, closed, open };
  await s.press('Tab');
  assert.ok(await link.evaluate((e) => document.activeElement !== e));
  await s.press('Enter');
  assert.ok(
    await s.evaluate((e) => document.activeElement === e && getComputedStyle(e).outlineStyle !== 'none'),
  );
  await p.keyboard.press('Tab');
  assert.ok(await link.evaluate((e) => document.activeElement === e));
  await p.keyboard.press('Shift+Tab');
  await p.keyboard.press('Space');
  assert.ok(await link.isHidden());
  const viewport = p.viewportSize();
  const add = p.locator('#total-add-row'),
    abv = p.locator('#selected-abv');
  await add.click();
  await p.locator('#selected-volume').fill('243');
  await p.locator('#selected-quantity').fill('2');
  await add.click();
  assert.equal(await p.locator('.total-row').count(), 2);
  await abv.fill('6.37');
  await abv.press('Tab');
  const saved = await snap(p);
  const beforeEvents = await p.evaluate(() =>
    window.__events
      .map((e) => e.event)
      .filter((e) => e.startsWith('calculator_') || e === 'calculation_completed'),
  );
  await activate();
  await p.setViewportSize({ ...viewport, width: width + 17 });
  assert.ok(await link.isVisible());
  await p.setViewportSize(viewport);
  await visit(p, lang, width === 1280, true, width === 390 ? key : null);
  assert.deepEqual(await snap(p), saved);
  await activate();
  assert.deepEqual(await snap(p), saved);
  assert.deepEqual(
    await p.evaluate(() =>
      window.__events
        .map((e) => e.event)
        .filter((e) => e.startsWith('calculator_') || e === 'calculation_completed'),
    ),
    beforeEvents,
  );
  assert.doesNotMatch(
    await p.evaluate(() =>
      JSON.stringify([
        window.__events,
        history.state,
        location.href,
        { ...localStorage },
        { ...sessionStorage },
      ]),
    ),
    /6[.,]37/,
  );
  for (const paste of [false, true]) {
    if (paste)
      await abv.evaluate((e) => {
        const data = new DataTransfer();
        data.setData('text/plain', '4–5%');
        e.dispatchEvent(new ClipboardEvent('paste', { cancelable: true, clipboardData: data }));
      });
    else await abv.fill('');
    assert.ok(await add.isDisabled());
    const before = await snap(p);
    await activate();
    await activate();
    assert.deepEqual(await snap(p), before);
  }
  const b = p.locator('.example-adjust').last();
  await b.click();
  const pending = await snap(p);
  await activate();
  await activate();
  assert.deepEqual(await snap(p), pending);
  if (width === 390) {
    await align(b);
    await capture(p, key + '-guard');
  }
  await p.locator('.example-keep').click();
  await b.click();
  await p.locator('.example-keep').press('Escape');
  assert.ok(await add.isDisabled());
  await b.click();
  await p.locator('.example-load').click();
  assert.ok(await add.isEnabled());
  await p.locator('.total-remove').last().click();
  assert.equal(await p.locator('.total-row').count(), 1);
}
async function inbound(p, lang, comparison) {
  const hash = comparison ? '#' + comparisons[lang].rows[0].id : servings(lang)[0].hash;
  const from =
    guide(lang).split('alcohol-units.html')[0] +
    (comparison ? 'blog/what-counts-as-a-drink-alcohol-units.html' : 'alcohol-units.html');
  const s = p.locator('.more-servings summary'),
    back = p.locator('.serving-return');
  await p.goto(from);
  await p.locator(hash).click();
  await p.waitForURL(url(lang) + hash);
  assert.equal(await back.evaluate((a) => a.href), from + hash);
  const initial = await snap(p);
  await s.tap();
  await s.tap();
  await s.tap();
  await visit(p, lang, false);
  assert.deepEqual(await snap(p), initial);
  const b = p.locator('.example-adjust').last();
  await b.click();
  await p.locator('.example-keep').click();
  assert.deepEqual(await snap(p), initial);
  await b.click();
  await p.locator('.example-load').click();
  await p.locator('.example-back').click();
  assert.ok(await b.evaluate((e) => document.activeElement === e));
  await s.tap();
  await s.tap();
  await back.click();
  await p.waitForURL(from + hash);
}
async function privacyCase(p, lang, mode) {
  await p.goto(url(lang) + '#unknown');
  if (mode === 'allowed') {
    // Settle existing guide visibility events before measuring disclosure-only actions.
    await p.locator('[data-calculator-guide="drink_units"]').scrollIntoViewIfNeeded();
    await p.waitForFunction(() => window.__events.some((e) => e.event === 'calculator_guide_viewed'));
  }
  const s = p.locator('.more-servings summary');
  const events = () => p.evaluate(() => window.__events);
  const baseline = await snap(p);
  await align(s);
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const previous = await events();
  await s.press('Enter');
  await s.press('Space');
  await s.press('Enter');
  assert.deepEqual(await snap(p), baseline);
  assert.deepEqual(
    (await events()).map((e) => e.event),
    previous.map((e) => e.event),
  );
  await visit(p, lang, true, false);
  const nav = (await events()).slice(previous.length);
  if (mode === 'allowed') {
    assert.deepEqual(
      nav.map((e) => e.event),
      ['internal_navigation_clicked'],
    );
    const paths = nav[0].properties;
    assert.equal(paths.from_page_path, new URL(url(lang)).pathname);
    assert.equal(paths.to_page_path, new URL(guide(lang)).pathname);
    assert.doesNotMatch(JSON.stringify(nav), /drink-examples|#unknown|serving|volume|strength|quantity|abv/i);
  } else assert.deepEqual(await events(), []);
}
async function restoration(p, lang, mode) {
  await p.addInitScript(() => addEventListener('pageshow', (e) => (window.returnedFromCache = e.persisted)));
  await p.goto(url(lang));
  const add = p.locator('#total-add-row');
  await add.click();
  await p.locator('#selected-volume').fill('234');
  await add.click();
  await p.locator('.more-servings summary').click();
  const saved = await snap(p);
  await p.goto(guide(lang));
  await p.goBack({ waitUntil: 'commit' });
  await p.waitForFunction(() => typeof window.returnedFromCache === 'boolean');
  const [persisted, open, rows] = await p.evaluate(() => [
    window.returnedFromCache,
    document.querySelector('.more-servings').open,
    document.querySelectorAll('.total-row').length,
  ]);
  console.log(mode, lang, { persisted, open, rows });
  if (persisted) {
    assert.ok(open);
    assert.deepEqual((await snap(p)).content, saved.content);
  }
  assert.equal(persisted, mode === 'reuse');
}
(async () => {
  const browser = await chromium.launch();
  // The default headless shell disables BFCache. The full Chromium channel allows real restores.
  const reuseBrowser = await chromium.launch({
    channel: 'chromium',
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
  });
  const setup = calculatorSetup(browser, errors, external, missing);
  const reuse = calculatorSetup(reuseBrowser, errors, external, missing);
  const jobs = [];
  function job(mode, lang, width, height, run, privacy) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(mode)) return;
    jobs.push(async () => {
      const name = [mode, lang, width, privacy].filter(Boolean).join('-');
      const { context, page: p } = await (mode === 'reuse' ? reuse : setup)(
        { width, height },
        privacy,
        'reduce',
        { isMobile: width < 768, hasTouch: width < 768, javaScriptEnabled: mode !== 'static' },
      );
      p.setDefaultTimeout(7500);
      try {
        context.on('page', (child) => child.on('pageerror', (e) => errors.push(e.message)));
        if (privacy === 'blocked') await p.route('**/scripts/analytics.js*', (r) => r.abort());
        if (!mode.startsWith('arrival')) {
          await p.goto(url(lang));
          if (mode !== 'static') await p.evaluate(() => document.fonts.ready);
        }
        await run(p, lang, width, mode);
        counts[mode] = (counts[mode] || 0) + 1;
      } catch (e) {
        failures.push(name);
        console.error(
          name,
          e.message.slice(0, 120),
          e.stack
            .split('\n')
            .filter((l) => l.includes('at '))
            .slice(0, 2)
            .join(' '),
        );
        await capture(p, name);
      } finally {
        await context.close();
      }
    });
  }
  for (const lang of Object.keys(pages)) {
    for (const [w, h] of sizes) for (const mode of ['normal', 'static']) job(mode, lang, w, h, matrix);
    for (const w of [320, 390]) job('zoom', lang, w, w === 320 ? 568 : 844, matrix);
    if (lang !== 'en-gb' && pages[lang].guideArrivals !== false)
      for (const comparison of [false, true])
        job(comparison ? 'arrival-comparison' : 'arrival-guide', lang, 390, 844, (p) =>
          inbound(p, lang, comparison),
        );
    if (pages[lang].guideArrivals === false)
      skipped.push(lang + ': regional guide arrivals are intentionally unavailable; shared /pt/ guide journeys are covered by the Portuguese edition QA');
    for (const mode of ['allowed', 'gpc', 'dnt', 'optout', 'blocked'])
      job('privacy', lang, 390, 844, (p) => privacyCase(p, lang, mode), mode);
    for (const mode of ['cold', 'reuse']) job(mode, lang, 390, 844, (p) => restoration(p, lang, mode));
  }
  assert.ok(jobs.length);
  console.log(browser.version(), jobs.length);
  try {
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        while (jobs.length) await jobs.shift()();
      }),
    );
  } finally {
    await browser.close();
    await reuseBrowser.close();
  }
  if (out && Object.keys(metrics).length)
    fs.writeFileSync(path.join(out, 'metrics.json'), JSON.stringify(metrics));
  console.log({ counts, failures, skipped, errors, external, missing });
  if (errors.length || missing.length || external.length || failures.length) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
