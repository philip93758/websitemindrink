const assert = require('node:assert/strict');

const sizes = [[320, 568], [360, 740], [390, 844], [430, 932]];
const numeric = ['volume', 'abv', 'quantity'];

async function geometry(page, stage) {
  const issues = await page.evaluate(stage => {
    const issues = [];
    const check = (condition, name) => { if (!condition) issues.push(name); };
    const rect = el => el.getBoundingClientRect();
    const header = rect(document.querySelector('header')).bottom;
    const visible = el => {
      const r = rect(el);
      return r.height > 0 && r.width > 0 && r.top >= header && r.bottom <= innerHeight
        && r.left >= 0 && r.right <= innerWidth;
    };
    const fields = document.querySelector('.calculator-fields');
    const [picker, ...inputs] = fields.querySelectorAll('.calculator-input');
    const row = rect(inputs[0]);
    const cards = [...document.querySelectorAll('.selected-results .calculator-result')];
    check(document.documentElement.scrollWidth <= innerWidth, 'page width');
    for (const el of document.querySelectorAll('.calculator-fields *, .calculator-result > *')) {
      if (el.clientWidth) check(el.scrollWidth <= el.clientWidth + 1, 'clipped ' + el.id + el.className);
    }
    if (stage === 'reflow') return issues;
    check(Math.abs(rect(picker).width - rect(fields).width) < 1, 'picker width');
    for (const input of [picker, ...inputs]) {
      const label = input.labels[0];
      check(label?.control === input && rect(label).bottom <= rect(input).top, input.id + ' label');
      check(rect(input).height >= 46 && parseFloat(getComputedStyle(input).fontSize) >= 16, input.id + ' size');
      if (stage === 'initial') check(visible(input) && visible(label), input.id + ' viewport');
    }
    inputs.forEach((input, i) => {
      check(Math.abs(rect(input).top - row.top) <= 1, input.id + ' top');
      if (i) {
        check(rect(inputs[i - 1]).right <= rect(input).left, 'inputs overlap');
        check(rect(inputs[i - 1].labels[0]).right <= rect(input.labels[0]).left, 'labels overlap');
      }
    });
    if (stage === 'initial') {
      check(scrollY === 0, 'not at page start');
      check(cards.length === 5, 'card count');
      if (innerWidth >= 390) check(cards.every(visible), 'incomplete cards');
    }
    if (['typed', 'initial'].includes(stage) && innerWidth >= 360) {
      check(visible(cards[0].querySelector('.result-value')) && visible(document.querySelector('#selected-grams')), 'values');
    }
    let bottom = row.bottom;
    for (const error of fields.querySelectorAll('.calculator-field-error:not([hidden])')) {
      check(rect(error).top >= bottom && Math.abs(rect(error).width - rect(fields).width) <= 1, 'error row');
      if (stage === 'zero') check(visible(error), 'error viewport');
      bottom = rect(error).bottom;
    }
    check(bottom <= rect(document.querySelector('.selected-results')).top, 'results overlap');
    return issues;
  }, stage);
  assert.deepEqual(issues, [], stage + ': ' + issues.join(', '));
}

