// Optional external baseline and paired captures via SERVING_GUIDE_REPORT.
const { checkReadingTab } = require('./reading-tab.cjs');
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const { calculatorSetup, origin } = require('./calculator-qa-context.cjs');
const { servings, locales } = require('../tests/fixtures/servings.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const dir = process.env.SERVING_GUIDE_REPORT,
  before = process.argv.includes('--before'),
  phase = before ? 'before' : 'after';
if (dir && (!path.isAbsolute(dir) || path.resolve(dir).startsWith(process.cwd())))
  throw Error('Use an absolute private report folder outside the repository');
if (before && !dir) throw Error('Set SERVING_GUIDE_REPORT for baseline capture');
const sizes = [
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [1280, 900],
];
const prefix = (l) => origin + (l === 'en' ? '' : '/' + l) + '/';
const calc = (l) => prefix(l) + 'alcohol-unit-calculator/';
const guide = (l) => prefix(l) + 'alcohol-units.html';
const history = [],
  records = {},
  issues = [],
  failed = [],
  jobs = [];
const baseline =
  dir && !before && fs.existsSync(path.join(dir, 'before.json'))
    ? JSON.parse(fs.readFileSync(path.join(dir, 'before.json')))
    : null;
const capture = async (p, k) => {
  if (dir) await p.screenshot({ path: path.join(dir, phase + '-' + k + '.png'), animations: 'disabled' });
};
async function visit(p, url) {
  const response = await p.goto(url);
  assert.equal(response.status(), 200);
  const source = await response.text();
  await p.evaluate(() => document.fonts.ready);
  return p.evaluate((html) => {
    const raw = new DOMParser().parseFromString(html, 'text/html');
    const all = (d, s) => Array.from(d.querySelectorAll(s));
    const meta = (d) => [
      d.documentElement.lang,
      ...all(
        d,
        'title,meta,link[rel=canonical],link[rel=alternate],script[type="application/ld+json"],h1',
      ).map((el) => el.outerHTML),
    ];
    const content = (d) => ({
      paragraphs: all(d, 'main p:not(.serving-lead),main li,main details,main table,main .answer-cta')
        .map((e) => e.outerHTML)
        .sort(),
      links: all(d, 'main a:not(.serving-compare,.serving-back)')
        .map((e) => e.outerHTML)
        .sort(),
      targets: all(d, 'main [id]')
        .map((e) => e.id)
        .sort(),
    });
    return {
      meta: meta(raw),
      rendered: meta(document),
      source: content(raw),
      doc: content(document),
      font: getComputedStyle(document.body).fontFamily,
    };
  }, source);
}
async function hit(p, s, mobile) {
  const e = p.locator(s);
  await e.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await (mobile ? e.tap() : e.click());
}
async function backIssue(p, control) {
  await p.goto(calc('en'));
  await p.locator('#equivalent-container').waitFor();
  const set = async (type, ml, abv) => {
    await p.selectOption('#selected-drink-type', type);
    await p.fill('#selected-volume', String(ml));
    await p.fill('#selected-abv', String(abv));
    await hit(p, '#total-add-row', true);
  };
  const read = () =>
    p.evaluate(() => [
      document.querySelectorAll('.total-remove').length,
      document.querySelector('#total-grams').innerText,
      document.querySelector('#selected-volume').value,
    ]);
  await set('wine', 175, 12);
  await set('beer', 330, 5);
  await set('cocktail', 50, 40);
  const start = await read();
  assert.deepEqual(start, [3, '45.4', '50']);
  const selector = '[data-calculator-guide="drink_units"]';
  if (control) {
    await p.goto(await p.locator(selector).evaluate((a) => a.href));
    await p.goBack();
    await p.locator('#equivalent-container').waitFor();
  } else {
    const [tab] = await Promise.all([p.context().waitForEvent('page'), hit(p, selector, true)]);
    await tab.waitForURL(/what-counts-as-a-drink/);
    await tab.close();
  }
  const returned = await read();
  if (returned[0] === 3) await p.locator('.total-remove').last().click();
  await set('cocktail', 40, 40);
  const corrected = await read();
  history.push({ control, start, returned, corrected });
  if (!control) {
    assert.deepEqual(returned, start);
    assert.deepEqual(corrected, [3, '42.2', '40']);
  }
}
async function run(setup, lang, [width, height], mode) {
  const mobile = width < 768,
    key = lang + width + '-' + mode;
  const { context, page: p } = await setup({ width, height }, undefined, 'reduce', {
    isMobile: mobile,
    hasTouch: mobile,
    javaScriptEnabled: mode !== 'static',
  });
  try {
    if (mode === 'history' || mode === 'control') return await backIssue(p, mode === 'control');
    if (mode === 'calculator') {
      const data = await visit(p, calc(lang));
      records[key] = data;
      if (baseline) assert.deepEqual(data.meta, baseline.records[key].meta);
      if (baseline) assert.deepEqual(data.rendered, baseline.records[key].rendered);
      return;
    }
    if (mode === 'uk' || mode === 'ukZoom') return await uk(p, key, mobile, mode === 'ukZoom');
    const data = await visit(p, guide(lang));
    assert.deepEqual(data.meta, data.rendered);
    if (mode === 'zoom') await p.addStyleTag({ content: 'html{font-size:200%!important}' });
    const geometry = await p.evaluate(() => {
      const r = (e) => {
        const { top, bottom } = e.getBoundingClientRect();
        return [top, bottom];
      };
      const t = document.querySelector('.serving-table'),
        header = r(document.querySelector('header'));
      const rows = Array.from(t.tBodies[0].rows, r);
      return {
        header,
        rows,
        visible: rows.filter(([a, b]) => a >= header[1] && b <= innerHeight).length,
        scrollY,
        widths: [
          document.documentElement,
          t.parentElement,
          ...document.querySelectorAll('.answer-table-wrap'),
        ].map((e) => [e.scrollWidth, e.clientWidth]),
      };
    });
    const info = (records[key] = { geometry, ...(mode === 'normal' ? data : {}) });
    assert.equal(geometry.scrollY, 0);
    if (mode === 'normal' || mode === 'zoom') await capture(p, key);
    if (before) {
      await p
        .locator('#drink-examples')
        .evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }));
      await capture(p, key + '-table');
      await p
        .locator('.serving-table')
        .evaluate((e) =>
          (
            document.querySelector('#conversion h2') ||
            e.closest('section').nextElementSibling.querySelector('h2')
          ).scrollIntoView({ block: 'center', behavior: 'instant' }),
        );
      await capture(p, key + '-below');
      return;
    }
    await candidate(p, lang, key, mode, mobile, data, info);
  } finally {
    await context.close();
  }
}
async function main() {
  const browser = await chromium.launch();
  const setup = calculatorSetup(browser, issues, issues, issues);
  for (const l of locales)
    for (const size of sizes)
      for (const m of before ? ['normal'] : ['normal', 'static', 'zoom']) jobs.push([l, size, m]);
  for (const l of ['en', 'en-gb']) jobs.push([l, sizes[0], 'calculator']);
  jobs.push(['en', sizes[0], 'history'], ['en', sizes[0], 'control']);
  if (!before) {
    for (const size of sizes) jobs.push(['en-gb', size, 'uk']);
    jobs.push(['en-gb', sizes[0], 'ukZoom']);
  }
  const total = jobs.length;
  console.log(browser.version(), phase, total);
  try {
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        while (jobs.length) {
          const j = jobs.shift();
          try {
            await run(setup, ...j);
          } catch (e) {
            failed.push(j);
            console.error(j, e.stack?.slice(0, 650));
          }
        }
      }),
    );
    if (dir)
      fs.writeFileSync(path.join(dir, phase + '.json'), JSON.stringify({ records, history, failed, issues }));
    console.log({ total, history: JSON.stringify(history), failed: failed.length, issues });
    if (failed.length || issues.length) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

