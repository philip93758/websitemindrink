// Run npm run test:calculator-examples with Playwright available as for test:browser.
// All pages, guide arrivals and analytics are served by the offline calculator harness.
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { calculatorSetup, origin } = require('./calculator-qa-context.cjs');
const fixtures = require('../tests/fixtures/calculator-examples.json');
const { servings } = require('../tests/fixtures/servings.cjs');
const comparisons = require('../tests/fixtures/drink-comparisons.json');
const sizes = [
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [1280, 900],
];
const errors = [],
  external = [],
  missing = [],
  failures = [],
  skipped = [];
const counts = {};
const shots = process.env.MINDRINK_QA_SCREENSHOT_DIR;
const url = (f) => origin + '/' + f.path.replace('index.html', '');
const actions = (p) =>
  p.evaluate(() =>
    window.__events
      .map((e) => e.event)
      .filter((e) => /^(calculator_started|calculation_completed|calculator_total_added)$/.test(e)),
  );
const state = (p) =>
  p.evaluate(() => [
    location.href,
    history.length,
    history.state,
    { ...localStorage },
    { ...sessionStorage },
    document.querySelector('#total-rows').innerHTML,
    document.querySelector('#total-totals').innerHTML,
    document.querySelector('#total-equivalent-container')?.innerHTML,
  ]);
const draft = (p) =>
  p.evaluate(() =>
    [...document.querySelectorAll('.drink-editor input,.drink-editor select')].map((e) => [
      e.value,
      e.getAttribute('aria-invalid'),
      e.validationMessage,
    ]),
  );
const shot = async (p, name) => {
  if (shots) await p.screenshot({ path: join(shots, name + '.png') });
};
async function focused(loc) {
  assert.ok(
    await loc.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return (
        document.activeElement === e &&
        getComputedStyle(e).outlineStyle !== 'none' &&
        r.top >= document.querySelector('header').getBoundingClientRect().bottom + 3 &&
        r.bottom <= innerHeight - 3 &&
        r.left >= 3 &&
        r.right <= innerWidth - 3 &&
        e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      );
    }),
    'visible focus ' + loc,
  );
}
async function layout(p, f, mode) {
  const table = p.getByRole('table', { name: /.+/ });
  assert.equal(await table.count(), 1);
  assert.equal(await table.getByRole('rowheader').count(), f.rows.length);
  assert.deepEqual((await table.getByRole('columnheader').allTextContents()).slice(1, 5), f.headers);
  assert.equal(
    await table.getByRole('cell').count(),
    f.rows.length * (mode === 'static' || mode === 'failed' ? 4 : 5),
  );
  const buttons = p.locator('.example-adjust');
  assert.equal(await buttons.count(), mode === 'static' || mode === 'failed' ? 0 : f.rows.length);
  const desktop = await table.locator('thead').evaluate((e) => e.offsetWidth > 1);
  if (p.viewportSize().width === 1280) assert.ok(desktop);
  if (p.viewportSize().width <= 430) assert.ok(!desktop);
  const bad = await p.evaluate(() => {
    const t = document.querySelector('.drink-examples'),
      r = (e) => e.getBoundingClientRect();
    const items = [...t.querySelectorAll('tbody th,tbody td,tbody span,button')].filter((e) => r(e).width);
    const bad = items.filter(
      (e) =>
        r(e).left < -1 ||
        r(e).right > innerWidth + 1 ||
        e.scrollWidth > e.clientWidth + 1 ||
        e.scrollHeight > e.clientHeight + 1 ||
        (e.matches('button') && (r(e).width < 44 || r(e).height < 44)),
    );
    for (const el of items) {
      const range = document.createRange();
      range.selectNodeContents(el);
      if ([...range.getClientRects()].some((box) => box.left < r(el).left - 1 || box.right > r(el).right + 1))
        bad.push(el);
    }
    for (const row of t.querySelectorAll('tbody tr')) {
      const cells = [...row.cells];
      for (const [i, a] of cells.entries())
        for (const b of cells.slice(i + 1)) {
          if (
            Math.min(r(a).right, r(b).right) > Math.max(r(a).left, r(b).left) + 1 &&
            Math.min(r(a).bottom, r(b).bottom) > Math.max(r(a).top, r(b).top) + 1
          )
            bad.push(a);
        }
      for (const cell of cells.slice(1, 5)) {
        const label = cell.querySelector('span');
        if (
          !r(cell).height ||
          ((!t.querySelector('thead').offsetWidth || t.querySelector('thead').offsetWidth === 1) &&
            !r(label).width)
        )
          bad.push(cell);
      }
    }
    if (document.documentElement.scrollWidth > innerWidth + 1 || t.scrollWidth > t.clientWidth + 1)
      bad.push(t);
    return bad.map((e) => e.tagName + ' ' + e.className);
  });
  assert.deepEqual(bad, []);
}
async function cycles(p, f, lang, w) {
  await shot(p, lang + w + '-editor');
  const complete = await p.evaluate(() => {
    const table = document.querySelector('.drink-examples');
    const heading = table.closest('section').querySelector('h2');
    const header = document.querySelector('header').getBoundingClientRect().bottom;
    scrollBy({ top: heading.getBoundingClientRect().top - header - 8, behavior: 'instant' });
    return [...table.querySelectorAll('tbody tr')].filter((row) => {
      const r = row.getBoundingClientRect();
      return r.top >= header && r.bottom <= innerHeight + 1;
    }).length;
  });
  if (w >= 390) assert.equal(complete, f.rows.length);
  await shot(p, lang + w + '-examples');
  const back = p.locator('.example-back'),
    baseline = await state(p);
  const activate = (l) => (w < 768 ? l.tap() : l.click());
  for (const [i, [name, ml, strength, type, ...answers]] of f.rows.entries()) {
    const b = p.locator('.example-adjust').nth(i);
    assert.equal(
      await b.getAttribute('aria-label'),
      f.labels[0] + ' · ' + name + ' ' + (f.displayVolumes?.[i] || ml + ' mL') + ' · ' + strength,
    );
    await activate(b);
    await focused(back);
    assert.equal(await back.textContent(), f.labels[1]);
    const [picker, volume, abv, qty] = await draft(p);
    assert.deepEqual(
      [picker[0], volume[0], abv[0], qty[0]],
      [type === 'custom' ? 'serving' : type, ml, strength.slice(0, -1), '1'],
    );
    if (type === 'custom')
      assert.equal(await p.locator('#selected-drink-type option:checked').textContent(), name);
    const pair = lang.startsWith('en')
      ? ['uk-units', 'global']
      : ['global', lang === 'it' ? 'italian' : 'uk-units'];
    const results = await p.evaluate(
      (keys) => keys.map((k) => document.getElementById('selected-' + k).textContent.trim()),
      [...pair, 'us', 'grams'],
    );
    assert.deepEqual(
      results,
      answers.map((s) => s.replace(/ g$/, '')),
    );
    if (i === 1 && w === 390) await shot(p, lang + '-loaded');
    await activate(back);
    await focused(b);
    if (i === 1 && w === 390) await shot(p, lang + '-returned');
    assert.deepEqual(await state(p), baseline);
    counts.cycles = (counts.cycles || 0) + 1;
  }
  assert.deepEqual(await actions(p), []);
}