async function journey(page, edition) {
  const field = name => page.locator('#selected-' + name);
  const picker = field('drink-type');
  const add = page.locator('#total-add-row');
  const rows = page.locator('#total-rows .total-row');
  const total = page.locator('#total-grams');
  const notice = async () => {
    if (edition.startsWith('en') || edition.startsWith('pt')) {
      assert.equal(await page.locator('.calculator-version').count(), 1);
      assert.ok(await page.locator('#calculator-version-note').isVisible());
      assert.equal(await page.locator('.calculator-version a').getAttribute('aria-describedby'), 'calculator-version-note');
    } else assert.equal(await page.locator('.calculator-version').count(), 0);
  };
  const top = el => el.evaluate(input => input.getBoundingClientRect().top + scrollY);
  await geometry(page, 'initial');
  await notice();
  const before = await top(picker);
  await picker.selectOption('wine');
  assert.ok(Math.abs(await top(picker) - before) <= 1);
  await notice();
  await picker.focus();
  for (const name of numeric) {
    await page.keyboard.press('Tab');
    assert.ok(await field(name).evaluate(el => el === document.activeElement
      && el.matches(':focus-visible') && parseFloat(getComputedStyle(el).outlineWidth) >= 2));
  }

  async function invalidThenCorrect(saved) {
    const check = async names => {
      assert.equal(await add.isDisabled(), names.length > 0);
      const messages = [];
      for (const name of numeric) {
        const error = field(name + '-error');
        const bad = names.includes(name);
        assert.equal(await field(name).getAttribute('aria-invalid'), bad ? 'true' : null);
        const description = bad ? ['selected-' + name + '-error'] : [];
        if (name === 'volume') description.push('volume-hint');
        assert.equal(await field(name).getAttribute('aria-describedby'), description.join(' ') || null);
        assert.equal(await error.isVisible(), bad);
        if (bad) messages.push(await error.textContent());
      }
      assert.equal(await field('calculator-status').textContent(), messages.join(' '));
      const values = await page.locator('.selected-results .result-value').allTextContents();
      assert.ok(values.every(value => Boolean(value) === !names.length));
      assert.equal(await rows.count(), saved ? 1 : 0);
      if (saved) assert.equal(await total.textContent(), saved);
    };
    const y = await top(field('abv'));
    await field('volume').fill('0');
    await check(['volume']);
    await geometry(page, saved ? 'saved' : 'zero');
    await field('quantity').fill('1.5');
    await check(['volume', 'quantity']);
    await geometry(page, 'stacked');
    assert.ok(Math.abs(await top(field('abv')) - y) <= 1);
    assert.ok(await field('quantity').evaluate(el => el === document.activeElement));
    await field('volume').fill('125');
    await check(['quantity']);
    await field('quantity').fill('2');
    await check([]);
  }
  await invalidThenCorrect();
  for (const [i, value] of ['125', '12.5', '2'].entries()) {
    const input = field(numeric[i]);
    await input.tap();
    await input.press('ControlOrMeta+a');
    await input.pressSequentially(value);
    assert.equal(await input.inputValue(), value);
  }
  assert.ok(await field('quantity').evaluate(el => el === document.activeElement));
  await geometry(page, 'typed');
  const comma = ['de', 'es', 'fr', 'id', 'it', 'pt'].includes(edition);
  const expected = { global: '2.5', us: '1.8', grams: '24.7', calories: '173',
    ...(edition === 'it' ? { italian: '2.1' } : { 'uk-units': '3.1' }) };
  for (const [id, value] of Object.entries(expected)) {
    assert.equal(await field(id).textContent(), comma ? value.replace('.', ',') : value);
  }
  await page.keyboard.press('Tab');
  await field('quantity').focus();
  assert.equal(await field('abv').inputValue(), '12.5');
  await notice();
  await add.tap();
  await notice();
  const saved = await total.textContent();
  assert.equal(saved, comma ? '24,7' : '24.7');
  await invalidThenCorrect(saved);
  await picker.selectOption('beer');
  await add.tap();
  assert.equal(await rows.count(), 2);
  await rows.last().locator('.total-remove').tap();
  assert.equal(await total.textContent(), saved);
  await rows.first().locator('.total-remove').tap();
  assert.equal(await rows.count(), 0);
  assert.ok(await page.locator('#total-totals').isHidden());
  await field('abv').fill('0');
  assert.ok(await add.isEnabled());
  for (const [i, value] of ['5000', '100', '100'].entries()) await field(numeric[i]).fill(value);
  await geometry(page, 'limits');
}

module.exports = async function mobileChecks({ check, setup, editions, origin }) {
  for (const edition of editions) for (const [width, height] of sizes) {
    await check(edition + '/' + width + ': mobile calculator', async () => {
      const { context, page } = await setup({ width, height }, undefined, 'reduce',
        { isMobile: true, hasTouch: true, locale: edition });
      try {
        await page.goto(origin + (edition === 'en' ? '/' : '/' + edition + '/') + 'alcohol-unit-calculator/');
        await page.evaluate(() => document.fonts.ready);
        await journey(page, edition);
        if (width === 320) {
          // A separate fresh visit is essential: the first edit inserts the logo notice once.
          await page.goto(origin + (edition === 'en' ? '/' : '/' + edition + '/') + 'alcohol-unit-calculator/');
          await page.evaluate(() => document.fonts.ready);
          const pickerTop = () => page.locator('#selected-drink-type').evaluate(el => el.getBoundingClientRect().top + scrollY);
          const before = await pickerTop();
          await page.locator('#selected-volume').fill('246');
          assert.equal(await page.locator('#selected-volume').inputValue(), '246');
          assert.ok(Math.abs(await pickerTop() - before) <= 1, 'picker moved on first volume edit');
          const notice = page.locator('.logo-section .guide-tab-note');
          assert.ok(await notice.isVisible());
          assert.ok(await notice.evaluate(el => el.getBoundingClientRect().right <=
            document.querySelector('.menu-toggle').getBoundingClientRect().left), 'notice overlaps menu');
        }
      } finally { await context.close(); }
    });
  }
  for (const width of [320, 767, 768, 1280]) {
    await check('Calculator reflow and answer page isolation at ' + width, async () => {
      const { page, context } = await setup({ width, height: 844 });
      try {
        await page.goto(origin + '/de/alcohol-unit-calculator/');
        if (width === 320) await page.addStyleTag({ content: 'html { font-size: 200% }' });
        await page.locator('#selected-volume').fill('0');
        await page.locator('#selected-quantity').fill('1.5');
        await geometry(page, 'reflow');
        const columns = await page.locator('.calculator-fields').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
        assert.equal(columns, width === 320 ? 1 : width === 767 ? 3 : 2);
        await page.goto(origin + '/dry-day.html');
        assert.equal(await page.locator('#calculator').count(), 0);
        if (width <= 767) assert.equal(await page.locator('.answer-hero').evaluate(el => getComputedStyle(el).paddingTop), '42px');
      } finally { await context.close(); }
    });
  }
};
