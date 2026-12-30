// Local multi-drink and homepage journeys. The parent suite intercepts all traffic,
// including a synthetic SDK that runs the real event sanitizer.
const assert = require('node:assert/strict');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { calculator } = require('../tests/fixtures/seo-ux-locales.json');

const sizes = [[320, 568], [360, 740], [390, 844], [430, 932], [1280, 900]];
const labels = {
  en: ['So far', 'change the details above', 'See an example week', 'Try the calculator'],
  de: ['Bisher', 'ändere die Angaben oben', 'Eine Beispielwoche ansehen', 'Rechner ausprobieren'],
  es: ['Total', 'cambia los datos de arriba', 'Ver una semana de ejemplo', 'Probar la calculadora'],
  fr: ['Total', 'modifiez les valeurs ci-dessus', 'Voir un exemple de semaine', 'Essayer le calculateur'],
  id: ['Total', 'ubah isian di atas', 'Lihat contoh catatan seminggu', 'Coba kalkulator'],
  it: ['Totale', 'modifica i dati qui sopra', 'Vedi una settimana di esempio', 'Prova il calcolatore'],
  ja: ['合計', '上の入力内容を変更', '1週間の記録例を見る', '計算機を試す'],
  pt: ['Seu total', 'altere os dados acima', 'Ver uma semana de exemplo', 'Experimentar a calculadora'],
};
const output = process.env.MINDRINK_JOURNEY_DIR;
const prefix = code => code === 'en' ? '/' : '/' + code + '/';
const currentDrink = '.selected-results';
const link = (parent, name) => parent.getByRole('link', { name, exact: true });
const onScreen = el => el.evaluate(e => {
  const box = e.getBoundingClientRect();
  return box.top >= document.querySelector('.header').getBoundingClientRect().bottom - 1
    && box.bottom <= innerHeight + 1 && box.width > 0 && box.height > 0;
});

async function focusCheck(locator) {
  assert.ok(await locator.evaluate(e => e === document.activeElement && e.matches(':focus-visible')
    && parseFloat(getComputedStyle(e).outlineWidth) >= 2), 'Keyboard focus must be visible');
  assert.ok(await onScreen(locator), 'Focus hidden by header or viewport');
}

async function noClipping(page) {
  assert.deepEqual(await page.evaluate(() => {
    const bad = [];
    if (document.documentElement.scrollWidth > innerWidth) bad.push('document');
    for (const e of document.querySelectorAll('.calculator-result, .result-label, .result-value, .total-row, .total-remove, .total-btn-add, #saved-amount, .next-drink, .next-drink button, .home-context-link')) {
      if (!e.clientWidth) continue;
      const r = e.getBoundingClientRect();
      // Digits may extend beyond their line box. Check the actual card bounds.
      if (e.matches('.result-value')) {
        const text = document.createRange();
        text.selectNodeContents(e);
        const ink = text.getBoundingClientRect();
        const card = e.closest('.calculator-result').getBoundingClientRect();
        if (ink.top < card.top || ink.bottom > card.bottom || ink.left < card.left || ink.right > card.right
          || ink.top < e.previousElementSibling.getBoundingClientRect().bottom) bad.push(e.id);
        continue;
      }
      if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1
        || r.left < -1 || r.right > innerWidth + 1) bad.push(e.id || e.className);
    }
    return bad;
  }), []);
}

async function grid(page) {
  const bounds = await page.locator(currentDrink).evaluate(panel => {
    const box = element => {
      const { x, y, width, height, bottom } = element.getBoundingClientRect();
      return { x, y, width, height, bottom, visible: y >= document.querySelector('.header').getBoundingClientRect().bottom && bottom <= innerHeight };
    };
    return {
      card: [...panel.querySelectorAll('.calculator-result')].map(box),
      order: [...panel.querySelectorAll('.result-value')].map(e => e.id),
      fields: [...document.querySelectorAll('.calculator-input')].map(box),
      btn: box(panel.querySelector('#total-add-row')),
      guide: box(document.querySelector('[data-calculator-guide="drink_units"]')),
    };
  });
  const { card, btn } = bounds;
  assert.equal(card.length, 5);
  assert.equal(bounds.order[4], 'selected-calories');
  assert.ok(btn.height >= 46 && btn.x >= card[4].x + card[4].width
    && btn.y < card[4].bottom && btn.bottom > card[4].y, 'Add belongs beside Calories');
  await noClipping(page);
  return bounds;
}

