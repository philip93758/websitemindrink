// Run from the repository after npm run build. Optional captures go outside the site.
const { checkReadingTab } = require('./reading-tab.cjs');
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { calculatorSetup, origin } = require('./calculator-qa-context.cjs');
const pages = require('../tests/fixtures/calculator-examples.json');
const copy = require('../tests/fixtures/calculator-results.json');
const { servings } = require('../tests/fixtures/servings.cjs');
const comparisons = require('../tests/fixtures/drink-comparisons.json');
const output = process.env.MINDRINK_QA_SCREENSHOT_DIR;
const url = (lang) => origin + '/' + pages[lang].path.slice(0, -10);
const sizes = [
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [1280, 900],
];
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const rows = [],
  issues = [],
  jobs = [],
  skipped = [];
async function run(setup, lang, [width, height], mode) {
  const key = lang + width + '-' + mode,
    c = copy[lang],
    mobile = width < 768,
    offline = mode === 'static';
  const { page: p, context } = await setup({ width, height }, mode, 'reduce', {
    isMobile: mobile,
    hasTouch: mobile,
    javaScriptEnabled: !offline,
  });
  const l = (s) => p.locator(s),
    current = '#current-unit-question',
    saved = '#saved-unit-question',
    back = '.unit-return',
    heading = '#what-are-units h2',
    add = '#total-add-row',
    remove = '.total-remove';
  const act = async (s) => {
    const a = l(s).first();
    await a.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await (mobile ? a.tap() : a.click());
  };
  const shot = async (n) => {
    if (output) await p.screenshot({ path: path.join(output, key + '-' + n + '.png') });
  };
  const record = (state, expected, actual, geometry = {}, focus = '') =>
    rows.push({
      key,
      route: pages[lang].path,
      width,
      height,
      mode,
      state,
      expected,
      actual,
      geometry,
      focus,
    });
  const state = () =>
    p.evaluate(() =>
      JSON.stringify([
        location.href,
        history.length,
        ...Array.from(document.querySelectorAll('input,select'), (e) => [
          e.value,
          e.validity.valid,
          e.getAttribute('aria-invalid'),
        ]),
        ...Array.from(document.querySelectorAll('details'), (e) => e.open),
        ...Array.from(
          document.querySelectorAll(
            '#total-rows,#selected-calculator-status,.result-value,.example-choice,.serving-return',
          ),
          (e) => e.outerHTML,
        ),
        localStorage,
        sessionStorage,
        document.cookie,
      ]),
    );
  const fields = () =>
    p.evaluate(() =>
      ['volume', 'abv', 'quantity'].map((id) => document.getElementById('selected-' + id).value),
    );
  const fill = async (v, a, q = 1) => {
    for (const [id, n] of Object.entries({ volume: v, abv: a, quantity: q }))
      await l('#selected-' + id).fill(String(n));
  };
  const pretty = (n) => n.toFixed(1).replace('.', ['de', 'es', 'fr', 'id', 'it', 'pt', 'pt-pt'].includes(lang) ? ',' : '.');
  const check = async (state, ml, total = null) => {
    const values = await p.evaluate(() =>
      ['', 'total-'].map((prefix) => {
        const box = document.getElementById(prefix + 'equivalent-container');
        if (!box.getClientRects().length) return null;
        const cards = [...box.querySelectorAll('.equivalent-card')];
        const rects = [...box.querySelector('.equivalent-cards').children].map((el) =>
          el.getBoundingClientRect(),
        );
        const clipped = [
          box,
          ...box.querySelectorAll('.equivalent-card,.equivalent-amount,.equivalent-card-title'),
        ].some((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0);
        return {
          label: box.querySelector('.equivalent-label').innerText,
          separator: box.querySelector('.equivalent-or').textContent,
          clipped,
          overflow: document.documentElement.scrollWidth - innerWidth,
          overlap: rects.some(
            (r, i) => i && r.left < rects[i - 1].right - 1 && r.top < rects[i - 1].bottom - 1,
          ),
          heights: rects.map((r) => r.height),
          cards: cards.map((el) => [
            el.querySelector('strong').innerText,
            el.querySelector('.equivalent-card-title').innerText,
            el.querySelector('.equivalent-amount').innerText,
            el.getAttribute('aria-label'),
          ]),
        };
      }),
    );
    // A saved zero still owns the total. An edited draft must not supply its illustration.
    const expected = [total === null ? ml : null, total > 0 ? total : null].map((v) =>
      v === null
        ? null
        : [25, 90].map((unit) =>
            v > 0 && Math.round((v * 10) / unit) === 0
              ? '<' + pretty(0.1)
              : pretty(Math.round((v * 10) / unit) / 10),
          ),
    );
    const actual = values.map((box) => box && box.cards.map((card) => card[0]));
    record(
      state,
      expected,
      actual,
      values.map((v) => v?.heights),
    );
    assert.deepEqual(actual, expected, state);
    for (const [i, v] of values.entries()) {
      if (!v) continue;
      assert.ok(!v.clipped && !v.overlap && v.overflow <= 1, state + ' geometry ' + JSON.stringify(v));
      assert.equal(norm(v.label), (i ? c.saved + ' · ' : '') + c.heading);
      assert.equal(v.separator, c.separator);
      for (const [j, [num, title, line, name]] of v.cards.entries()) {
        const vol = (j ? 750 : 500) + ' mL',
          amt = num.startsWith('<')
            ? lang === 'ja'
              ? num.slice(1) + c.words[0]
              : c.words[0] + ' ' + num.slice(1)
            : num;
        assert.equal(norm(title), norm(j ? c.wine : c.beer));
        assert.equal(norm(line), num + ' × ' + vol);
        assert.equal(norm(name), norm([title, amt, c.words[1], vol].join(' ')));
      }
    }
  };
  const focus = async (s) => {
    const g = await l(s).evaluate((e) => {
      const r = e.getBoundingClientRect(),
        h = (e.closest('.result-heading') || e).getBoundingClientRect();
      return {
        active: e === document.activeElement,
        top: r.top,
        bottom: r.bottom,
        heading: h.top,
        header: document.querySelector('header').getBoundingClientRect().bottom,
        outline: getComputedStyle(e).outlineStyle,
        height: r.height,
      };
    });
    assert.ok(
      g.active && g.top >= g.header && g.heading >= g.header && g.bottom <= height && g.outline !== 'none',
      s + JSON.stringify(g),
    );
    return g;
  };
  const follow = async (s) => {
    if (mobile) return act(s);
    await l(s).focus();
    await l(s).press('Enter');
  };
  const trip = async (s, proof = false) => {
    const original = await state(),
      events = await p.evaluate(() => window.__events.length);
    await follow(s);
    const away = await focus(heading);
    if (proof) await shot('explain');
    await follow(back);
    const home = await focus(s);
    assert.equal(await state(), original, 'state on return');
    const added = await p.evaluate((n) => window.__events.slice(n).map((e) => e.event), events); // Scrolling past existing guide links may trigger their existing visibility observer.
    assert.ok(
      added.every((name) => name === 'calculator_guide_viewed' || name === 'calculation_completed'),
      JSON.stringify(added),
    );
    record('round trip', s, s, { away, home }, s);
    if (proof) await shot('returned');
  };
  try {
    p.setDefaultTimeout(5000);
    if (mode === 'blocked') await p.route('**/scripts/analytics.js*', (r) => r.abort());
    const open = async (target = url(lang)) => {
      await p.goto(target);
      if (!offline) await l('#equivalent-container').waitFor();
      await p.evaluate(() => document.fonts.ready);
    };
    if (mode === 'guide' || mode === 'comparison') {
      const entry = mode === 'guide' ? servings(lang)[0] : comparisons[lang].rows[0],
        hash = entry.hash || '#' + entry.id;
      const base =
        origin +
        (lang === 'en' ? '' : '/' + lang) +
        (entry.hash ? '/alcohol-units.html' : '/blog/what-counts-as-a-drink-alcohol-units.html');
      await p.goto(base);
      await act(hash);
      await p.waitForURL(url(lang) + hash);
      await l('.serving-return').waitFor();
      await trip(current);
      await act(add);
      await trip(saved);
      await fill(347, 5);
      await act('.example-adjust');
      await act('.example-keep');
      await act('.example-adjust');
      await act('.example-load');
      await trip(current);
      await act('.example-back');
      assert.ok(
        await l('.example-adjust')
          .first()
          .evaluate((e) => e === document.activeElement),
      );
      await checkReadingTab(p, l('.serving-return'), base + hash, () => act('.serving-return'));
      return;
    }
    await open();
    assert.ok(
      await p.evaluate(() =>
        Array.from(document.styleSheets).some((sheet) => sheet.href?.includes('styles.css?v=calculator-')),
      ),
    );
    if (!offline)
      assert.ok(
        await p.evaluate(() =>
          performance
            .getEntriesByType('resource')
            .some((r) => r.name.includes('alcohol-unit-calculator.js?v=calculator-')),
        ),
      );
    assert.equal(await l('#what-are-units').count(), 1);
    assert.equal(norm(await l(heading + ' + p').innerText()), norm(c.intro));
    assert.equal(
      await p.evaluate(
        () =>
          new Set(Array.from(document.querySelectorAll('[id]'), (e) => e.id)).size ===
          document.querySelectorAll('[id]').length,
      ),
      true,
    );
    assert.equal(await l(current).innerText(), c.question);
    assert.ok(await l(current).evaluate((e) => e.getBoundingClientRect().height >= 44));
    if (offline) {
      await act(current);
      await p.waitForURL(url(lang) + '#what-are-units');
      await act(back);
      await p.waitForURL(url(lang) + '#current-unit-question');
      assert.ok(
        await l(current).evaluate(
          (e) =>
            e.getBoundingClientRect().top >=
              document.querySelector('header').getBoundingClientRect().bottom &&
            e.getBoundingClientRect().bottom <= innerHeight &&
            document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      record('fragments', current, p.url().split('/').pop(), {}, current);
      return;
    }
    if (mode === 'zoom') await p.addStyleTag({ content: 'html{font-size:200%!important}' });
    const uk = lang === 'en-gb';
    assert.deepEqual(await fields(), uk ? ['568', '4.5', '1'] : ['500', '5', '1']);
    assert.equal(await p.evaluate(() => scrollY), 0);
    if (uk) assert.equal(await l('.selected-results .result-value').first().innerText(), '2.6');
    assert.equal(await l(remove).count(), 0);
    await check('default', uk ? 25.56 : 25);
    if (!mobile) {
      await l('#selected-quantity').focus();
      await p.keyboard.press('Tab');
      await focus(current);
      await p.keyboard.press('Tab');
      assert.equal(await p.evaluate(() => document.activeElement.id), 'total-add-row');
      await p.keyboard.press('Shift+Tab');
      await focus(current);
    }
    await fill(568, 5);
    await check('568/5', 28.4);
    const results = await p.evaluate(() =>
      Object.fromEntries(
        Array.from(document.querySelectorAll('.selected-results .result-value'), (e) => [e.id, e.innerText]),
      ),
    );
    for (const [name, value] of Object.entries({
      grams: 22.4,
      calories: 157,
      global: 2.2,
      us: 1.6,
      italian: 1.9,
      'uk-units': 2.8,
    }))
      if ('selected-' + name in results)
        assert.equal(results['selected-' + name], name === 'calories' ? '157' : pretty(value));
    await trip(current);
    await act(add);
    await check('saved pint', 28.4, 28.4);
    await trip(saved);
    if (mode === 'zoom' || (uk && width === 390)) {
      await l('#total-equivalent-container').evaluate((e) =>
        e.scrollIntoView({ block: 'center', behavior: 'instant' }),
      );
      await shot('total');
    }
    if (mode !== 'normal') {
      if (mode !== 'zoom') assert.equal(await p.evaluate(() => window.__events.length), 0);
      return;
    }
    await act(remove);
    await check('last pint removed', 28.4);
    await l('#selected-drink-type').selectOption('wine');
    await fill(175, 12);
    await check('first glass', 21);
    await act(add);
    await check('saved glass', 21, 21);
    await l('#selected-abv').fill('13');
    await check('editing second glass', 22.75, 21);
    assert.equal(await l('#selected-grams').innerText(), pretty(17.9));
    assert.equal(await l('#total-grams').innerText(), pretty(16.6));
    await act(add);
    // 43.75 mL of alcohol is exactly 1.75 beers, the same as a single 350 mL glass.
    await check('two glasses saved', 22.75, 43.75);
    assert.equal(await l('#total-grams').innerText(), pretty(34.5));
    await l(remove).last().click();
    await check('first glass remains', 22.75, 21);
    await act(remove);
    await check('live draft restored', 22.75);
    await fill(350, 12.5);
    await check('equivalent single glass', 43.75);
    await act(add);
    await check('equivalent single glass saved', 43.75, 43.75);
    await act(remove);
    await fill(5000, 100, 100);
    await check('maximum standalone', 500000);
    await fill(750, 12);
    await check('750/12', 90);
    await l('#selected-drink-type').selectOption('beer');
    if (lang === 'en' && (width === 390 || width === 1280)) {
      // 176.25 mL of pure alcohol is 7.05 beers, displayed as 7.1 either way.
      await fill(250, 4.7, 15);
      await act(add);
      await check('15 servings in one row', 176.25, 176.25);
      await act(remove);
      await fill(250, 4.7);
      for (let i = 0; i < 15; i++) await act(add);
      await check('15 servings in separate rows', 11.75, 176.25);
      for (let i = 0; i < 15; i++) await act(remove);
    }
    for (const q of [1, 2, 3]) {
      await fill(330, 0.5, q);
      await check('330/0.5 x' + q, 1.65 * q);
      if (q === 1) {
        await trip(current);
        if (lang === 'it' && width === 390) await shot('low');
      }
    }
    await fill(100, 1);
    await check('100/1', 1);
    await act(add);
    await check('one low', 1, 1);
    await act(add);
    await check('two low', 1, 2);
    await trip(saved);
    await act(remove);
    await act(remove);
    await fill(330, 0);
    await check('zero', 0);
    await trip(current);
    await act(add);
    await check('saved zero', 0, 0);
    await fill(500, 5);
    await check('positive draft beside saved zero', 25, 0);
    await act(add);
    await check('mixed', 25, 25);
    await l(remove).last().click();
    await check('zero left', 25, 0);
    await act(remove);
    await check('positive draft after removing zero', 25);
    await act(add);
    await l('#selected-drink-type').selectOption('wine');
    await fill(175, 12);
    await act(add);
    await check('two drinks', 21, 46);
    assert.equal(await l('#total-grams').innerText(), pretty(36.3));
    if (await l('#total-uk-units').count()) assert.equal(await l('#total-uk-units').innerText(), pretty(4.6));
    await l('#selected-drink-type').selectOption('custom');
    await fill(5000, 100, 100);
    await check('maximum', 500000, 46);
    await fill(341, '', 3);
    if (width === 390) {
      await l('#selected-abv').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await shot('unfinished');
    }
    await check('empty', null, 46);
    await act('.more-servings summary');
    await trip(saved, width === 390);
    await trip(current);
    await trip(saved);
    await fill(341, 101, 3);
    await check('invalid', null, 46);
    await trip(current);
    await fill(341, 5, 3);
    await check('corrected', 51.15, 46);
    await act('.example-adjust');
    await trip(current);
    await act('.example-keep');
    await check('cancel', 51.15, 46);
    await act(remove);
    await check('one left', 51.15, 21);
    await follow(saved);
    await act(remove);
    await follow(back);
    await focus(current);
    await check('standalone', 51.15);
    await fill(330, 5, 101);
    await check('invalid quantity', null);
    await fill(330, 5);
    const abv = l('#selected-abv');
    await abv.fill('');
    await abv.pressSequentially('5.');
    await trip(current);
    await abv.press('End');
    await abv.press('5');
    assert.equal(await abv.inputValue(), '5.5');
    await open(url(lang) + '#what-are-units');
    await follow(back);
    await focus(current);
    await p.goBack();
    await p.waitForURL(url(lang));
    await p.goForward();
    await p.waitForURL(url(lang) + '#what-are-units');
    if (lang === 'en' || uk) {
      const other = uk ? 'en' : 'en-gb';
      await act('a[aria-describedby="calculator-version-note"]');
      await p.waitForURL(url(other));
      await l('#equivalent-container').waitFor();
      assert.deepEqual(await fields(), uk ? ['500', '5', '1'] : ['568', '4.5', '1']);
    }
  } finally {
    await context.close();
  }
}
(async () => {
  const browser = await chromium.launch();
  const setup = calculatorSetup(browser, issues, issues, issues);
  for (const lang of Object.keys(pages))
    for (const mode of [
      'normal',
      'static',
      'zoom',
      'guide',
      'comparison',
      'gpc',
      'optout',
      'dnt',
      'blocked',
    ]) {
      if (lang === 'en-gb' && ['guide', 'comparison'].includes(mode)) continue;
      for (const size of sizes) {
        if (!['normal', 'static'].includes(mode) && size[0] !== 390 && !(mode === 'zoom' && size[0] === 320))
          continue;
        const key = lang + size[0] + '-' + mode;
        if (process.argv[2] && !new RegExp(process.argv[2]).test(key)) continue;
        if (['guide', 'comparison'].includes(mode) && pages[lang].guideArrivals === false) {
          skipped.push(key + ': shared /pt/ guide journeys are covered by the Portuguese edition QA');
          continue;
        }
        jobs.push({ lang, mode, size, key });
      }
    }
  const total = jobs.length;
  let failed = 0;
  try {
    assert.ok(total);
    console.log(browser.version(), total);
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (jobs.length) {
          const j = jobs.shift();
          try {
            await run(setup, j.lang, j.size, j.mode);
          } catch (e) {
            failed++;
            console.error(j.key, e.stack);
          }
        }
      }),
    );
    if (output) fs.writeFileSync(path.join(output, 'result-cases.json'), JSON.stringify(rows));
    console.log({ total, failed, issues, records: rows.length, skipped });
    if (failed || issues.length) process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
