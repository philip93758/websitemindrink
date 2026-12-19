const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const origin = 'http://127.0.0.1:4175',
  guide = 'blog/what-counts-as-a-drink-alcohol-units.html';
const langs = ['en', 'de', 'es', 'fr', 'id', 'it', 'ja', 'pt'],
  sizes = [
    [320, 568],
    [360, 740],
    [390, 844],
    [430, 932],
    [1280, 900],
  ];
const root = path.resolve(__dirname, '..'),
  out = process.env.COMPARISON_REPORT;
const failures = [],
  results = [];
async function setup(b, lang, width, height, javaScriptEnabled = true) {
  const c = await b.newContext({
    locale: lang,
    viewport: { width, height },
    isMobile: width < 768,
    hasTouch: width < 768,
    javaScriptEnabled,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  await c.routeWebSocket('**/*', (ws) => {
    failures.push('unexpected socket');
    ws.close();
  });
  await c.route('**/*', (r) => {
    const u = new URL(r.request().url()),
      f = path.resolve(
        root,
        '.' + decodeURIComponent(u.pathname),
        u.pathname.endsWith('/') ? 'index.html' : '',
      );
    if (
      u.origin !== origin ||
      !f.startsWith(root + path.sep) ||
      r.request().method() !== 'GET' ||
      !fs.existsSync(f)
    ) {
      failures.push([lang, width, u.pathname]);
      return r.abort();
    }
    return r.fulfill({ path: f });
  });
  c.setDefaultTimeout(4500);
  c.on('weberror', (e) => failures.push([lang, width, e.error().message]));
  return c;
}
async function layout(p, key) {
  await p.evaluate(() => document.fonts.ready);
  const snap = (s) => (out ? p.screenshot({ path: path.join(out, key + s + '.png') }) : null);
  await snap('-top');
  const metrics = await p.evaluate(() => {
    const y = (e) => Math.round(e.getBoundingClientRect().top + scrollY);
    const links = [...document.querySelectorAll('.guide-links a')].map(y);
    const panel = document.querySelector('.drink-comparison');
    const header = document.querySelector('header').getBoundingClientRect().bottom;
    window.scrollTo(0, links[0] - header - 12);
    return {
      links,
      header,
      formula: y(document.querySelector('.guide-method')),
      panel: panel && [y(panel), panel.offsetHeight],
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
  await snap('-links');
  return metrics;
}
const data = require('../tests/fixtures/drink-comparisons.json');
const number = async (p, id) => Number((await p.locator('#' + id).innerText()).replace(',', '.'));
async function draft(p, row, lang) {
  await p.waitForSelector('#selected-drink-type option', { state: 'attached' });
  const values = await p
    .locator('#selected-drink-type,#selected-volume,#selected-abv,#selected-quantity')
    .evaluateAll((els) => els.map((e) => e.value));
  assert.deepEqual(values, [
    row.type === 'custom' ? 'serving' : row.type,
    String(row.ml),
    String(row.abv),
    '1',
  ]);
  if (lang === 'ja')
    assert.equal(await p.locator('#selected-drink-type option:checked').innerText(), '缶チューハイ');
  const ids = ['grams', 'global', lang === 'it' ? 'italian' : 'uk-units', 'us', 'calories'];
  assert.deepEqual(await Promise.all(ids.map((id) => number(p, 'selected-' + id))), row.outputs);
  assert.equal(await p.locator('.total-row,[aria-invalid=true],input:focus,select:focus').count(), 0);
  assert.ok(await p.locator('#total-add-row').isEnabled());
  assert.ok(
    await p
      .locator('.serving-return')
      .evaluate(
        (e) =>
          e.getBoundingClientRect().top >= document.querySelector('header').getBoundingClientRect().bottom &&
          document.querySelector('#selected-abv').getBoundingClientRect().bottom <= innerHeight,
      ),
  );
}
async function panel(p, expected) {
  assert.equal(await p.locator('.guide-servings>div').count(), 4);
  assert.equal(
    await p.locator('.guide-examples + .drink-comparison + details.guide-method:not([open])').count(),
    1,
  );
  const box = p.locator('.drink-comparison');
  assert.equal(await box.locator('h2').textContent(), expected.title);
  assert.equal(await box.locator('p').textContent(), expected.note);
  assert.equal(await box.locator('dl>div').count(), 2);
  assert.equal(await box.locator('svg[aria-hidden=true]').count(), 2);
  assert.ok(
    await p.evaluate(
      () =>
        new Set(Array.from(document.querySelectorAll('[id]'), (e) => e.id)).size ===
        document.querySelectorAll('[id]').length,
    ),
  );
  return box.evaluate((e) => {
    e.scrollIntoView({ block: 'center' });
    const header = document.querySelector('header').getBoundingClientRect().bottom;
    const actions = Array.from(e.querySelectorAll('a'), (a) => {
      const r = a.getBoundingClientRect();
      return [r.width, r.height, r.top - header, innerHeight - r.bottom];
    });
    const rows = Array.from(e.querySelectorAll('dl>div'), (r) => r.getBoundingClientRect());
    return {
      actions,
      fit: rows[0].top >= header && rows[1].bottom <= innerHeight && rows[0].bottom <= rows[1].top,
      overflow: [e, ...e.querySelectorAll('dt,dd,dl>div,a')].some((a) => a.scrollWidth > a.clientWidth + 1),
    };
  });
}
async function run(b, lang, [width, height]) {
  const key = lang + width,
    prefix = lang === 'en' ? '/' : '/' + lang + '/',
    url = origin + prefix + guide,
    calc = origin + prefix + 'alcohol-unit-calculator/';
  const expected = data[lang],
    result = { key, journeys: 0 };
  results.push(result);
  for (const [i, row] of expected.rows.entries()) {
    const c = await setup(b, lang, width, height),
      p = await c.newPage(),
      loc = (s) => p.locator(s),
      hash = '#' + row.id;
    try {
      await p.goto(url);
      if (!i) {
        Object.assign(result, await layout(p, key));
        assert.equal(result.overflow, 0);
        Object.assign(result, await panel(p, expected));
        assert.deepEqual(await loc('.guide-links a').evaluateAll((as) => as.map((a) => a.href)), [
          calc,
          origin + prefix + 'alcohol-units.html',
        ]);
        assert.ok(
          result.fit &&
            !result.overflow &&
            result.actions.every(([w, h, t, d]) => w >= 44 && h >= 44 && t >= 0 && d >= 0),
          JSON.stringify(result),
        );
        const summary = loc('.guide-method summary');
        await summary.press('Space');
        assert.ok(await loc('.guide-method').evaluate((e) => e.open));
        await summary.press('Enter');
        assert.ok(await loc('.guide-method').evaluate((e) => !e.open));
      }
      const item = loc('.drink-comparison dl>div').nth(i),
        link = loc(hash);
      assert.equal(await item.locator('dt').textContent(), row.label);
      assert.equal(await item.locator('b').textContent(), row.primary);
      assert.equal(await item.locator('dd').first().textContent(), row.primary + row.ref);
      assert.equal(
        await link.getAttribute('aria-label'),
        [row.verb, row.label, String(row.abv).replace('.', ',') + '%'].join(' · '),
      );
      assert.equal(await link.evaluate((a) => a.href), calc + hash);
      if (width === 1280 || width === 320) {
        await loc('.guide-links a').last().focus();
        for (let j = 0; j <= i; j++) await p.keyboard.press('Tab');
        assert.ok(
          await link.evaluate(
            (a) => a === document.activeElement && parseFloat(getComputedStyle(a).outlineWidth) >= 2,
          ),
        );
      }
      const act = (a) => (width < 768 ? a.tap() : a.press('Enter'));
      if (width < 768) await act(link);
      else await p.keyboard.press('Enter');
      await p.waitForURL(calc + hash);
      await draft(p, row, lang);
      const abv = loc('#selected-abv'),
        add = loc('#total-add-row'),
        saved = loc('.total-row'),
        back = loc('.serving-return');
      assert.ok((await back.textContent()).includes(expected.back));
      await abv.fill('');
      assert.ok(await add.isDisabled());
      await abv.fill('8.5');
      const grams = (row.ml * 85 * 789) / 1000000;
      assert.equal(await number(p, 'selected-grams'), Math.round(grams * 10) / 10);
      assert.equal(await saved.count(), 0);
      if (i) {
        if (out && lang === 'en') await p.screenshot({ path: path.join(out, key + '-edited.png') });
        await act(add);
        assert.equal(await saved.count(), 1);
        const first = await saved.first().innerText();
        await act(loc('#edit-drink'));
        await loc('#selected-drink-type').selectOption('wine');
        assert.equal(await loc('option[value=serving]').count(), 0);
        await loc('#selected-volume').fill('135');
        await abv.fill('12');
        await loc('#selected-quantity').fill('2');
        assert.equal(await saved.first().innerText(), first);
        await act(add);
        assert.equal(await saved.count(), 2);
        assert.equal(await number(p, 'total-grams'), Math.round((grams + 2 * 135 * 0.12 * 0.789) * 10) / 10);
        for (const n of [1, 0]) {
          await act(loc('.total-remove').first());
          assert.equal(await saved.count(), n);
        }
      }
      assert.equal(p.url(), calc + hash);
      assert.equal(await back.evaluate((a) => a.href), url + hash);
      await act(back);
      await p.waitForURL(url + hash);
      assert.ok(
        await link.evaluate(
          (a) =>
            a === document.activeElement &&
            a.getBoundingClientRect().top >=
              document.querySelector('header').getBoundingClientRect().bottom &&
            a.getBoundingClientRect().bottom <= innerHeight &&
            parseFloat(getComputedStyle(a).outlineWidth) >= 2,
        ),
      );
      result.journeys++;
    } catch (e) {
      failures.push([key, i, e.stack.slice(0, 600)]);
      if (out) await p.screenshot({ path: path.join(out, key + i + '-failure.png') });
    } finally {
      await c.close();
    }
  }
  if (width === 390) await controls(b, lang, url, calc, result);
}
async function controls(b, lang, url, calc, result) {
  const c = await setup(b, lang, 390, 844),
    p = await c.newPage(),
    rows = data[lang].rows;
  try {
    async function defaults(address, uk = false) {
      await p.goto(url);
      await p.goto(address);
      await p.waitForSelector('#selected-drink-type option', { state: 'attached' });
      assert.deepEqual(
        await p.locator('#selected-volume,#selected-abv').evaluateAll((es) => es.map((e) => e.value)),
        uk ? ['568', '4.5'] : ['500', '5'],
      );
      assert.ok(await p.locator('.serving-return').isHidden());
    }
    for (const bad of [
      '#compare-' + lang + '-2',
      '#compare-%zz',
      '#compare-en-0#compare-en-1',
      '#' + (lang === 'en' ? 'compare-de-0' : 'compare-en-0'),
      '#selected-abv',
      '?volume=444&abv=77',
    ])
      await defaults(calc + bad);
    if (lang === 'en')
      for (const hash of ['#compare-en-1', '#example-en-wine-glass'])
        await defaults(origin + '/en-gb/alcohol-unit-calculator/' + hash, true);
    await p.goto(url);
    await p.locator('.guide-links a').first().click();
    await p.waitForURL(calc);
    assert.equal(await p.locator('#selected-volume').inputValue(), '500');
    await p.goBack();
    await p.locator('.guide-links a').last().click();
    assert.equal(await p.locator('.serving-table a').count(), 5);
    result.restored = [];
    for (const row of rows) {
      const hash = '#' + row.id,
        tab = await c.newPage();
      await tab.goto(calc + '?volume=444&abv=77' + hash);
      await draft(tab, row, lang);
      await tab.reload();
      await draft(tab, row, lang);
      await tab.locator('#selected-volume').fill('212');
      await tab.locator('#total-add-row').click();
      for (const fragment of ['#' + rows[0].id, '#' + rows[1].id, '#invalid', hash]) {
        await tab.evaluate((h) => (location.hash = h), fragment);
        assert.equal(await tab.locator('#selected-volume').inputValue(), '212');
        assert.equal(await tab.locator('.total-row').count(), 1);
      }
      await tab.evaluate(() => {
        window.__testRestored = true;
      });
      await tab.locator('.serving-return').click();
      await tab.waitForURL(url + hash);
      assert.ok(await tab.locator(hash).evaluate((e) => e === document.activeElement));
      await tab.goBack();
      const restored = await tab.evaluate(() => !!window.__testRestored);
      result.restored.push(restored);
      if (restored) {
        assert.equal(await tab.locator('#selected-volume').inputValue(), '212');
        assert.equal(await tab.locator('.total-row').count(), 1);
      } else {
        const volume = Number(await tab.locator('#selected-volume').inputValue());
        assert.ok(volume === 212 || volume === row.ml);
        assert.equal(await number(tab, 'selected-grams'), Math.round(volume * row.abv * 0.0789) / 10);
        assert.equal(await tab.locator('.total-row').count(), 0);
      }
      await tab.goForward();
      await tab.waitForURL(url + hash);
      await tab.close();
    }
    const plain = await setup(b, lang, 390, 844, false);
    try {
      const t = await plain.newPage();
      for (const row of rows) {
        await t.goto(url);
        await panel(t, data[lang]);
        await t.locator('.guide-method summary').click();
        assert.ok(await t.locator('.guide-method[open]').isVisible());
        await t.locator('#' + row.id).click();
        await t.waitForURL(calc + '#' + row.id);
        assert.ok(await t.locator('h1').isVisible());
      }
    } finally {
      await plain.close();
    }
    await p.setViewportSize({ width: 320, height: 568 });
    await p.goto(url);
    await p.addStyleTag({ content: 'html{font-size:150% !important}' });
    assert.ok(
      await p
        .locator('.drink-comparison')
        .evaluate(
          (e) => e.scrollWidth <= e.clientWidth && document.documentElement.scrollWidth <= innerWidth,
        ),
    );
    result.controls = true;
  } catch (e) {
    failures.push([lang, 'controls', e.stack.slice(0, 480)]);
  } finally {
    await c.close();
  }
}
(async () => {
  const b = await chromium.launch();
  try {
    const jobs = langs.flatMap((l) => sizes.map((s) => [l, s]));
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        while (jobs.length) await run(b, ...jobs.shift());
      }),
    );
    const report = { version: b.version(), results, failures };
    if (out) fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(report, null, 2));
    console.log({
      layouts: results.length,
      journeys: results.reduce((n, r) => n + r.journeys, 0),
      controls: results.filter((r) => r.controls).length,
      failures: failures.length,
      samples: failures.slice(0, 3),
    });
    if (failures.length) process.exitCode = 1;
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