async function drinks({ page, width, edition, locale, row, shot, fieldWords }) {
  const [saved, editLabel] = labels[locale];
  const field = name => page.locator('#selected-' + name);
  const number = value => ['de','es','fr','id','it','pt'].includes(locale) ? value.replace('.', ',') : value;
  const total = page.locator('#total-grams');
  const status = page.locator('#total-status[role="status"][aria-atomic="true"]');
  const add = page.getByRole('button', { name: calculator[locale].add, exact: true });
  const edit = page.getByRole('button', { name: editLabel, exact: true });
  const remove = page.locator('#total-rows .total-remove');
  const picker = field('drink-type');
  const equivalent = page.locator('#equivalent-label');
  const simple = await equivalent.innerText();
  const press = button => width < 768 ? button.tap() : button.click();
  const count = async () => page.evaluate(() => window.__events.filter(e => e.event === 'calculator_total_added').length);
  async function checkSaved(rows, grams) {
    assert.equal(await remove.count(), rows);
    assert.equal(await page.locator('#total-totals').isVisible(), rows > 0);
    assert.equal(await edit.isVisible(), rows > 0);
    const summary = rows ? saved + ' ' + number(grams) + ' g' : '';
    assert.equal(await add.locator('#saved-amount').textContent(), summary);
    assert.equal(await status.textContent(), summary || calculator[locale].empty);
    if (rows) assert.equal(await total.innerText(), number(grams));
  }
  assert.equal(await page.locator('#total-add-row').count(), 1);
  assert.equal(await add.count(), 1);
  assert.equal(await add.getAttribute('aria-describedby'), 'total-status');
  assert.equal(await status.count(), 1);
  row.initial = await field('grams').innerText();
  assert.equal(row.initial, number(edition === 'en-gb' ? '20.2' : '19.7'));
  assert.equal(await page.evaluate(() => scrollY), 0);
  Object.assign(row, await grid(page));
  if (width < 768) {
    assert(row.fields.every(f => f.visible));
    if (width >= 390) assert(row.card.every(c => c.visible) && row.btn.visible);
  }
  await checkSaved(0);
  await shot('initial');
  await picker.selectOption('beer');
  await field('volume').fill('330');
  await field('abv').fill('5');
  await field('quantity').fill('1');
  assert.equal(await field('grams').innerText(), number('13.0'));
  await grid(page);
  assert.equal(await count(), 0);
  await page.keyboard.press('Tab');
  await focusCheck(page.locator('#current-unit-question'));
  await page.keyboard.press('Shift+Tab');
  assert.ok(await field('quantity').evaluate(e => e === document.activeElement));
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await focusCheck(add);
  const beforeAdd = await page.evaluate(() => scrollY);
  await page.keyboard.press('Space');
  await checkSaved(1, '13.0');
  assert.equal(await page.evaluate(() => scrollY), beforeAdd, 'Adding must not move the page');
  assert.equal(await count(), 1);
  assert.ok(await add.evaluate(e => e === document.activeElement));
  assert.ok(await onScreen(add.locator('#saved-amount')));
  await shot('saved');

  const beer = await page.locator('#total-rows').innerText();
  await page.keyboard.press('Tab');
  await focusCheck(edit);
  await page.keyboard.press('Enter');
  await focusCheck(picker);
  assert.equal(await field('volume').inputValue(), '330');
  assert.equal(await page.locator('#total-rows').innerText(), beer);
  await picker.selectOption('wine');
  await field('volume').fill('0');
  assert.ok(await add.isDisabled());
  assert.match(await field('volume-error').innerText(), fieldWords[locale][0]);
  assert.equal(await field('volume').getAttribute('aria-describedby'), 'selected-volume-error volume-hint');
  await add.dispatchEvent('click');
  await checkSaved(1, '13.0');
  assert.equal(await page.locator('#total-rows').innerText(), beer);
  await shot('invalid');
  await field('volume').fill('125');
  await field('abv').fill('12.5');
  assert.equal(await field('grams').innerText(), number('12.3'));
  await checkSaved(1, '13.0');
  assert.equal(await count(), 1);
  assert.equal(await page.evaluate(() => window.__events.filter(e => e.event === 'internal_navigation_clicked').length), 0);
  await shot('wine');
  await press(add);
  await checkSaved(2, '25.3');
  assert.equal(await count(), 2);
  assert.ok(await onScreen(add.locator('#saved-amount')));
  await shot('two');
  for (const [unit, value] of Object.entries({ calories: '177', global: '2.5', us: '1.8',
    ...(locale === 'it' ? { italian: '2.1' } : { 'uk-units': '3.2' }) })) {
    assert.equal(await page.locator('#total-' + unit).innerText(), number(value));
  }
  const title = await page.locator('.total-results h3').textContent();
  assert.ok(await equivalent.isHidden());
  assert.ok(await page.locator('#total-equivalent-label').isVisible());
  assert.equal(await page.locator('#total-equivalent-label').innerText(), title + ' · ' + simple);
  const weekly = page.locator('#total-totals [data-calculator-guide="weekly_patterns"]');
  const units = page.locator('.drink-context [data-calculator-guide="drink_units"]');
  assert.equal(await weekly.getAttribute('href'), prefix(locale) + 'blog/why-weekly-drinking-patterns-matter.html#example-week');
  assert.equal(await units.getAttribute('href'), prefix(locale) + 'blog/what-counts-as-a-drink-alcohol-units.html');
  await noClipping(page);
  const y = el => el.evaluate(e => e.getBoundingClientRect().top + scrollY);
  row.twoGuide = await y(units);
  assert.ok(await y(page.locator('#total-equivalent-container')) < await y(weekly));
  assert.ok(await y(weekly) < row.twoGuide);
  await page.locator('#total-totals').evaluate(e => e.scrollIntoView({ block: 'center' }));
  await shot('totals');
  await remove.last().focus();
  await page.keyboard.press('Tab');
  await focusCheck(weekly);
  await page.keyboard.press('Tab');
  await focusCheck(units);
  await shot('guides');
  await press(remove.first());
  await checkSaved(1, '12.3');
  assert.ok(await remove.first().evaluate(e => e === document.activeElement));
  assert.ok(await onScreen(remove.first()));
  await shot('one');
  await remove.first().press('Enter');
  await checkSaved(0);
  await focusCheck(add);
  assert.ok(await equivalent.isVisible());
  assert.ok(await page.locator('#total-equivalent-container').isHidden());
  assert.equal(await equivalent.innerText(), simple);
  assert.equal(await field('grams').innerText(), number('12.3'));
  await shot('removed');

  await field('quantity').fill('0');
  assert.ok(await add.isDisabled());
  await field('quantity').fill('2');
  await add.press('Enter');
  await checkSaved(1, '24.7');
  await add.press('Enter');
  await checkSaved(2, '49.3');
  await field('abv').fill('0');
  assert.equal(await field('grams').innerText(), number('0.0'));
  await press(add);
  await checkSaved(3, '49.3');
  assert.equal(await count(), 5);
  const adds = await page.evaluate(() => window.__events.filter(e => e.event === 'calculator_total_added'));
  for (const { properties } of adds) {
    assert.deepEqual(Object.keys(properties).sort(), ['$geoip_disable', 'calculator_type', 'distinct_id', 'locale', 'page_path']);
    assert.equal(properties.$geoip_disable, true);
    assert.equal(properties.page_path, prefix(edition) + 'alcohol-unit-calculator/');
    assert.equal(properties.locale, locale);
    assert.equal(properties.calculator_type, 'alcohol_unit');
  }
  assert.deepEqual(await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]), []);
  assert.deepEqual(await page.context().cookies(), []);
  await page.reload();
  await checkSaved(0);
}

