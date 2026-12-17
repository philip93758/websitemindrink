// Playwright's default Chromium headless shell uses an in-memory clipboard.
// Never pass a browser channel or a desktop executable to this suite.
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const { resolve, sep } = require('node:path');
const root = resolve(__dirname, '..');
const origin = 'https://calculator.test';
const languages = {
  en: /one alcohol strength/, de: /einzelnen Alkoholgehalt/, fr: /seul degré/,
  es: /sola graduación/, pt: /apenas um teor/, id: /satu nilai/, it: /un solo grado/, ja: /数値を1つ/,
};

async function paste(input, sample) {
  await input.focus();
  await input.press('ControlOrMeta+a');
  const observed = await input.evaluateHandle((el, text) => {
    const result = { matched: false };
    el.addEventListener('paste', event => {
      result.matched = event.isTrusted && event.clipboardData.getData('text/plain') === text;
    }, { once: true });
    return result;
  }, sample);
  await input.page().evaluate(text => navigator.clipboard.writeText(text), sample);
  await input.press('ControlOrMeta+v');
  assert.ok((await observed.jsonValue()).matched, 'Original clipboard payload not observed');
  await observed.dispose();
}

async function journey(page, edition, width) {
  const language = edition.split('-')[0];
  const mobile = width < 768;
  const abv = page.locator('#selected-abv');
  const error = page.locator('#selected-abv-error');
  const add = page.locator('#total-add-row');
  const rows = page.locator('#total-rows .total-row');
  const grams = page.locator('#total-grams');
  const draft = page.locator('#selected-grams');
  await page.goto(origin + (edition === 'en' ? '/' : '/' + edition + '/') + 'alcohol-unit-calculator/');
  await page.selectOption('#selected-drink-type', 'wine');
  await page.fill('#selected-volume', '250');
  await page.fill('#selected-quantity', '2');

  async function reject(sample, saved) {
    await paste(abv, sample);
    assert.equal(await abv.inputValue(), '');
    assert.equal(await abv.getAttribute('aria-invalid'), 'true');
    assert.equal(await abv.getAttribute('aria-describedby'), 'selected-abv-error');
    assert.match(await error.innerText(), languages[language]);
    assert.equal(await page.textContent('#selected-calculator-status'), await error.textContent());
    assert.ok(await error.isVisible());
    assert.ok(await error.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1
        && (innerWidth > 390 || (r.bottom <= innerHeight && r.top >= document.querySelector('header').getBoundingClientRect().bottom));
    }), 'Error cut off');
    assert.equal(await draft.textContent(), '');
    assert.ok(await add.isDisabled());
    await abv.press('Enter');
    await add.focus();
    assert.ok(await add.evaluate(el => el !== document.activeElement));
    if (mobile) await add.tap({ force: true });
    else await add.click({ force: true });
    assert.equal(await rows.count(), saved ? 1 : 0);
    if (saved) assert.equal(await page.innerText('#total-totals'), saved);
    // The disabled Add attempt scrolled away from the editor.
    await page.evaluate(() => window.scrollTo(0, 0));
  }

  for (const sample of ['4–5%', '4-5%', '4—5%', '4 – 5', '4..5']) {
    await abv.fill('');
    await reject(sample);
    await abv.fill('12');
    await reject(sample);
  }

  await abv.pressSequentially('4.5');
  assert.ok(await error.isHidden());
  assert.equal(await abv.getAttribute('aria-invalid'), null);
  assert.ok(await add.isEnabled());
  if (mobile) await add.tap();
  else await add.press('Enter');
  assert.equal(await rows.count(), 1);
  assert.match(await rows.innerText(), /4[.,]5%/);
  assert.equal((await grams.textContent()).replace(',', '.'), '17.8');
  const saved = await page.innerText('#total-totals');
  await page.evaluate(() => window.scrollTo(0, 0));
  await reject('4–5%', saved);
  await page.fill('#selected-quantity', '3');
  assert.ok(await error.isVisible() && await add.isDisabled());
  await page.fill('#selected-quantity', '2');

  for (const sample of ['4.5', '4,5', '4.5%', '45', '0', ...(edition === 'ja' ? ['４．５', '４．５％'] : [])]) {
    await paste(abv, sample);
    assert.ok(await error.isHidden() && await add.isEnabled());
    assert.equal(await abv.inputValue(), ['45', '0'].includes(sample) ? sample : '4.5');
    const expected = sample === '45' ? '177.5' : sample === '0' ? '0.0' : '17.8';
    assert.equal((await draft.textContent()).replace(',', '.'), expected);
    assert.equal(await page.innerText('#total-totals'), saved);
  }
  await page.fill('#selected-volume', '0');
  assert.ok(await add.isDisabled());
  await page.locator('.total-remove').click();
  assert.equal(await rows.count(), 0);
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  let passed = 0;
  try {
    for (const width of [320, 390, 1280]) for (const edition of [...Object.keys(languages), 'en-gb']) {
      const context = await browser.newContext({
        viewport: { width, height: width === 320 ? 640 : 844 },
        locale: edition, isMobile: width < 768, hasTouch: width < 768,
        serviceWorkers: 'block', reducedMotion: 'reduce',
      });
      try {
        await context.grantPermissions(['clipboard-write'], { origin });
        await context.route('**/*', route => {
          const url = new URL(route.request().url());
          const path = resolve(root, '.' + url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
          if (url.origin !== origin || !path.startsWith(root + sep) || route.request().method() !== 'GET') return route.abort();
          return route.fulfill({ path });
        });
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        page.on('pageerror', err => failures.push([edition, width, err.message]));
        await journey(page, edition, width);
        passed++;
      } catch (error) {
        failures.push([edition, width, error.stack.split('\n').slice(0, 7)]);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
  console.log({ passed, failures: JSON.stringify(failures) });
  if (failures.length) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
