// Offline localized reader journeys, including the UK calculator.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const { calculatorSetup, origin } = require('./calculator-qa-context.cjs');

async function citations(page, base) {
  await page.goto(base + 'science/japan-and-the-shared-cup.html');
  assert.equal(await page.locator('.history-references li[id^="ref-"]').count(), 15);
  for (const id of ['#ref-1', '#ref-15']) {
    const link = page.locator('a.citation[href="' + id + '"]').first();
    const back = page.locator(id + ' .history-return');
    for (const keyboard of [true, false]) {
      const activate = async el => keyboard ? el.press('Enter') : el.click();
      await link.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await activate(link);
      await page.waitForSelector(id + ' .history-return:focus', { timeout: 4000 });
      assert.equal(new URL(page.url()).hash, id);
      assert.ok(await back.innerText());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await activate(back);
      await page.waitForFunction(el => el === document.activeElement, await link.elementHandle(), { timeout: 4000 });
    }
  }
}

async function calculator(page, base, lang) {
  await page.goto(base + 'alcohol-unit-calculator/');
  const local = text => ['en', 'en-gb', 'ja'].includes(lang) ? text : text.replace('.', ',');
  await page.fill('#selected-volume', '330');
  await page.fill('#selected-quantity', '2');
  await page.fill('#selected-abv', '');
  await page.locator('#selected-abv').pressSequentially('4.5');
  assert.equal(await page.innerText('#selected-grams'), local('23.4'));
  const add = page.locator('#total-add-row');
  const draft = page.locator('#equivalent-container');
  const saved = page.locator('#total-equivalent-container');
  assert.ok(await draft.isVisible() && await saved.isHidden());
  assert.deepEqual(await draft.locator('.equivalent-card strong').allInnerTexts(), ['1.2', '0.3'].map(local));
  await add.press('Enter');
  assert.ok((await page.innerText('#total-rows')).includes(local('4.5%')));
  assert.equal(await page.innerText('#total-grams'), local('23.4'));
  assert.ok(await saved.isVisible() && await draft.isHidden());
  assert.deepEqual(await saved.locator('.equivalent-card strong').allInnerTexts(), ['1.2', '0.3'].map(local));
  await page.fill('#selected-quantity', '1');
  await add.press('Enter');
  assert.equal(await page.innerText('#total-grams'), local('35.1'));
  await page.locator('.total-remove').first().press('Enter');
  assert.equal(await page.innerText('#total-grams'), local('11.7'));
  await page.fill('#selected-abv', '0');
  assert.equal(await page.innerText('#selected-grams'), local('0.0'));
  assert.ok(await add.isEnabled());
  await page.fill('#selected-volume', '0');
  assert.ok(await add.isDisabled());
}

async function reading(page, base, lang) {
  await page.goto(base + 'faq.html');
  const summary = page.locator('.faq-questions summary').nth(3);
  const expanded = page.locator('.faq-questions details[open]');
  await summary.press('Enter');
  assert.ok(await expanded.isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await summary.press('Space');
  assert.equal(await expanded.count(), 0);
  await summary.press('Enter');
  await expanded.locator('a[href$="#transfer-diary"]').press('Enter');
  await page.waitForURL(base + 'private-alcohol-tracking.html#transfer-diary');
  await page.waitForSelector('details[open] #transfer-diary:focus', { timeout: 4000 });
  assert.ok(await page.locator('#transfer-diary').evaluate(el => {
    const top = el.getBoundingClientRect().top;
    return el.previousElementSibling.getBoundingClientRect().top >= 60 && top >= 60 && top < innerHeight && document.documentElement.scrollWidth <= innerWidth;
  }));
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'SUMMARY');
  if (lang !== 'en') return;
  for (const [url, name] of [
    ['/alcohol-unit-calculator/', 'alcohol unit calculator'],
    ['/blog/why-weekly-drinking-patterns-matter.html#example-week', /recorded alcohol-free day/],
  ]) {
    await page.goto(base + 'dry-day.html');
    assert.equal(await page.locator('h1').count(), 1);
    const heading = await page.innerText('h1');
    assert.ok(!(await page.locator('h2').allInnerTexts()).includes(heading));
    await page.locator('main').getByRole('link', { name, exact: true }).press('Enter');
    await page.waitForURL(origin + url, { timeout: 4000 });
    assert.ok(await page.locator(url.includes('#') ? '#example-week' : '#selected-abv').isVisible());
  }
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const setup = calculatorSetup(browser, errors, errors, errors);
  try {
    for (const lang of 'en fr de es pt it ja id en-gb'.split(' ')) {
      const base = origin + (lang === 'en' ? '/' : '/' + lang + '/');
      for (const width of [320, 375, 390, 1280]) {
        if (lang === 'en-gb' && width < 390) continue;
        const { context, page } = await setup({ width, height: width === 320 ? 568 : 844 },
          undefined, 'reduce', { isMobile: width < 768, hasTouch: width < 768, locale: lang });
        try {
          if (width >= 390) await calculator(page, base, lang);
          if (lang !== 'en-gb' && (width === 375 || width === 1280)) await citations(page, base);
          if (lang !== 'en-gb') await reading(page, base, lang);
        } catch (error) {
          console.error(lang, width, page.url());
          throw error;
        } finally {
          await context.close();
        }
      }
      console.log(lang, 'passed');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