async function focused(p, s) {
  const result = await p.locator(s).evaluate((e) => {
    const r = e.getBoundingClientRect(),
      header = document.querySelector('header').getBoundingClientRect().bottom;
    return {
      active: e === document.activeElement,
      top: r.top,
      bottom: r.bottom,
      header,
      visible: r.top >= header - 1 && r.bottom <= innerHeight + 1,
      outline: getComputedStyle(e).outlineStyle,
    };
  });
  assert.ok(result.active && result.visible && result.outline !== 'none', s + JSON.stringify(result));
  return result;
}
async function compare(p, mobile, key) {
  const go = '.serving-compare',
    back = '.serving-back',
    target = '#unit-definitions';
  if (!mobile) {
    await p.locator(go).focus();
    await p.keyboard.press('Tab');
    assert.ok(
      await p
        .locator('.serving-table a')
        .first()
        .evaluate((e) => e === document.activeElement),
    );
    await p.keyboard.press('Shift+Tab');
    await focused(p, go);
    await p.keyboard.press('Enter');
  } else await hit(p, go, true);
  const away = await focused(p, target);
  await capture(p, key + '-definitions');
  if (!mobile) await p.locator(back).press('Enter');
  else await hit(p, back, true);
  const home = await focused(p, go);
  assert.ok(
    await p.locator('.serving-table').evaluate((t) => t.getBoundingClientRect().top < innerHeight),
    'table below view',
  );
  return { away, home };
}
async function adjust(p, lang, entry, mobile, key) {
  const { hash, label, ml, abv, verb } = entry;
  const grams = ((ml * abv) / 100) * 0.789;
  const rounded = (n) => Math.round(n * 10) / 10;
  const row = p.locator(hash),
    markup = await row.evaluate((e) => e.closest('tr').outerHTML);
  assert.equal(await row.evaluate((e) => e.href), calc(lang) + hash);
  assert.ok((await row.getAttribute('aria-label')).startsWith(verb));
  const table = await row.evaluate((e) => e.closest('tr').cells[1].textContent);
  const values = table.match(/\d+[.,]\d/g).map((t) => Number(t.replace(',', '.')));
  assert.deepEqual(
    values,
    lang === 'ja' ? [rounded(grams), rounded(grams / 10)] : [rounded(grams / (lang === 'it' ? 12 : 10))],
  );
  await hit(p, hash, mobile);
  await p.waitForURL(calc(lang) + hash);
  await p.locator('.serving-return').waitFor();
  const number = async (id) => Number((await p.locator('#selected-' + id).innerText()).replace(',', '.'));
  for (const [id, n] of Object.entries({ volume: ml, abv, quantity: 1 }))
    assert.equal(Number(await p.inputValue('#selected-' + id)), n);
  assert.equal(await p.locator('#selected-drink-type option:checked').innerText(), label);
  assert.equal(await p.locator('.total-remove').count(), 0);
  assert.equal(await number('grams'), rounded(grams));
  assert.equal(await number('global'), rounded(grams / 10));
  if (lang === 'it') assert.equal(await number('italian'), rounded(grams / 12));
  if (await p.locator('#selected-uk-units').count())
    assert.equal(await number('uk-units'), rounded((ml * abv) / 1000));
  if (key) await capture(p, key + '-international');
  await p.fill('#selected-abv', String(abv + 1));
  assert.equal(await number('grams'), rounded(((ml * (abv + 1)) / 100) * 0.789));
  let returned;
  await checkReadingTab(p, p.locator('.serving-return'), guide(lang) + hash,
    () => hit(p, '.serving-return', mobile), async (tab) => {
      await tab.evaluate(() => document.fonts.ready);
      returned = await focused(tab, hash);
      assert.equal(await tab.locator(hash).evaluate((e) => e.closest('tr').outerHTML), markup);
    });
  await p.goBack();
  return { hash, table, returned };
}
async function candidate(p, lang, key, mode, mobile, data, info) {
  const g = info.geometry;
  for (const [width, client] of g.widths.slice(0, 2))
    assert.ok(width <= client + 1, 'horizontal overflow ' + key);
  if (mode !== 'zoom') {
    assert.ok(g.visible >= 1, 'first serving visible');
    if (g.widths[0][1] >= 360) assert.equal(g.visible, g.rows.length, 'all servings visible');
  }
  const old = baseline?.records[key.replace(/-(static|zoom)$/, '-normal')];
  if (old) {
    for (const f of ['meta', 'rendered']) assert.deepEqual(data[f], old[f]);
    for (const f of ['source', 'doc']) {
      assert.deepEqual(data[f].paragraphs, old[f].paragraphs);
      assert.deepEqual(data[f].links, old[f].links);
      assert.deepEqual(data[f].targets, [...old[f].targets, 'compare-units', 'unit-definitions'].sort());
    }
    if (mode === 'normal' && lang === 'en') assert.deepEqual(g.widths.at(-1), old.geometry.widths.at(-1));
  }
  const l = (s) => p.locator(s);
  assert.equal(await l('h1').count(), 1);
  assert.equal(
    await l(
      '#short-answer > h2#drink-examples + .serving-lead + .serving-compare + .serving-help + .answer-table-wrap > table.serving-table',
    ).count(),
    1,
  );
  assert.equal(await l('#short-answer + section > h2 + p').count(), 1);
  assert.equal(await l('.serving-table tbody tr').count(), lang === 'en' ? 6 : 5);
  assert.equal(await l('.serving-table a').count(), 5);
  assert.equal(await l('.serving-table thead th[scope="col"]').count(), 3);
  assert.equal(await l('.serving-table tbody th[scope="row"]').count(), g.rows.length);
  assert.ok(
    await p.evaluate(
      () =>
        new Set(Array.from(document.querySelectorAll('[id]'), (e) => e.id)).size ===
        document.querySelectorAll('[id]').length,
    ),
  );
  assert.equal(await l('.serving-lead').count(), 1);
  assert.equal(await l('.serving-back').count(), 1);
  assert.ok(
    await p.evaluate(() =>
      [...document.styleSheets].some((e) => e.href?.includes('serving-examples.css?v=')),
    ),
  );
  assert.ok(
    await l('.serving-table a,.serving-back,.serving-compare').evaluateAll((els) =>
      els.every(
        (e) =>
          e.getBoundingClientRect().height >= 44 &&
          e.getBoundingClientRect().width >= 44 &&
          e.scrollWidth <= e.clientWidth + 1,
      ),
    ),
    'touch size',
  );
  if (lang === 'en') {
    const cocktail = l('.serving-table tbody tr').last();
    assert.match(await cocktail.innerText(), /Varies/);
    assert.equal(await cocktail.locator('a').count(), 0);
  }
  const privacy = () =>
    p.evaluate(() => [document.cookie, JSON.stringify(localStorage), JSON.stringify(sessionStorage)]);
  const original = await privacy();
  if (mode === 'normal') {
    await l('#drink-examples').evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await capture(p, key + '-heading');
    await l('#unit-definitions').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await capture(p, key + '-below');
    await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  }
  info.compare = await compare(p, mobile, key);
  assert.deepEqual(await privacy(), original);
  await capture(p, key + '-table');
  await p.goBack();
  await p.waitForURL(guide(lang) + '#unit-definitions');
  await p.goForward();
  await p.waitForURL(guide(lang) + '#compare-units');
  if (mode === 'normal') {
    info.trips = [];
    for (const entry of servings(lang)) info.trips.push(await adjust(p, lang, entry, mobile));
    await p.goto(guide(lang) + '#unit-definitions');
    await hit(p, '.serving-back', mobile);
    await focused(p, '#compare-units');
    for (const [page, selector] of [
      ['discover/', 'main a.knowledge-link'],
      ['blog/what-counts-as-a-drink-alcohol-units.html', 'main a'],
      ['binge-drinking.html', 'main .answer-next'],
    ]) {
      await p.goto(prefix(lang) + page);
      const dest = page.startsWith('binge') ? '#drink-examples' : '';
      const link = selector + '[href="' + new URL(guide(lang)).pathname + dest + '"]';
      await hit(p, link, mobile);
      await p.waitForURL(guide(lang) + dest);
      if (dest)
        assert.ok(
          await l(dest).evaluate(
            (e) =>
              e.getBoundingClientRect().top >=
              document.querySelector('header').getBoundingClientRect().bottom,
          ),
        );
    }
  } else if (mode === 'static') {
    const entry = servings(lang)[0];
    await hit(p, entry.hash, mobile);
    await p.waitForURL(calc(lang) + entry.hash);
    assert.equal(await l(entry.hash).count(), 1);
  }
}
async function uk(p, key, mobile, zoom) {
  await p.goto(calc('en-gb'));
  await p.locator('#equivalent-container').waitFor();
  if (zoom) await p.addStyleTag({ content: 'html{font-size:200%!important}' });
  const read = () =>
    p.evaluate(() => [
      location.href,
      document.querySelector('#selected-volume').value,
      document.querySelector('#selected-abv').value,
      document.querySelectorAll('.total-remove').length,
      document.querySelector('#total-grams').innerText,
      document.querySelector('.more-servings').open,
    ]);
  assert.equal(
    await p.locator('.selected-results .result-value').first().getAttribute('id'),
    'selected-uk-units',
  );
  assert.equal(await p.locator('#selected-uk-units').innerText(), '2.6');
  assert.deepEqual(await read(), [calc('en-gb'), '568', '4.5', 0, '', false]);
  await hit(p, '#total-add-row', mobile);
  await p.fill('#selected-abv', '6.1');
  await hit(p, '.more-servings summary', mobile);
  const link = '.more-servings a';
  assert.match(await p.getAttribute(link, 'aria-label'), /international guide in a new tab/i);
  assert.equal(await p.getAttribute(link, 'rel'), 'noopener');
  const info = (records[key] = { trips: [] });
  for (const value of ['6.1', '']) {
    if (!value) await p.fill('#selected-abv', '');
    const original = await read();
    assert.deepEqual(original, [calc('en-gb'), '568', value, 1, '20.2', true]);
    const id = key + (value ? '-draft' : '-empty');
    await p.locator(link).focus();
    await p.locator(link).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await capture(p, id + '-uk');
    const [tab] = await Promise.all([p.context().waitForEvent('page'), hit(p, link, mobile)]);
    await tab.waitForURL(guide('en') + '#drink-examples');
    assert.ok(await tab.evaluate(() => !window.opener));
    if (zoom) await tab.addStyleTag({ content: 'html{font-size:200%!important}' });
    await tab.evaluate(() => document.fonts.ready);
    assert.match(
      await tab.locator('.serving-lead').innerText(),
      /2.2 units here \(10 g each\), or 2.8 UK units/,
    );
    await capture(tab, id + '-guide');
    await compare(tab, mobile, id);
    info.trips.push(await adjust(tab, 'en', servings('en')[1], mobile, id));
    await tab.close();
    await p.bringToFront();
    assert.deepEqual(await read(), original);
    assert.equal(await p.locator(link).evaluate((e) => e === document.activeElement), true);
    await p
      .locator('#selected-abv')
      .evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await capture(p, id + '-restored');
    await p
      .locator('#total-totals')
      .evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await capture(p, id + '-saved');
  }
  await hit(p, '[aria-describedby="calculator-version-note"]', mobile);
  await p.waitForURL(calc('en'));
  await p.locator('#equivalent-container').waitFor();
  assert.deepEqual(await read(), [calc('en'), '500', '5', 0, '', false]);
}

main();