async function home({ page, width, locale, captured, origin, row, shot }) {
  const root = prefix(locale);
  const [, , weekName, calcName] = labels[locale];
  const week = link(page.locator('.home-analysis-copy'), weekName);
  const calc = link(page.locator(width < 768 ? '.home-hero-text' : '.home-logging-copy'), calcName);
  assert.equal(await link(page.locator('main'), calcName).count(), 1);
  if (width < 768) assert.ok(await onScreen(calc));
  const resource = page.locator('#resources a[href$="/alcohol-unit-calculator/"]');
  assert.equal(await resource.getAttribute('href'), root + 'alcohol-unit-calculator/');
  Object.assign(row, await page.evaluate(() => {
    const box = e => {
      const { x, y, height, bottom, width } = e.getBoundingClientRect();
      return { x, y, height, bottom, width, visible: y >= 0 && bottom <= innerHeight };
    };
    return {
      hero: box(document.querySelector('#home')),
      first: box([...document.querySelectorAll('a[href$="/alcohol-unit-calculator/"]')].find(a => a.offsetWidth)),
      stores: [...document.querySelectorAll('a[href*="apps.apple.com"],a[href*="play.google.com"]')].map(e => [e.closest('section')?.className, e.href]),
      order: [...document.querySelectorAll('main section')].map(e => e.id),
    };
  }));
  assert.deepEqual(row.order, ['home', 'how-it-works', 'questions', 'why-mindrink', 'resources', 'download']);
  assert.equal(row.stores.length, 4);
  for (const id of ['home', 'download']) assert.equal(await page.locator('#' + id + ' .home-store-link').count(), 2);
  assert(row.first.y < await resource.evaluate(e => e.getBoundingClientRect().top + scrollY));
  await noClipping(page);
  await shot('initial');
  for (const [stage, anchor, dest] of [
    ['week', week, root + 'blog/why-weekly-drinking-patterns-matter.html#example-week'],
    ['log', calc, root + 'alcohol-unit-calculator/'],
  ]) {
    assert.equal(await anchor.count(), 1);
    assert.equal(await anchor.getAttribute('href'), dest);
    assert.equal(await anchor.getAttribute('target'), null);
    const placement = await anchor.evaluate(a => {
      const r = a.getBoundingClientRect();
      return { y: r.top + scrollY, height: r.height, intro: a.previousElementSibling.matches('.home-section-intro, .home-hero-facts'),
        decoration: getComputedStyle(a).textDecorationLine };
    });
    assert(placement.height >= 44 && placement.intro && placement.decoration === 'underline');
    await anchor.evaluate(e => window.scrollTo(0, e.parentElement.getBoundingClientRect().top + scrollY - 100));
    if (output) {
      await anchor.evaluate(a => Promise.all([...a.closest('.home-hero, .home-analysis-row, .home-logging-row').querySelectorAll('img')].map(img => img.decode())));
      await shot(stage);
    }
    await anchor.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await focusCheck(anchor);
    await anchor.evaluate(e => window.scrollTo(0, e.parentElement.getBoundingClientRect().top + scrollY - 100));
    await shot(stage + '-focus');
    if (width < 768) await anchor.tap();
    else await page.keyboard.press('Enter');
    await page.waitForURL(origin + dest);
    assert.equal(await page.locator('html').getAttribute('lang'), locale === 'pt' ? 'pt-BR' : locale);
    assert.equal(page.context().pages().length, 1);
    const clicks = captured.filter(e => e.event === 'internal_navigation_clicked'
      && e.properties.from_page_path === root && e.properties.to_page_path === dest.split('#')[0]);
    assert.equal(clicks.length, 1);
    assert.deepEqual(Object.keys(clicks[0].properties).sort(), ['$geoip_disable', 'distinct_id', 'from_page_path', 'locale', 'to_page_path']);
    assert.equal(clicks[0].properties.$geoip_disable, true);
    assert.equal(clicks[0].properties.locale, locale);
    if (stage === 'week') {
      await page.waitForFunction(() => {
        const heading = document.querySelector('h3#example-week:target');
        if (!heading) return false;
        const r = heading.getBoundingClientRect();
        return r.top >= document.querySelector('header').getBoundingClientRect().bottom && r.bottom <= innerHeight;
      });
      await page.evaluate(() => document.fonts.ready);
      assert.ok(await onScreen(page.locator('#example-week')));
    } else {
      assert.equal(await page.locator('#selected-grams').innerText(), ['de','es','fr','id','it','pt'].includes(locale) ? '19,7' : '19.7');
      assert.equal(await page.locator('#total-rows .total-row').count(), 0);
    }
    await shot(stage + '-destination');
    await page.goBack();
    assert.equal(page.url(), origin + root);
    await anchor.waitFor();
    row[stage] = placement;
  }
}

