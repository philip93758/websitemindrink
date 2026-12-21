const assert = require('node:assert/strict');
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const { calculatorSetup, origin } = require('./calculator-qa-context.cjs');
const { checkReadingTab } = require('./reading-tab.cjs');

const locales = ['en', 'fr', 'de', 'es', 'it', 'ja', 'id', 'pt'];
const root = lang => origin + (lang === 'en' ? '/' : '/' + lang + '/');
const weekly = 'blog/why-weekly-drinking-patterns-matter.html';
const errors = [];

async function visit(setup, lang, width, cached) {
  const mobile = width < 768;
  const { context, page } = await setup({ width, height: mobile ? 760 : 850 }, 'blocked', 'reduce',
    { hasTouch: mobile, isMobile: mobile });
  await context.route('**/scripts/analytics.js*', route => route.abort());
  await context.addInitScript(() => addEventListener('pageshow', event => {
    window.shown = [event.persisted, performance.getEntriesByType('navigation')[0].type];
  }));
  const base = root(lang);
  const loc = selector => page.locator(selector).first();
  const use = selector => mobile ? loc(selector).tap() : loc(selector).press('Enter');
  async function travel(action, url) {
    await page[action]({ waitUntil: 'commit' });
    // A cached document fires pageshow without firing load again.
    await page.waitForFunction(expected => location.href === expected && window.shown, url);
    const [persisted, type] = await page.evaluate(() => window.shown);
    assert.equal(persisted, cached, action + ' ' + url);
    if (!cached) assert.equal(type, 'back_forward');
  }
  async function faq() {
    const url = base + 'faq.html';
    const open = () => page.locator('.faq-questions details[open]').evaluateAll(nodes => nodes.map(n => n.id));
    await page.goto(url);
    assert.deepEqual(await open(), []);
    const count = await page.evaluate(() => history.length);
    await use('#cloud-storage summary');
    const answer = loc('#cloud-storage p');
    const text = await answer.innerText();
    assert.ok(text.trim());
    assert.equal(await page.evaluate(() => history.length), count);
    await use('.faq-calculator');
    const calc = base + 'alcohol-unit-calculator/';
    await page.waitForURL(calc);
    await loc('#selected-drink-type').selectOption('wine');
    for (let i = 0; i < 2; i++) {
      await travel('goBack', url);
      assert.deepEqual(await open(), ['cloud-storage']);
      assert.equal(await answer.innerText(), text);
      await page.waitForFunction(() => {
        const r = document.querySelector('#cloud-storage').getBoundingClientRect();
        return r.top < innerHeight && r.bottom > document.querySelector('header').offsetHeight;
      });
      if (!i) await travel('goForward', calc);
    }
    await use('#cloud-storage summary');
    await use('#private-tracking summary');
    if (!mobile) assert.ok(await loc('#private-tracking summary').evaluate(e => e.matches(':focus-visible')));
    await use('.faq-calculator');
    await page.waitForURL(calc);
    await travel('goBack', url);
    assert.deepEqual(await open(), ['private-tracking']);
    const fresh = await context.newPage();
    await fresh.goto(url);
    assert.equal(await fresh.locator('.faq-questions details[open]').count(), 0);
    await fresh.close();
    await page.goto('about:blank');
    await page.goto(url + '#limits');
    assert.deepEqual(await open(), ['limits']);
    await use('#limits summary');
    await use('.faq-calculator');
    await page.waitForURL(calc);
    await travel('goBack', url + '#limits');
    assert.deepEqual(await open(), []);
  }
  async function translate() {
    const other = root(locales[(locales.indexOf(lang) + 1) % locales.length]) + weekly;
    const here = base + weekly;
    const hash = '#example-week';
    async function visible() {
      await page.waitForFunction(() => {
        const r = document.querySelector('#example-week').getBoundingClientRect();
        return r.top >= document.querySelector('header').getBoundingClientRect().bottom && r.bottom <= innerHeight;
      });
    }
    async function change(url, section) {
      if (mobile && !await loc('.language-toggle').isVisible()) await use('.menu-toggle');
      if (!await loc('.language-option').isVisible()) await use('.language-toggle');
      await use('.language-option[href^="' + new URL(url).pathname + '"]');
      await page.waitForURL(url + section);
      if (section) await visible();
    }
    await page.goto(here);
    await change(other, '');
    assert.equal(await page.evaluate(() => scrollY), 0);
    await use('.guide-jump');
    await visible();
    await change(here, hash);
    await travel('goBack', other + hash);
    await visible();
    await travel('goForward', here + hash);
    await visible();
    await change(other, hash);
    if (!mobile) {
      await page.keyboard.press('Tab');
      assert.ok(await loc(hash).evaluate(h => !!(h.compareDocumentPosition(document.activeElement) & Node.DOCUMENT_POSITION_FOLLOWING)));
    }
    // Scrolling does not remove the incoming fragment from the address bar.
    await page.keyboard.press('Home');
    await page.waitForFunction(() => scrollY === 0);
    assert.equal(page.url(), other + hash);
    await change(here, '');
    assert.equal(await page.evaluate(() => scrollY), 0);
    // Readers can also scroll into the example without using its jump link.
    await loc(hash).evaluate(h => h.scrollIntoView({ block: 'center' }));
    await change(other, hash);
    await page.goto(here + '#unrelated');
    await change(other, '');
  }
  async function calculate(source) {
    const direct = !source;
    let expected;
    if (direct) {
      await page.goto(base + 'alcohol-unit-calculator/');
      expected = base + (['de','es'].includes(lang) ? 'alcohol-units.html' : 'methodology.html');
      await loc('#selected-volume').fill('330');
      await loc('#selected-abv').fill('4.5');
      await use('#total-add-row');
    } else {
      await page.goto(base + source);
      const selector = source.startsWith('blog') ? 'a[id^="compare-"]' : 'a[id^="example-"]';
      expected = page.url() + '#' + await loc(selector).getAttribute('id');
      await use(selector);
      await loc('.serving-return').waitFor();
    }
    const add = '#total-add-row';
    const grams = async () => Number((await loc('#total-grams').innerText()).replace(',', '.'));
    await use(add);
    if (direct) assert.equal(await grams(), 23.4);
    await loc('#selected-volume').fill('440');
    const link = direct ? '#what-are-units a[href^="/"]' : '.serving-return';
    for (let i = 0; i < 2; i++) {
      await checkReadingTab(page, loc(link), expected, () => use(link));
      assert.equal(await page.locator('.total-row').count(), direct ? 2 : 1);
      assert.equal(await loc('#selected-volume').inputValue(), '440');
    }
    await use(add);
    if (direct) assert.equal(await grams(), 39.1);
    await use('.total-remove');
    assert.equal(await page.locator('.total-row').count(), direct ? 2 : 1);
  }
  try {
    await faq();
    await translate();
    if (!cached) {
      if (['de','es','it','ja'].includes(lang)) await calculate();
      await calculate('alcohol-units.html');
      await calculate('blog/what-counts-as-a-drink-alcohol-units.html');
    }
    console.log(lang, width, cached ? 'cached' : 'rebuilt', 'passed');
  } finally { await context.close(); }
}

(async () => {
  for (const cached of [false, true]) {
    const browser = await chromium.launch(cached
      ? { channel: 'chromium', ignoreDefaultArgs: ['--disable-back-forward-cache'] } : {});
    try {
      const setup = calculatorSetup(browser, errors, errors, errors);
      const jobs = locales.flatMap(lang => [390, 1280].map(width => [lang, width]));
      await Promise.all(Array.from({ length: 3 }, async () => {
        while (jobs.length) await visit(setup, ...jobs.shift(), cached);
      }));
    } finally { await browser.close(); }
  }
  assert.deepEqual(errors, []);
})().catch(error => { console.error(error); process.exitCode = 1; });