async function protection(p, f, lang, w) {
  const l = (s) => p.locator(s);
  const first = l('.example-adjust').first(),
    last = l('.example-adjust').last(),
    second = l('.example-adjust').nth(1);
  const back = l('.example-back'),
    keep = l('.example-keep'),
    load = l('.example-load'),
    add = l('#total-add-row'),
    abv = l('#selected-abv');
  const press = (key) => p.keyboard.press(key);
  const text = (id) => l('#' + id).textContent();
  await second.press('Enter');
  await focused(back);
  if (lang === 'en') assert.equal(await text('selected-grams'), '16.6');
  const calories = await text('selected-calories');
  await abv.fill('13');
  await press('Tab');
  if (lang === 'en') assert.equal(await text('selected-grams'), '17.9');
  assert.notEqual(await text('selected-calories'), calories);
  await l('#selected-quantity').fill('2');
  await add.click();
  assert.equal(await l('.total-row').count(), 1);
  if (lang === 'ja') assert.equal(await l('.drink-list-name').textContent(), f.rows[1][0]);
  assert.equal(await text('total-calories'), await text('selected-calories'));
  const saved = await state(p);
  await back.press('Space');
  await focused(second);
  await first.press('Enter');
  await focused(back);
  await l('#selected-volume').fill('237');
  await back.press('Enter');
  await focused(first);
  const snapshot = await draft(p);
  await first.press('Space');
  await focused(keep);
  assert.deepEqual(await l('.example-choice p,.example-choice button').allTextContents(), f.labels.slice(2));
  assert.equal(await keep.getAttribute('aria-describedby'), 'replace-drink-question');
  assert.equal(await load.getAttribute('aria-describedby'), 'replace-drink-question');
  assert.ok(
    await keep.evaluate(
      (e) =>
        document.documentElement.scrollWidth <= innerWidth + 1 &&
        e.parentNode.scrollWidth <= e.parentNode.clientWidth + 1,
    ),
  );
  if (w === 390) await shot(p, lang + '-question');
  await press('Tab');
  await focused(load);
  await press('Shift+Tab');
  await focused(keep);
  await press('Enter');
  await focused(first);
  assert.deepEqual(await draft(p), snapshot);
  await abv.fill('');
  assert.ok(await add.isDisabled());
  await add.evaluate((el) => el.click());
  assert.deepEqual(await state(p), saved);
  await last.press('Enter');
  await focused(keep);
  await press('Escape');
  await focused(last);
  assert.equal(await abv.inputValue(), '');
  await back.press('Enter');
  await focused(first);
  await abv.pressSequentially('4.');
  const raw = await draft(p);
  await last.press('Enter');
  await keep.press('Space');
  assert.deepEqual(await draft(p), raw);
  await abv.evaluate((el) => {
    const data = new DataTransfer();
    data.setData('text/plain', '4–5%');
    el.dispatchEvent(new ClipboardEvent('paste', { cancelable: true, clipboardData: data }));
  });
  assert.ok(await add.isDisabled());
  const invalid = await draft(p);
  const before = await actions(p);
  await last.press('Enter');
  await first.press('Enter');
  await focused(keep);
  assert.equal(await l('.example-choice').count(), 1);
  assert.equal(await first.getAttribute('aria-expanded'), 'true');
  await keep.press('Escape');
  assert.deepEqual(await draft(p), invalid);
  await last.press('Enter');
  await load.press('Enter');
  await focused(back);
  assert.ok(await add.isEnabled());
  assert.equal(await l('#selected-quantity').inputValue(), '1');
  assert.deepEqual(await state(p), saved);
  assert.deepEqual(await actions(p), before);
  await back.press('Enter');
  await focused(last);
  await add.click();
  assert.equal(await l('.total-row').count(), 2);
  if (lang === 'ja') {
    assert.equal(await l('.drink-list-name').last().textContent(), f.rows.at(-1)[0]);
    await l('#selected-drink-type').selectOption('custom');
    assert.equal(await l('option[value="serving"]').count(), 0);
  }
  await l('.total-remove').last().click();
  await l('.total-remove').click();
  assert.equal(await l('.total-row').count(), 0);
}
async function enlarged(p, f) {
  await layout(p, f);
  const b = p.locator('.example-adjust').last(),
    back = p.locator('.example-back');
  await b.tap();
  await focused(back);
  await p.locator('#selected-quantity').fill('2');
  await back.tap();
  await focused(b);
  await b.tap();
  await focused(p.locator('.example-keep'));
  await p.locator('.example-load').tap();
  await focused(back);
  await back.tap();
  await focused(b);
  const next = p.locator('section:has(.drink-examples) + section h2').first();
  await next.scrollIntoViewIfNeeded();
  assert.ok(await next.isVisible());
}
async function arrival(p, f, lang, entry) {
  const hash = entry.hash || '#' + entry.id;
  const source =
    origin +
    (lang === 'en' ? '' : '/' + lang) +
    (entry.hash ? '/alcohol-units.html' : '/blog/what-counts-as-a-drink-alcohol-units.html');
  const l = (s) => p.locator(s);
  await p.goto(source);
  await l(hash).click();
  await p.waitForURL(url(f) + hash);
  assert.deepEqual(
    (await draft(p)).slice(1).map((a) => Number(a[0])),
    [Number(entry.ml), Number(entry.abv), 1],
  );
  const start = await state(p);
  const original = await draft(p);
  const b = l('.example-adjust').last();
  await b.click();
  await l('.example-keep').click();
  assert.deepEqual(await draft(p), original);
  await b.click();
  await l('.example-load').click();
  assert.equal(await l('.example-back').textContent(), f.back);
  await focused(l('.example-back'));
  assert.ok(await l('.serving-return').evaluate(link => {
    const box = link.getBoundingClientRect();
    return box.top >= document.querySelector('.header').getBoundingClientRect().bottom && box.bottom <= innerHeight;
  }), 'serving guide return is visible above the local return');
  assert.equal(await l('.serving-return').evaluate((a) => a.href), source + hash);
  await l('.example-back').click();
  await focused(b);
  assert.deepEqual(await state(p), start);
  assert.deepEqual(await actions(p), []);
  await l('.serving-return').click();
  await p.waitForURL(source + hash);
  assert.ok(await l(hash).isVisible());
  await p.goBack();
  assert.equal(p.url(), url(f) + hash);
  await b.click();
  await focused(l('.example-keep'));
  await p.goForward();
  assert.equal(p.url(), source + hash);
}
async function privacyCase(p, f, mode) {
  const b = p.locator('.example-adjust').first();
  await p.goto(url(f) + '#unknown');
  assert.ok(await p.locator('.serving-return').isHidden());
  const baseline = await state(p);
  await b.click();
  await p.locator('.example-back').click();
  assert.deepEqual(await state(p), baseline);
  assert.deepEqual(await actions(p), []);
  await p.locator('#selected-volume').fill('231');
  await p.locator('#selected-volume').press('Tab');
  await p.locator('#total-add-row').click();
  assert.deepEqual(
    await actions(p),
    mode === 'allowed' ? ['calculator_started', 'calculation_completed', 'calculator_total_added'] : [],
  );
  await p.reload();
  assert.ok(await p.locator('.example-back').isHidden());
  await p.locator('#selected-volume').fill('239');
  await p.goto(origin + '/');
  await p.goBack();
  if ((await p.locator('#selected-volume').inputValue()) === '239') {
    counts.restored = (counts.restored || 0) + 1;
    await b.click();
    await focused(p.locator('.example-keep'));
  }
}

