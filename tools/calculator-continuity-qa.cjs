const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const { origin, calculatorSetup } = require('./calculator-qa-context.cjs');
const { checkReadingTab } = require('./reading-tab.cjs');
const assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path');
const out = process.env.VISITOR_REPORT,
  before = process.argv.includes('--before'),
  results = [],
  errors = [];
async function run(setup, lang, width) {
  const mobile = width < 768,
    prefix = lang === 'en' ? '' : '/' + lang;
  const { context: c, page: p } = await setup(
    { width, height: mobile ? 760 : 850 },
    'allowed',
    'reduce',
    { hasTouch: mobile, isMobile: mobile },
  );
  const l = (s) => p.locator(s),
    field = (s) => l('#selected-' + s),
    act = (a) => (mobile ? a.tap() : a.press('Enter')),
    go = (f) => p.goto(origin + prefix + '/' + f);
  const shot = async (label) => {
    if (out) await p.screenshot({ path: path.join(out, lang + width + '-' + label + '.png') });
  };
  const r = { lang, width };
  results.push(r);
  p.setDefaultTimeout(4000);
  try {
    if (lang !== 'en-gb') {
      await go('dry-day.html');
      await shot('dry');
      const h = l('main h1');
      assert.equal(await h.count(), 1);
      r.duplicate = (await l('main .breadcrumb').textContent()).includes(await h.textContent());
      if (!before) assert.equal(r.duplicate, false);
      const week = l('main a[href$="#example-week"]');
      assert.equal(await week.count(), 1);
      assert.ok((await week.innerText()).trim());
      assert.equal(
        await week.getAttribute('href'),
        prefix + '/blog/why-weekly-drinking-patterns-matter.html#example-week',
      );
      if (lang === 'en') assert.equal(await l('main a[href="/alcohol-unit-calculator/"]').count(), 1);
    }
    await go('alcohol-unit-calculator/');
    const methodology = l('#faq a[href="/methodology.html"]');
    if (lang === 'en') assert.equal(await methodology.getAttribute('target'), null);
    const product = l('.answer-cta a.cta-button');
    const home = origin + (lang === 'en-gb' ? '' : prefix) + '/';
    assert.equal(await product.evaluate(a => a.href), home);
    assert.equal(await product.getAttribute('target'), null);
    await field('drink-type').selectOption('beer');
    const add = l('#total-add-row'),
      rows = l('.total-remove'),
      grams = async () => Number((await l('#total-grams').innerText()).replace(',', '.'));
    await field('volume').fill('330');
    await field('abv').fill('4.5');
    if (!before) {
      if (lang === 'en') await checkReadingTab(p, methodology, origin + '/methodology.html', () => act(methodology));
      await checkReadingTab(p, product, home, () => act(product));
      assert.equal(await rows.count(), 0);
    }
    await act(add);
    await act(add);
    await field('volume').fill('440');
    assert.equal(await grams(), 23.4);
    if (!before) {
      await checkReadingTab(p, product, home, () => act(product));
      assert.equal(await field('volume').inputValue(), '440');
      assert.equal(await rows.count(), 2);
      assert.equal(await grams(), 23.4);
      await act(add);
      assert.equal(await grams(), 39.1);
      await act(rows.last());
      assert.equal(await grams(), 23.4);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.evaluate(() => window.scrollTo(0, 0));
    }
    const original = p.url();
    const target = origin + (lang === 'fr' ? '' : '/fr') + '/alcohol-unit-calculator/';
    if (mobile) await act(l('.menu-toggle'));
    await act(l('.language-toggle'));
    const link = l('.language-option[href="' + target.slice(origin.length) + '"]');
    await shot('languages');
    if (before) {
      await act(link);
      await p.waitForURL(target);
      await p.goBack();
      await field('drink-type').locator('option').first().waitFor({ state: 'attached' });
      r.back = await rows.count();
      r.volume = await field('volume').inputValue();
    } else {
      assert.ok(await l('#calculator-language-note').isVisible());
      const y = await p.evaluate(() => scrollY);
      const [a] = await Promise.all([p.waitForEvent('popup'), act(link)]);
      await a.waitForLoadState();
      assert.equal(a.url(), target);
      assert.equal(await a.evaluate(() => window.opener), null);
      assert.equal(await a.locator('.total-remove').count(), 0);
      await a.goto(origin + (lang === 'fr' ? '' : '/fr') + '/dry-day.html');
      await a.goBack();
      assert.equal(a.url(), target);
      await a.goForward();
      assert.ok(a.url().endsWith('dry-day.html'));
      await a.close();
      await p.bringToFront();
      await p.waitForFunction(() => document.activeElement?.matches('.language-toggle,.menu-toggle'));
      assert.equal(p.url(), original);
      assert.equal(await rows.count(), 2);
      assert.equal(await field('volume').inputValue(), '440');
      assert.equal(await grams(), 23.4);
      assert.ok(Math.abs((await p.evaluate(() => scrollY)) - y) < 3, 'scroll');
      await act(rows.last());
      assert.equal(await grams(), 11.7);
      await field('volume').fill('250');
      await field('abv').fill('5');
      await act(add);
      assert.equal(await grams(), 21.6);
      for (const value of ['0', '0.1', '4.5']) {
        await field('abv').fill(value);
        assert.ok(await add.isEnabled());
        if (value === '0.1') assert.ok((await field('global').textContent()).startsWith('<'));
        if (value === '0') assert.equal((await field('global').innerText()).replace(',', '.'), '0.0');
      }
      await field('quantity').fill('0.5');
      assert.ok(await add.isDisabled());
      if (lang === 'en') {
        assert.equal(await methodology.locator('.guide-tab-note').count(), 1);
        await checkReadingTab(p, methodology, origin + '/methodology.html', () => act(methodology));
        assert.equal(await rows.count(), 2);
        assert.equal(await field('quantity').getAttribute('aria-invalid'), 'true');
        assert.ok(await add.isDisabled());
      }
      await checkReadingTab(p, product, home, () => act(product));
      assert.ok(await add.isDisabled());
      for (const name of ['weekly_patterns', 'drink_units']) {
        const guide = l('[data-calculator-guide=' + name + ']');
        const [tab] = await Promise.all([p.waitForEvent('popup'), act(guide)]);
        await tab.waitForLoadState();
        assert.equal(tab.url(), await guide.evaluate((a) => a.href));
        await tab.close();
        await p.bringToFront();
        assert.equal(await rows.count(), 2);
        assert.equal(await grams(), 21.6);
        assert.ok(await add.isDisabled());
      }
      await p.reload();
      await field('drink-type').locator('option').first().waitFor({ state: 'attached' });
      assert.equal(await rows.count(), 0);
    }
  } catch (e) {
    errors.push([
      lang,
      width,
      e.message.slice(0, 200),
      e.stack.split('\n').find((x) => x.includes('at run')),
    ]);
  } finally {
    await c.close();
  }
}
async function checkAddFocus(setup, lang, width) {
  const { context, page } = await setup({ width, height: width === 1280 ? 900 : 760 }, 'optout', 'reduce');
  try {
    const prefix = lang === 'en' ? '' : '/' + lang;
    await page.goto(origin + prefix + '/alcohol-unit-calculator/');
    await page.selectOption('#selected-drink-type', 'beer');
    await page.fill('#selected-volume', '330');
    await page.fill('#selected-abv', '5');
    await page.fill('#selected-quantity', '1');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const add = page.locator('#total-add-row');
    const check = () => add.evaluate(button => {
      const style = getComputedStyle(button);
      const outline = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
      const box = button.getBoundingClientRect();
      return button.matches(':focus-visible') && outline > 0 &&
        box.top - outline >= document.querySelector('.header').getBoundingClientRect().bottom &&
        box.bottom + outline <= innerHeight;
    });
    assert.ok(await check(), lang + '/' + width + ' focus before Add');
    const y = await page.evaluate(() => scrollY);
    await page.keyboard.press('Space');
    assert.equal(await page.locator('.total-row').count(), 1);
    assert.ok(await check(), lang + '/' + width + ' focus after Add');
    assert.equal(await page.evaluate(() => scrollY), y);
  } finally {
    await context.close();
  }
}

(async () => {
  if (out) fs.mkdirSync(out, { recursive: true });
  let b = await chromium.launch(),
    setup = calculatorSetup(b, errors, errors, errors);
  const editions = ['en', 'en-gb', 'fr', 'de', 'es', 'pt', 'it', 'id', 'ja'];
  const jobs = editions.flatMap(lang => [
    ...[320, 375, 390, 430, 1280].map(width => () => run(setup, lang, width)),
    ...(before ? [] : [320, 768, 1280].map(width => () => checkAddFocus(setup, lang, width))),
  ]);
  try {
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (jobs.length) await jobs.shift()();
      }),
    );
  } finally {
    await b.close();
  }
  if (out)
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ results, errors }, null, 2));
  console.log(
    results.length,
    results.filter((x) => x.duplicate).length,
    results.filter((x) => x.back === 0).length,
    errors.length,
    errors.slice(0, 3),
  );
  if (errors.length) process.exitCode = 1;
})();
