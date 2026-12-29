// Real browser journeys with loopback-only requests. Optional report directory is outside public assets.
const { checkReadingTab } = require('./reading-tab.cjs');
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs'),
  path = require('node:path');
const assert = require('node:assert/strict');
const { locales, servings } = require('../tests/fixtures/servings.cjs');
const sizes = [
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [1280, 900],
];
const root = path.resolve(__dirname, '..'),
  origin = 'http://127.0.0.1:4175';
const out = process.env.SERVING_REPORT;
const failures = [],
  results = [];
const routes = (lang) => (lang === 'en' ? '/' : '/' + lang + '/');
async function serve(route) {
  const url = new URL(route.request().url());
  const file = path.resolve(
    root,
    '.' + decodeURIComponent(url.pathname),
    url.pathname.endsWith('/') ? 'index.html' : '',
  );
  if (
    url.origin !== origin ||
    !file.startsWith(root + path.sep) ||
    route.request().method() !== 'GET' ||
    !fs.existsSync(file)
  ) {
    failures.push(['unexpected request', url.pathname]);
    return route.abort();
  }
  return route.fulfill({ path: file });
}
async function run(browser, lang, [width, height]) {
  const prefix = routes(lang),
    table = origin + prefix + 'alcohol-units.html',
    calc = origin + prefix + 'alcohol-unit-calculator/';
  const touch = width < 768,
    key = lang + width;
  const context = await browser.newContext({
    locale: lang,
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  await context.routeWebSocket('**/*', (ws) => ws.close());
  await context.route('**/*', serve);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => failures.push([key, e.message]));
  const loc = (s) => page.locator(s);
  const shot = (stage) => (out ? page.screenshot({ path: path.join(out, key + stage + '.png') }) : null);
  const act = (el) => (touch ? el.tap() : el.press('Enter'));
  const type = loc('#selected-drink-type'),
    vol = loc('#selected-volume'),
    abv = loc('#selected-abv'),
    qty = loc('#selected-quantity');
  const add = loc('#total-add-row'),
    rows = loc('.total-row'),
    back = loc('.serving-return');
  const status = { key, defaults: false, examples: 0 };
  const number = async (id) => Number((await loc('#' + id).innerText()).replace(',', '.'));
  async function draft(ml, strength, grams) {
    await page.waitForSelector('#selected-drink-type option', { state: 'attached' });
    assert.deepEqual(await Promise.all([vol, abv, qty].map((el) => el.inputValue())), [
      String(ml),
      String(strength),
      '1',
    ]);
    assert.equal(await number('selected-grams'), grams);
    assert.ok(await add.isEnabled());
    assert.equal(await rows.count(), 0);
    assert.equal(await loc('[aria-invalid="true"]').count(), 0);
    assert.equal(await loc('.selected-results .result-label:visible').count(), 5);
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          !document.activeElement.matches('input,select'),
      ),
    );
  }
  async function defaults() {
    if (lang === 'en-gb') await draft(568, 4.5, 20.2);
    else await draft(500, 5, 19.7);
    assert.equal(await type.inputValue(), 'beer');
    assert.ok(await back.isHidden());
  }
  async function edit(example) {
    await vol.fill('200');
    await abv.fill('12.5');
    assert.equal(await number('selected-grams'), 19.7);
    await act(add);
    assert.equal(await rows.count(), 1);
    assert.ok((await rows.first().innerText()).includes(example.label));
    const first = await rows.first().innerText();
    await act(loc('#edit-drink'));
    assert.ok(await type.evaluate((el) => document.activeElement === el));
    await qty.fill('2');
    assert.equal(await number('selected-grams'), 39.5);
    await page.evaluate(() => {
      location.hash = 'example-unknown';
    });
    await page.goBack();
    assert.equal(await qty.inputValue(), '2');
    assert.equal(await rows.count(), 1);
    await act(add);
    assert.equal(await number('total-grams'), 59.2);
    assert.equal(await rows.count(), 2);
    assert.equal(await rows.first().innerText(), first);
    await type.selectOption('custom');
    assert.equal(await type.inputValue(), 'custom');
    assert.equal(await vol.inputValue(), '');
    await type.selectOption('wine');
    assert.equal(await abv.inputValue(), '12');
    assert.equal(await rows.first().innerText(), first);
    for (const left of [1, 0]) {
      await act(loc('.total-remove').first());
      assert.equal(await rows.count(), left);
    }
    await qty.fill('0');
    assert.ok(await add.isDisabled());
    await qty.fill('1');
    await abv.fill('0');
    assert.ok(await add.isEnabled());
    for (const sample of ['4–5%', '4,5', '4.5%']) {
      await abv.focus();
      await abv.press('ControlOrMeta+a');
      await page.evaluate((text) => navigator.clipboard.writeText(text), sample);
      await abv.press('ControlOrMeta+v');
      assert.equal(await add.isDisabled(), sample === '4–5%');
      assert.equal(await abv.inputValue(), sample === '4–5%' ? '' : '4.5');
    }
  }
  try {
    await context.grantPermissions(['clipboard-write'], { origin });
    await page.goto(calc);
    await defaults();
    await page.evaluate(() => document.fonts.ready);
    await shot('-default');
    status.defaults = true;
    if (lang === 'en-gb') {
      await page.goto(calc + '#example-en-wine-glass');
      await defaults();
      status.done = true;
      return;
    }
    const examples = servings(lang);
    await page.goto(table);
    assert.equal(
      await loc('link[rel=canonical]').getAttribute('href'),
      table.replace(origin, 'https://mindrink.me'),
    );
    assert.equal(await loc('html').getAttribute('lang'), lang === 'pt' ? 'pt-BR' : lang);
    const links = loc('.serving-table a');
    assert.equal(await links.count(), 5);
    assert.ok(await loc('.serving-help').isVisible());
    assert.equal(await loc('main table').count(), 2);
    const comparison = loc('.unit-comparison table[aria-labelledby="unit-definitions"]');
    assert.ok(await comparison.isVisible());
    assert.equal(await comparison.locator('thead th[scope="col"]').count(), 3);
    assert.equal(await comparison.locator('tbody th[scope="row"] a:visible').count(), 3);
    if (lang === 'en') {
      const last = loc('.serving-table tbody tr').last();
      assert.match(await last.innerText(), /Often 2\+/);
      assert.equal(await last.locator('a').count(), 0);
    }
    await page.evaluate(() => document.fonts.ready);
    status.layout = await loc('.serving-table').evaluate((t) => {
      const wrap = t.parentElement;
      window.scrollTo(0, wrap.getBoundingClientRect().top + scrollY - 108);
      const rects = Array.from(t.querySelectorAll('a'), (e) => e.getBoundingClientRect());
      return {
        overflow: wrap.scrollWidth - wrap.clientWidth,
        doc: document.documentElement.scrollWidth - innerWidth,
        visible: rects.filter(
          (r) =>
            r.top >= document.querySelector('header').getBoundingClientRect().bottom &&
            r.bottom <= innerHeight,
        ).length,
        fits:
          rects.every((r) => r.width >= 44 && r.height >= 44 && r.right <= innerWidth) &&
          Array.from(t.querySelectorAll('th,td')).every((e) => e.scrollWidth <= e.clientWidth + 1),
      };
    });
    await shot('');
    assert.deepEqual(status.layout, { overflow: 0, doc: 0, visible: 5, fits: true });
    if (!touch) {
      await links.first().focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      assert.ok(await links.first().evaluate((e) => e === document.activeElement));
    }
    for (const [i, example] of examples.entries()) {
      const { hash, ml, abv: strength, grams, units, ua, label, verb } = example;
      const link = links.nth(i);
      assert.equal(await link.getAttribute('href'), prefix + 'alcohol-unit-calculator/' + hash);
      const name = await link.getAttribute('aria-label');
      const unit = lang === 'pt' ? ' mL' : ' ml';
      assert.ok(name.startsWith(verb) && name.includes(ml + unit) && name.includes(strength + ''));
      const values = (await loc('.serving-table tbody tr').nth(i).locator('td').first().innerText())
        .match(/\d+[.,]\d/g)
        .map((x) => Number(x.replace(',', '.')));
      assert.deepEqual(values, lang === 'ja' ? [grams, units] : [lang === 'it' ? ua : units]);
      await act(link);
      await page.waitForURL(calc + hash);
      await draft(ml, strength, grams);
      assert.equal(await type.locator('option:checked').innerText(), label);
      assert.equal(await number('selected-global'), units);
      if (lang === 'it') assert.equal(await number('selected-italian'), ua);
      assert.equal(await back.evaluate((e) => e.href), table + hash);
      assert.ok(
        await back.evaluate(
          (e) =>
            e.getBoundingClientRect().top >= document.querySelector('header').getBoundingClientRect().bottom,
        ),
      );
      assert.ok(await abv.evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight));
      if (i === (lang === 'ja' ? 1 : 2)) {
        await shot('-editor');
        await edit(example);
      }
      if (lang === 'en' && i === 0) {
        await act(loc('.calculator-version a'));
        assert.equal(await vol.inputValue(), '568');
        assert.equal(await abv.inputValue(), '4.5');
        await page.goBack();
      }
      if (i === (lang === 'ja' ? 1 : 2) || (await back.getAttribute('target')) === '_blank') {
        await checkReadingTab(page, back, table + hash, () => act(back));
        await page.goBack();
      } else {
        await act(back);
        await page.waitForURL(table + hash);
        assert.ok(await link.evaluate((e) =>
          e === document.activeElement &&
          e.getBoundingClientRect().top >= document.querySelector('header').getBoundingClientRect().bottom &&
          e.getBoundingClientRect().bottom <= innerHeight));
      }
      status.examples++;
    }
    if (width === 390) await historyChecks();
    status.done = true;
  } catch (e) {
    failures.push([key, e.stack.slice(0, 500)]);
    await shot('-failure');
  } finally {
    results.push(status);
    await context.close();
  }
  async function historyChecks() {
    const example = servings(lang)[0];
    const target = calc + example.hash;
    const verify = () => draft(example.ml, example.abv, example.grams);
    await page.goto(origin + prefix + 'discover/');
    await act(loc('.discover-steps a').nth(2));
    await act(loc('.guide-links a').last());
    await page.waitForURL(table);
    await act(loc('.serving-table a').first());
    await verify();
    await page.goBack();
    await page.waitForURL(table);
    await page.goForward();
    await verify();
    await page.reload();
    await verify();
    await vol.fill('211');
    await page.evaluate(() => (location.hash = location.hash));
    assert.equal(await vol.inputValue(), '211');
    await page.goto(calc + servings(lang)[1].hash);
    assert.equal(await vol.inputValue(), '211');
    await page.goto(table);
    const tab = await context.newPage();
    await tab.goto(target);
    await tab.locator('.serving-return').click();
    await tab.waitForURL(table + example.hash);
    await tab.close();
    for (const suffix of [
      '#common-examples',
      '#example-unknown',
      '#example-%zz',
      example.hash + example.hash,
      lang === 'ja' ? '#example-en-beer-bottle' : '#example-ja-beer-can',
      '?volume=444&abv=77',
    ]) {
      await page.goto(table);
      await page.goto(calc + suffix);
      await defaults();
    }
    const offline = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' });
    try {
      await offline.route('**/*', serve);
      const p = await offline.newPage();
      await p.goto(table);
      assert.equal(await p.locator('.serving-table a').count(), 5);
      await p.locator('.serving-table a').first().click();
      await p.waitForURL(target);
      assert.ok(await p.locator('h1').isVisible());
    } finally {
      await offline.close();
    }
  }
}
(async () => {
  const browser = await chromium.launch();
  try {
    // Sequential contexts keep real clipboard operations independent.
    for (const lang of [...locales, 'en-gb']) {
      for (const size of sizes) await run(browser, lang, size);
      console.log(
        lang,
        results.filter((r) => r.key.startsWith(lang) && r.done).length,
        failures.length,
        failures.at(-1)?.[1]?.slice(0, 160),
      );
    }
    if (out) fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ results, failures }));
    console.log({
      defaults: results.filter((r) => r.defaults).length,
      examples: results.reduce((a, r) => a + r.examples, 0),
      failures: failures.slice(0, 3),
    });
    if (failures.length) process.exitCode = 1;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