(async () => {
  const browser = await chromium.launch();
  const setup = calculatorSetup(browser, errors, external, missing);
  const jobs = [];
  function job(mode, lang, w, h, run, privacy) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(mode)) return;
    jobs.push(async () => {
      const f = fixtures[lang];
      const { context, page: p } = await setup({ width: w, height: h }, privacy, 'reduce', {
        isMobile: w < 768,
        hasTouch: w < 768,
        javaScriptEnabled: mode !== 'static',
      });
      try {
        if (mode === 'failed') await p.route('**/scripts/alcohol-unit-calculator.js*', (r) => r.abort());
        if (privacy === 'blocked') await p.route('**/scripts/analytics.js*', (r) => r.abort());
        if (mode !== 'guide') {
          await p.goto(url(f));
          if (mode !== 'static') await p.evaluate(() => document.fonts.ready);
          if (mode === 'zoom') await p.evaluate(() => (document.documentElement.style.fontSize = '200%'));
        }
        await run(p, f, lang, w);
        counts[mode] = (counts[mode] || 0) + 1;
      } catch (e) {
        const name = [mode, lang, w, privacy].join('-');
        failures.push(name);
        console.error(name, e.stack.slice(0, 480));
        await shot(p, name);
      } finally {
        await context.close();
      }
    });
  }
  for (const lang of Object.keys(fixtures)) {
    for (const [w, h] of sizes) {
      job('normal', lang, w, h, async (p, f) => {
        await layout(p, f, 'normal');
        await cycles(p, f, lang, w);
      });
      job('static', lang, w, h, (p, f) => layout(p, f, 'static'));
    }
    job('failed', lang, 390, 844, (p, f) => layout(p, f, 'failed'));
    for (const w of [340, 375, 480, 640, 665, 700, 768, 1024]) job('width', lang, w, 844, layout);
    for (const w of [390, 1280]) job('protect', lang, w, 844, protection);
    for (const w of [320, 390]) job('zoom', lang, w, w === 320 ? 568 : 844, enlarged);
    if (lang !== 'en-gb' && fixtures[lang].guideArrivals !== false)
      for (const entry of [...servings(lang), ...(comparisons[lang]?.rows || [])])
        job('guide', lang, 390, 844, (p, f) => arrival(p, f, lang, entry));
    if (fixtures[lang].guideArrivals === false)
      skipped.push(lang + ': regional guide arrivals are intentionally unavailable; shared /pt/ guide journeys are covered by the Portuguese edition QA');
    for (const mode of ['allowed', 'gpc', 'dnt', 'optout', 'blocked'])
      job('privacy', lang, 390, 844, (p, f) => privacyCase(p, f, mode), mode);
  }
  assert.ok(jobs.length, 'No matching test group');
  console.log(browser.version(), jobs.length);
  try {
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (jobs.length) await jobs.shift()();
      }),
    );
  } finally {
    await browser.close();
  }
  console.log({ counts, failures, skipped, errors, external, missing });
  if (failures.length || errors.length || external.length || missing.length) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
