// Offline focused QA for the Brazil/Portugal calculator editions.
// All requests and analytics are intercepted by calculator-qa-context.cjs.
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { calculatorSetup, origin } = require('./calculator-qa-context.cjs');

const output = process.env.MINDRINK_QA_SCREENSHOT_DIR || '';
const editions = {
  pt: {
    route: '/pt/alcohol-unit-calculator/', other: '/pt-pt/alcohol-unit-calculator/',
    primary: 'Doses-padrão (10 g)', saved: 'Seu total', current: 'Brasil (atual)',
    note: 'Ao mudar de versão, você começa um novo cálculo.',
    mainHash: 'example-pt-beer-can-350', mainMl: '350', mainGrams: '13,8', mainUnits: '1,4',
    extraHash: 'example-pt-beer-bottle-600', extraMl: '600', extraGrams: '23,7', extraUnits: '2,4',
  },
  'pt-pt': {
    route: '/pt-pt/alcohol-unit-calculator/', other: '/pt/alcohol-unit-calculator/',
    primary: 'Unidades de bebida padrão (10 g)', saved: 'Total', current: 'Portugal (atual)',
    note: 'Ao mudar de versão, inicia um novo cálculo.',
    mainHash: 'example-pt-pt-beer-bottle', mainMl: '200', mainGrams: '7,9', mainUnits: '0,8',
    extraHash: 'example-pt-pt-beer-large', extraMl: '330', extraGrams: '13,0', extraUnits: '1,3',
  },
};
const viewports = [[320, 568], [390, 844], [1280, 900]];
const results = [], failures = [], errors = [], external = [], missing = [];
const url = lang => origin + editions[lang].route;
const shot = async (page, name) => {
  if (output) await page.screenshot({ path: path.join(output, name + '.png'), fullPage: true });
};
const text = (page, id) => page.locator('#' + id).innerText();
const fields = page => page.locator('#selected-volume,#selected-abv,#selected-quantity').evaluateAll(elements => elements.map(element => element.value));
const record = (name, details = {}) => results.push({ name, ...details });
async function cleanPrivateState(page, canary = '501') {
  const state = await page.evaluate(() => ({
    href: location.href,
    local: { ...localStorage }, session: { ...sessionStorage }, cookie: document.cookie,
    events: window.__events || [],
    links: [...document.querySelectorAll('a')].map(link => link.href),
  }));
  const serialized = JSON.stringify(state);
  assert.ok(!serialized.includes(canary), 'draft canary escaped into URL, storage, links or analytics');
  assert.ok(!serialized.includes('volumeMl') && !serialized.includes('abvPercent') && !serialized.includes('totalAlcoholGrams'), 'drink properties escaped');
  return state;
}
async function checkLayout(page, lang, width, height) {
  const config = editions[lang];
  assert.equal(await page.locator('h1').count(), 1);
  assert.equal(await page.locator('.calculator-version').count(), 1);
  assert.equal(await page.locator('.language-menu a').count(), 8);
  assert.equal((await page.locator('.calculator-version [aria-current="page"]').textContent()).trim(), config.current);
  assert.equal((await page.locator('.calculator-version small').textContent()).trim(), config.note);
  assert.equal(await page.locator('.calculator-version a').getAttribute('href'), config.other);
  const geometry = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    navWidth: document.querySelector('.calculator-version').getBoundingClientRect().width,
    viewport: innerWidth,
  }));
  assert.ok(geometry.overflow <= 1, JSON.stringify(geometry));
  const units = await page.locator('.drink-examples td span, .drink-examples th[scope="col"], .selected-results .result-label, #what-are-units strong').evaluateAll(labels =>
    // On phones the column headings stay in a clipped 1px thead for screen readers.
    labels.filter(label => label.getClientRects().length && !label.closest('thead[hidden]')
      && !(label.closest('thead')?.clientWidth <= 1) && /10\s+g/.test(label.textContent)).map(label => {
      const start = label.textContent.search(/10\s+g/);
      const range = document.createRange();
      range.setStart(label.firstChild, start);
      range.setEnd(label.firstChild, start + 4);
      return [...range.getClientRects()].map(rect => rect.top);
    }),
  );
  assert.ok(units.length >= 3 && units.every(tops => new Set(tops).size === 1), '10 g must stay together: ' + JSON.stringify(units));
  const link = page.locator('.calculator-version a');
  await link.focus();
  assert.ok(await link.evaluate(element => {
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    return document.activeElement === element && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0
      && box.left >= 0 && box.right <= innerWidth && box.top >= document.querySelector('header').getBoundingClientRect().bottom - 1;
  }), 'edition link focus is visible');
  record('layout', { lang, width, height, overflow: geometry.overflow });
}
async function checkCalculation(page, lang) {
  const config = editions[lang];
  await page.locator('#selected-volume').fill('500');
  await page.locator('#selected-abv').fill('5');
  await page.locator('#selected-quantity').fill('1');
  assert.deepEqual(await fields(page), ['500', '5', '1']);
  assert.equal(await text(page, 'selected-global'), '2,0');
  assert.equal(await text(page, 'selected-uk-units'), '2,5');
  assert.equal(await text(page, 'selected-us'), '1,4');
  assert.equal(await text(page, 'selected-grams'), '19,7');
  assert.equal(await text(page, 'selected-calories'), '138');
  assert.equal((await page.locator('.selected-results .result-label').first().textContent()).trim(), config.primary);
  await page.locator('#total-add-row').click();
  assert.equal(await page.locator('.total-row').count(), 1);
  assert.equal(await text(page, 'total-global'), '2,0');
  assert.equal((await page.locator('#totals-heading').textContent()).trim(), config.saved);
  assert.ok((await page.locator('.drink-list-units').textContent()).includes(config.primary));
  assert.ok((await page.locator('#total-add-row').textContent()).includes('Adicionar ao total'));
  await page.locator('.total-remove').click();
  assert.equal(await page.locator('.total-row').count(), 0);
  await page.locator('#selected-volume').fill('0');
  assert.ok(await page.locator('#total-add-row').isDisabled());
  await page.locator('#selected-volume').fill('500');
  await page.locator('#selected-quantity').fill('0.5');
  assert.ok(await page.locator('#total-add-row').isDisabled());
  await page.locator('#selected-quantity').fill('1');
  await page.locator('#selected-abv').fill('');
  assert.ok(await page.locator('#total-add-row').isDisabled());
  await page.locator('#selected-abv').pressSequentially('4.5');
  assert.equal(await page.locator('#selected-abv').inputValue(), '4.5');
  await page.locator('#selected-abv').evaluate(element => {
    const data = new DataTransfer(); data.setData('text/plain', '4,5');
    element.dispatchEvent(new ClipboardEvent('paste', { cancelable: true, clipboardData: data }));
  });
  assert.equal(await page.locator('#selected-abv').inputValue(), '4.5');
  record('calculation', { lang });
}
async function checkPresets(page, lang) {
  const config = editions[lang];
  const portugal = lang === 'pt-pt';
  const cases = [
    [config.mainHash, config.mainMl, '5', portugal ? 'drink-examples' : config.mainHash, config.mainGrams, config.mainUnits],
    [config.extraHash, config.extraMl, '5', portugal ? 'drink-examples' : config.extraHash, config.extraGrams, config.extraUnits],
    ['example-' + lang + '-wine-glass', '150', '13', 'example-pt-wine-glass'],
    ['example-' + lang + '-wine-large', '250', '13', 'example-pt-wine-large'],
    ['example-' + lang + '-spirits-shot', '40', '40', 'example-pt-spirits-shot'],
    ['compare-' + lang + '-0', config.mainMl, '5', portugal ? 'compare-heading' : 'compare-pt-0'],
    ['compare-' + lang + '-1', config.extraMl, '5', portugal ? 'compare-heading' : 'compare-pt-1'],
  ];
  if (!portugal) cases.push(
    ['example-pt-beer-bottle', '330', '5', 'drink-examples', '13,0', '1,3'],
    ['example-pt-beer-large', '500', '5', 'drink-examples', '19,7', '2,0'],
  );
  assert.equal(await page.locator('.serving-target').count(), cases.length);
  for (const [hash, ml, abv, target, grams, units] of cases) {
    // Arrive in a fresh document, not a hash change on a protected draft.
    await page.goto('about:blank');
    await page.goto(url(lang) + '#' + hash);
    assert.deepEqual(await fields(page), [ml, abv, '1'], hash);
    assert.equal(await page.locator('.total-row').count(), 0);
    if (grams) {
      assert.equal(await text(page, 'selected-grams'), grams);
      assert.equal(await text(page, 'selected-global'), units);
    }
    const guide = hash.startsWith('compare-') ? 'blog/what-counts-as-a-drink-alcohol-units.html' : 'alcohol-units.html';
    const back = page.locator('.serving-return');
    await back.press('Enter');
    await page.waitForURL(origin + '/pt/' + guide + '#' + target);
    const destination = page.locator(':target');
    assert.equal(await destination.count(), 1, hash);
    assert.ok(await destination.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return rect.top >= document.querySelector('header').getBoundingClientRect().bottom - 1 && rect.top < innerHeight;
    }), 'return destination obscured: ' + hash);
    record('return', { lang, hash, target, width: page.viewportSize().width });
  }
  await page.goto(url(lang));
  await page.locator('.example-adjust').first().click();
  assert.equal(await page.locator('#selected-volume').inputValue(), config.mainMl);
  record('presets', { lang, mainMl: config.mainMl, extraMl: config.extraMl });
}
async function checkUnroundedTotal(setup) {
  const { context, page } = await setup({ width: 390, height: 844 }, 'allowed', 'reduce', { isMobile: true, hasTouch: true });
  try {
    await page.goto(url('pt'));
    await page.locator('#selected-volume').fill('600');
    await page.locator('#selected-abv').fill('5');
    await page.locator('#total-add-row').click();
    await page.locator('#total-add-row').click();
    assert.equal(await page.locator('.total-row').count(), 2);
    assert.equal(await text(page, 'total-global'), '4,7');
    assert.ok((await page.locator('.drink-list-units').allInnerTexts()).every(value => value.startsWith('2,4')));
    record('unrounded-total', { lang: 'pt', total: '4,7', singles: '2,4' });
  } finally { await context.close(); }
}
async function switchTrip(setup, lang, mode) {
  const config = editions[lang];
  const { context, page } = await setup({ width: 390, height: 844 }, 'allowed', 'reduce', { isMobile: true, hasTouch: true });
  try {
    await page.goto(url(lang));
    if (mode !== 'untouched') await page.locator('#selected-volume').fill('501');
    if (mode === 'added') {
      await page.locator('#total-add-row').click();
      assert.equal(await page.locator('.total-row').count(), 1);
    }
    const source = page.url();
    const link = page.locator('.calculator-version a');
    await link.click();
    await page.waitForURL(origin + config.other);
    assert.deepEqual(await fields(page), ['500', '5', '1']);
    assert.equal(await page.locator('.total-row').count(), 0);
    await cleanPrivateState(page);
    await page.goBack();
    await page.waitForURL(source);
    if (mode !== 'untouched') assert.equal(await page.locator('#selected-volume').inputValue(), '501');
    await page.reload();
    assert.deepEqual(await fields(page), ['500', '5', '1']);
    assert.equal(await page.locator('.total-row').count(), 0);
    await cleanPrivateState(page);
    record('switch', { lang, mode, destination: config.other, fresh: true });
  } finally { await context.close(); }
}
async function checkNoJs(setup, lang) {
  const config = editions[lang];
  const { context, page } = await setup({ width: 320, height: 568 }, 'blocked', 'reduce', { javaScriptEnabled: false });
  try {
    await page.goto(url(lang));
    assert.equal(await page.locator('.calculator-version a').getAttribute('href'), config.other);
    await page.locator('.calculator-version a').click();
    await page.waitForURL(origin + config.other);
    assert.equal(await page.locator('h1').count(), 1);
    assert.equal(await page.locator('#selected-volume').inputValue(), '500');
    record('no-js-switch', { lang });
  } finally { await context.close(); }
}
async function checkDetours(setup, lang) {
  const config = editions[lang];
  const { context, page } = await setup({ width: 390, height: 844 }, 'allowed', 'reduce', { isMobile: true, hasTouch: true });
  try {
    await page.goto(url(lang));
    await page.locator('#selected-volume').fill('501');
    const guide = page.locator('[data-calculator-guide="drink_units"]');
    const [guideTab] = await Promise.all([page.waitForEvent('popup'), guide.click()]);
    await guideTab.waitForLoadState();
    assert.equal(guideTab.url(), origin + '/pt/blog/what-counts-as-a-drink-alcohol-units.html');
    await guideTab.close();
    assert.equal(page.url(), url(lang));
    assert.equal(await page.locator('#selected-volume').inputValue(), '501');
    if (lang === 'pt-pt') {
      await page.locator('.menu-toggle').click();
      await page.locator('.language-toggle').click();
      const portuguese = page.locator('.language-option').filter({ hasText: 'Português' });
      assert.equal(await portuguese.getAttribute('href'), '/pt/alcohol-unit-calculator/');
      assert.equal(await portuguese.getAttribute('aria-current'), null);
      const [languageTab] = await Promise.all([page.waitForEvent('popup'), portuguese.click()]);
      await languageTab.waitForLoadState();
      assert.equal(languageTab.url(), origin + '/pt/alcohol-unit-calculator/');
      await languageTab.close();
      assert.equal(page.url(), url(lang));
      assert.equal(await page.locator('#selected-volume').inputValue(), '501');
    }
    await cleanPrivateState(page);
    record('detours', { lang, sharedGuide: true, portugueseDefault: lang === 'pt-pt' });
  } finally { await context.close(); }
}
async function checkPrivacy(setup, lang, mode) {
  const { context, page } = await setup({ width: 390, height: 844 }, mode, 'reduce', { isMobile: true, hasTouch: true });
  try {
    if (mode === 'blocked') await page.route('**/scripts/analytics.js*', route => route.abort());
    await page.goto(url(lang));
    await page.locator('#selected-volume').fill('501');
    await page.locator('#selected-abv').fill('5');
    await page.locator('#total-add-row').click();
    await page.waitForTimeout(250);
    const events = await page.evaluate(() => window.__events || []);
    if (mode === 'allowed') {
      assert.ok(events.some(event => event.event === 'calculator_total_added'), 'allowed synthetic measurement did not fire');
      for (const event of events) {
        assert.equal(event.properties.locale, 'pt');
        assert.equal(event.properties.page_path, editions[lang].route);
      }
    } else assert.deepEqual(events, [], mode + ' emitted an event');
    await cleanPrivateState(page);
    record('privacy', { lang, mode, events: events.length });
  } finally { await context.close(); }
}

