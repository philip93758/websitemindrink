const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const { calculatorSetup, origin } = require('./calculator-qa-context.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const out = process.env.VISITOR_REPORT,
  before = process.argv.includes('--before');
const issues = [],
  results = [];
async function check(setup, lang, w) {
  const mobile = w < 768,
    prefix = lang === 'en' ? '' : '/' + lang;
  const { page: p, context: c } = await setup(
    { width: w, height: mobile ? 800 : 900 },
    'allowed',
    'reduce',
    { hasTouch: mobile, isMobile: mobile },
  );
  const l = (s) => p.locator(s),
    go = (file) => p.goto(origin + prefix + '/' + file);
  const act = (a) => (mobile ? a.tap() : a.press('Enter'));
  const shot = async (name, a) => {
    await a.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    if (out) await p.screenshot({ path: path.join(out, lang + w + '-' + name + '.png') });
  };
  const row = { lang, w };
  results.push(row);
  try {
    if ([320, 390, 1280].includes(w)) {
      await go('alcohol-unit-calculator/');
      const rows = l('.total-remove'),
        link = l('[data-calculator-guide="drink_units"]');
      const grams = async () => Number((await l('#total-grams').innerText()).replace(',', '.'));
      async function add(type, ml, abv) {
        await l('#selected-drink-type').selectOption(type);
        await l('#selected-volume').fill(String(ml));
        await l('#selected-abv').fill(String(abv));
        await act(l('#total-add-row'));
      }
      await add('wine', 175, 12);
      await add('beer', 330, 5);
      await add('cocktail', 50, 40);
      assert.equal(await rows.count(), 3);
      row.start = await grams();
      assert.equal(row.start, 45.4);
      await shot('saved', l('#total-grams'));
      if (before) {
        await act(link);
        await p.waitForURL(/what-counts-as/);
        await p.goBack();
        await l('#selected-drink-type option').first().waitFor({ state: 'attached' });
        row.back = await rows.count();
        await shot('back', link);
      } else {
        const saved = await l('#total-rows').innerText();
        for (const id of ['current', 'saved']) {
          const question = l('#' + id + '-unit-question');
          await act(question);
          await act(l('.unit-return'));
          assert.ok(await question.evaluate((e) => document.activeElement === e));
          assert.equal(await grams(), 45.4);
        }
        async function readGuide(anchor = link) {
          await anchor.focus();
          const next = c.waitForEvent('page');
          await act(anchor);
          const guide = await next;
          await guide.waitForLoadState();
          assert.equal(guide.url(), await anchor.evaluate((a) => a.href));
          assert.equal(await guide.evaluate(() => window.opener), null);
          await guide.close();
          await p.bringToFront();
          assert.ok(await anchor.evaluate((e) => e === document.activeElement));
        }
        await link.focus();
        await p.keyboard.press('Escape');
        assert.equal(await grams(), 45.4);
        await act(l('.more-servings summary'));
        await readGuide(l('.more-servings a[target="_blank"]').first());
        await readGuide();
        assert.equal(await l('#total-rows').innerText(), saved);
        assert.equal(await l('#selected-volume').inputValue(), '50');
        assert.equal(await grams(), 45.4);
        await shot('back', l('#total-grams'));
        await act(rows.last());
        await add('cocktail', 40, 40);
        row.corrected = await grams();
        assert.equal(await rows.count(), 3);
        assert.equal(row.corrected, 42.2);
        await shot('corrected', l('#total-grams'));
        await l('#selected-volume').fill('0');
        await readGuide();
        assert.equal(await l('#selected-volume').inputValue(), '0');
        assert.equal(await grams(), 42.2);
        assert.equal(await p.evaluate(() => localStorage.length + sessionStorage.length), 0);
        await p.reload();
        await l('#selected-drink-type option').first().waitFor({ state: 'attached' });
        await readGuide();
        assert.equal(await rows.count(), 0);
        if (lang.startsWith('en')) {
          await add('beer', 330, 5);
          await act(l('.calculator-version a'));
          await p.waitForURL(origin + (lang === 'en' ? '/en-gb' : '') + '/alcohol-unit-calculator/');
          await l('#selected-drink-type option').first().waitFor({ state: 'attached' });
          assert.equal(await rows.count(), 0);
        }
      }
    }
    if (lang === 'en-gb') return;
    await go('methodology.html');
    const table = l('.methodology-table').first(),
      box = table.locator('..');
    row.cells = await table.locator('tbody td').allTextContents();
    row.scroll = await box.evaluate((e) => e.scrollWidth - e.clientWidth);
    const first = table.locator('tbody tr').first();
    await shot('limits', first);
    await box.evaluate((e) => (e.scrollLeft = e.scrollWidth));
    await shot('source', first);
    await shot('conversion', p.getByText(/80[,.]7/).first());
    if (!before) {
      const labels = await table.evaluate((t) =>
        Array.from(t.rows[0].cells, (th, i) => [
          [...th.childNodes]
            .map((n) => n.textContent)
            .join(' ')
            .trim(),
          getComputedStyle(t)
            .getPropertyValue('--label' + (i + 1))
            .trim()
            .slice(1, -1),
        ]),
      );
      for (const [header, label] of labels) assert.equal(label, header.replace(/\s+/g, ' '));
      assert.match(
        await p
          .getByText(/80[,.]7/)
          .first()
          .innerText(),
        /8[,.]1/,
      );
      for (const size of [100, 200]) {
        await p.evaluate((size) => (document.documentElement.style.fontSize = size + '%'), size);
        assert.equal(await box.evaluate((e) => e.scrollWidth - e.clientWidth), 0);
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
        assert.equal(row.cells.length, 54);
        if (w <= 390) {
          await first.evaluate((e) => {
            const header = document.querySelector('header').getBoundingClientRect().bottom;
            window.scrollBy({top: e.getBoundingClientRect().top - header, behavior: 'instant'});
          });
          assert.ok(
            await first.evaluate((e) => {
              const rect = e.getBoundingClientRect();
              return (
                getComputedStyle(e).display === 'grid' &&
                rect.top >= document.querySelector('header').getBoundingClientRect().bottom - 1 &&
                (rect.height > innerHeight - document.querySelector('header').getBoundingClientRect().bottom ||
                  rect.bottom <= innerHeight + 1)
              );
            }),
          );
        }
        for (const tr of await table.locator('tbody tr').all()) {
          const cells = await tr.locator('td').evaluateAll((nodes) =>
            nodes.map((e) => {
              const b = e.getBoundingClientRect();
              return {
                text: e.textContent,
                left: b.left,
                right: b.right,
                top: b.top,
                bottom: b.bottom,
                clip: e.scrollWidth > e.clientWidth + 1,
              };
            }),
          );
          for (const [i, b] of cells.entries()) {
            assert.ok(b.left >= 0 && b.right <= w + 1 && !b.clip, JSON.stringify(b));
            assert.ok(cells.slice(0, i).every((a) => a.bottom <= b.top + 1 || a.right <= b.left + 1));
          }
        }
      }
      await p.evaluate(() => (document.documentElement.style.fontSize = ''));
    }
    if ([320, 390, 1280].includes(w)) {
      await go('faq.html');
      const answer = l('main details').filter({ hasText: /CSV/i }).first();
      await answer.locator('summary').press('Enter');
      await shot('backup', answer);
      row.answer = await answer.innerText();
      if (!before) {
        assert.ok(row.answer.includes('Mindrink') && row.answer.includes('DrinkControl'));
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
        const schema = await p
          .locator('script[type="application/ld+json"]')
          .evaluateAll((ns) =>
            ns.map((n) => JSON.parse(n.textContent)).find((x) => x['@type'] === 'FAQPage'),
          );
        const q = schema.mainEntity.find((e) => e.name === row.answer.split('\n')[0]);
        assert.equal(q.acceptedAnswer.text, (await answer.locator('p').allInnerTexts()).join(' '));
      }
      await answer.locator('summary').press('Enter');
      assert.equal(await answer.getAttribute('open'), null);
    }
  } catch (e) {
    issues.push([
      lang,
      w,
      e.message.slice(0, 250),
      e.stack.split('\n').find((x) => x.includes('at check')),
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
    (l === 'en-gb' ? [320, 390, 1280] : [320, 375, 390, 768, 1280]).map((w) => [l, w]),
  );
  try {
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (jobs.length) await check(setup, ...jobs.shift());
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