module.exports = async function checkJourneys({ check, setup, editions, origin, fieldWords }) {
  const results = [];
  if (output) mkdirSync(output, { recursive: true });
  for (const [width, height] of sizes) {
    for (const kind of ['calc', 'home']) for (const edition of editions) {
      if (kind === 'home' && edition === 'en-gb') continue;
      const locale = edition.split('-')[0];
      const id = [kind, edition, width].join('-');
      const row = { id, kind, code: edition, width, height };
      const path = prefix(edition) + (kind === 'calc' ? 'alcohol-unit-calculator/' : '');
      await check(id, async () => {
        const { context, page, captured } = await setup({ width, height }, undefined, 'reduce',
          { isMobile: width < 768, hasTouch: width < 768, deviceScaleFactor: 1 });
        const shot = async stage => {
          if (!output) return;
          await page.screenshot({ path: join(output, id + '-' + stage + '.png'), animations: 'disabled' });
        };
        try {
          await page.goto(origin + path);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForFunction(() => window.__events.some(e => e.event === 'site_page_viewed'));
          const run = kind === 'calc' ? drinks : home;
          await run({ page, width, edition, locale, row, shot, fieldWords, captured, origin });
          row.pass = true;
        } catch (error) {
          row.fail = error.message;
          await shot('failure');
          throw error;
        } finally {
          results.push(row);
          await context.close();
        }
      });
    }
    if (output) writeFileSync(join(output, 'results.json'), JSON.stringify({ cases: results }, null, 2));
    console.log('Drink totals and homepage links at ' + width + ': ' + results.filter(r => r.width === width && r.pass).length + '/17 passed');
  }
  const mobile = results.filter(r => r.kind === 'calc' && r.width < 768 && r.btn?.visible);
  console.log('Add fully visible on ' + mobile.length + '/36 mobile opening screens');
};