(async () => {
  if (output) fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch();
  const setup = calculatorSetup(browser, errors, external, missing);
  try {
    for (const lang of Object.keys(editions)) {
      for (const [width, height] of viewports) {
        const { context, page } = await setup({ width, height }, 'allowed', 'reduce', { isMobile: width < 768, hasTouch: width < 768 });
        try {
          await page.goto(url(lang));
          await page.evaluate(() => document.fonts.ready);
          await checkLayout(page, lang, width, height);
          await shot(page, lang + '-' + width + '-before');
          await checkCalculation(page, lang);
          await shot(page, lang + '-' + width + '-after');
          await checkPresets(page, lang);
        } catch (error) { failures.push([lang, width, error.stack]); }
        finally { await context.close(); }
      }
      for (const mode of ['untouched', 'edited', 'added']) await switchTrip(setup, lang, mode).catch(error => failures.push([lang, mode, error.stack]));
      await checkNoJs(setup, lang).catch(error => failures.push([lang, 'no-js', error.stack]));
      await checkDetours(setup, lang).catch(error => failures.push([lang, 'detours', error.stack]));
      for (const mode of ['allowed', 'gpc', 'dnt', 'optout', 'blocked']) await checkPrivacy(setup, lang, mode).catch(error => failures.push([lang, mode, error.stack]));
    }
    await checkUnroundedTotal(setup).catch(error => failures.push(['pt', 'unrounded', error.stack]));
  } finally { await browser.close(); }
  const summary = { results: results.length, failures, errors, external, missing };
  if (output) fs.writeFileSync(path.join(output, 'focused-results.json'), JSON.stringify({ summary, results }, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  if (failures.length || errors.length || external.length || missing.length) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
