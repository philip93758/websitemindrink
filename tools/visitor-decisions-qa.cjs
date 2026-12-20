const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const { calculatorSetup, origin } = require('./calculator-qa-context.cjs');
const assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path');
const out = process.env.VISITOR_REPORT,
  before = process.argv.includes('--before'),
  issues = [],
  results = [];
async function run(setup, lang, width) {
  const mobile = width < 768,
    prefix = lang === 'en' ? '' : '/' + lang;
  const { page: p, context: c } = await setup(
    { width, height: mobile ? 800 : 900 },
    'allowed',
    'reduce',
    { hasTouch: mobile, isMobile: mobile },
  );
  const l = (s) => p.locator(s),
    field = (s) => l('#selected-' + s),
    rows = l('.total-remove'),
    add = l('#total-add-row');
  const act = (a) => (mobile ? a.tap() : a.press('Enter')),
    go = (file) => p.goto(origin + prefix + '/' + file);
  const shot = async (name, a) => {
    await a.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    if (out) await p.screenshot({ path: path.join(out, lang + width + '-' + name + '.png') });
  };
  const entry = { lang, width };
  results.push(entry);
  const grams = async () => Number((await l('#total-grams').innerText()).replace(',', '.'));
  const weekly = l('[data-calculator-guide="weekly_patterns"]');
  async function drink(abv, q = 1) {
    for (const [id, value] of [
      ['volume', 330],
      ['abv', abv],
      ['quantity', q],
    ])
      await field(id).fill(String(value));
    await act(add);
  }
  try {
    await go('alcohol-unit-calculator/');
    await field('drink-type').selectOption('beer');
    for (const [abv, total] of [
      [4.5, '2.3'],
      [0.5, '0.3'],
      [0.1, '0.1'],
      [0, '0.0'],
    ]) {
      await drink(abv);
      await act(add);
      const value = await l('#total-global').innerText();
      entry[abv] = [await l('.drink-list-units').allInnerTexts(), value];
      assert.equal(value.replace(',', '.'), total);
      if (abv) await shot('rows' + abv, l('#total-rows'));
      if (!before) {
        const n = async (a) => (await a.innerText()).replace(',', '.');
        const tiny = abv === 0.1;
        assert.equal(
          await n(field('global')),
          tiny ? '<0.1' : abv === 4.5 ? '1.2' : abv === 0.5 ? '0.1' : '0.0',
        );
        assert.equal(Boolean(await field('global').getAttribute('aria-label')), tiny);
        assert.equal(
          entry[abv][0].every((t) => t.includes('<')),
          tiny,
        );
        if (lang !== 'en-gb') assert.equal(await l('.rounding-note').count(), abv ? 1 : 0);
        await act(rows.last());
        assert.equal(await n(l('#total-global')), await n(field('global')));
        assert.equal(await l('.rounding-note').count(), 0);
        await act(rows.first());
        await drink(abv, 2);
        assert.equal(await n(l('#total-global')), total);
        assert.equal(await rows.count(), 1);
        await act(rows.first());
        continue;
      }
      await act(rows.last());
      await act(rows.first());
    }
    await field('volume').fill('500');
    await field('abv').fill('5');
    await field('quantity').fill('0.5');
    entry.half = await field('quantity-error').innerText();
    await shot('half', field('quantity'));
    if (!before) {
      assert.match(entry.half, /250/);
      if (lang === 'fr' || lang === 'en') {
        await field('quantity').fill('');
        await field('quantity').pressSequentially('0,5');
        entry.comma = await field('quantity').inputValue();
        assert.equal(entry.comma, '0.5');
        assert.equal(await field('quantity-error').innerText(), entry.half);
        assert.ok(await add.isDisabled());
      }
      for (const q of ['0.5', '1.5', '0', '']) {
        await field('quantity').fill(q);
        assert.ok(await add.isDisabled());
        assert.equal(
          await field('quantity').getAttribute('aria-describedby'),
          'selected-quantity-error',
        );
        const error = await field('quantity-error').innerText();
        assert.equal(error.includes('250'), q.includes('.'));
        assert.equal(await field('calculator-status').textContent(), error);
      }
      await field('quantity').fill('1');
      await field('volume').fill('0');
      assert.ok(await add.isDisabled());
      await field('volume').fill('250');
      await act(add);
      assert.equal(await grams(), 9.9);
      await field('quantity').fill('0.5');
      assert.ok(await add.isDisabled());
      assert.equal(await rows.count(), 1);
      await field('quantity').fill('1');
      await act(add);
      assert.equal(await rows.count(), 2);
      await act(rows.last());
      await act(rows.first());
      if (lang === 'en-gb') {
        await field('volume').fill('568');
        await field('abv').fill('4.5');
        await act(add);
        await act(add);
        assert.equal(await l('#total-uk-units').innerText(), '5.1');
        await act(rows.first());
        assert.equal(await l('#total-uk-units').innerText(), '2.6');
        await act(rows.first());
      }
    }
    for (const q of [1, 2]) {
      await drink(4.5, q);
      if (q === 1) await act(add);
      assert.equal(await grams(), 23.4);
      await shot('weekly', weekly);
      if (before) {
        await act(weekly);
        await p.waitForURL(/weekly-drinking/);
        await p.goBack();
        await field('drink-type').locator('option').first().waitFor({ state: 'attached' });
        entry['back' + q] = await rows.count();
      } else {
        const original = await l('#total-rows').innerText();
        await field('volume').fill('275');
        for (let i = 0; i < 2; i++) {
          if (i) await field('quantity').fill('0.5');
          const [article] = await Promise.all([p.waitForEvent('popup', { timeout: 5000 }), act(weekly)]);
          await article.waitForLoadState();
          assert.equal(
            article.url(),
            origin + (lang === 'en-gb' ? '' : prefix) + '/blog/why-weekly-drinking-patterns-matter.html#example-week',
          );
          assert.equal(await article.evaluate(() => window.opener), null);
          await article.close();
          await p.bringToFront();
          assert.equal(await rows.count(), 3 - q);
          assert.equal(await grams(), 23.4);
          assert.equal(await field('quantity').inputValue(), i ? '0.5' : String(q));
          assert.equal(await field('volume').inputValue(), '275');
          assert.equal(await add.isDisabled(), Boolean(i));
          assert.equal(await l('#total-rows').innerText(), original);
          if (!mobile) assert.ok(await weekly.evaluate((a) => a === document.activeElement));
        }
        await act(rows.first());
        if (q === 1) {
          assert.equal(await grams(), 11.7);
          await act(rows.first());
        }
      }
    }
    if (lang === 'en-gb') return;
    await go('faq.html');
    const transfer = l('main details').filter({ hasText: /CSV/i }).first();
    await act(transfer.locator('summary'));
    await shot('faq', transfer);
    entry.links = await transfer
      .locator('a')
      .evaluateAll((nodes) => nodes.map((a) => a.pathname + a.hash));
    if (!before) {
      const goal = l('main details')
        .filter({ has: l('a[href$="/methodology.html"]') })
        .first();
      await act(goal.locator('summary'));
      await shot('limits', goal);
      for (const item of [goal, transfer]) {
        const match = await item.evaluate((el) => {
          const norm = (s) => s.replace(/\s+/g, ' ').trim();
          const answers = Array.from(
            document.querySelectorAll('script[type="application/ld+json"]'),
          ).flatMap((s) => JSON.parse(s.textContent).mainEntity || []);
          const found = answers.filter((a) => a.name === el.querySelector('summary').textContent.trim());
          return (
            found.length === 1 &&
            norm(found[0].acceptedAnswer.text) ===
              norm(Array.from(el.querySelectorAll('p'), (p) => p.textContent).join(' '))
          );
        });
        assert.ok(match, 'FAQ schema differs');
      }
      const target = prefix + '/private-alcohol-tracking.html#transfer-diary';
      assert.ok(entry.links.includes(target));
      await act(transfer.locator('a[href$="#transfer-diary"]'));
      await p.waitForURL(origin + target);
      await l('#transfer-diary').waitFor({ timeout: 3000 });
      if (!mobile) assert.ok(await l('#transfer-diary').evaluate((e) => e === document.activeElement));
      await shot('walkthrough', l('#transfer-diary'));
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    await go('private-alcohol-tracking.html');
    await shot('transfer', l('main details').nth(1));
    if (lang === 'fr' && width === 390) {
      for (const url of [
        'faq.html',
        'privacy.html',
        '#how-it-works',
        'discover/',
        'private-alcohol-tracking.html',
      ]) {
        const response = await go(url);
        assert.equal(response.status(), 200);
        (entry.offlineMentions ??= []).push(
          (await l('main').textContent()).match(/hors ligne|sans connexion/gi),
        );
      }
    }
    await go('reduce-drinking.html');
    await shot('goals', l('main details').first());
    await go('blog/why-weekly-drinking-patterns-matter.html#example-week');
    assert.ok(await l('#example-week').isVisible());
  } catch (e) {
    issues.push([
      lang,
      width,
      e.message.slice(0, 200),
      e.stack.split('\n').find((x) => x.includes('at run')),
    ]);
  } finally {
    await c.close();
  }
}
(async () => {
  if (out) fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(),
    setup = calculatorSetup(b, issues, issues, issues);
  const jobs = ['en', 'en-gb', 'de', 'es', 'fr', 'id', 'it', 'ja', 'pt'].flatMap((l) =>
    [320, 390, 1280].map((w) => [l, w]),
  );
  try {
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (jobs.length) await run(setup, ...jobs.shift());
      }),
    );
  } finally {
    await b.close();
  }
  if (out)
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ results, issues }, null, 2));
  console.log(results.length, issues.length, issues.slice(0, 4));
  if (issues.length) process.exitCode = 1;
})();
