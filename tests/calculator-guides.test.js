import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createAnalyticsController, sanitizePosthogEvent } from '../scripts/analytics-core.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const locales = ['en', 'de', 'fr', 'es', 'pt', 'id', 'it', 'ja'];

for (const locale of [...locales, 'en-gb']) {
  const prefix = locale.startsWith('en') ? '/' : `/${locale}/`;
  test(locale + ': the volume hint is localized and present without JavaScript', () => {
    const html = read((locale === 'en' ? '' : locale + '/') + 'alcohol-unit-calculator/index.html');
    assert.match(html, /<input [^>]*id="selected-volume"[^>]*aria-describedby="volume-hint"/);
    const hints = [...html.matchAll(/<div [^>]*id="volume-hint">([^]*?)<\/div>/g)];
    assert.equal(hints.length, 1);
    const cl = ['fr', 'es', 'it', 'pt'].includes(locale) ? 75 : 70;
    const half = ['en', 'en-gb', 'ja'].includes(locale) ? '0.5' : '0,5';
    const text = hints[0][1].replace(/<[^>]+>/g, '').trim().replace(/\s+/g, ' ');
    assert.equal(text, cl + ' cL = ' + cl * 10 + ' mL · ' + half + ' L = 500 mL');
    assert.ok(hints[0].index > html.indexOf('id="selected-quantity"'));
    assert.ok(hints[0].index < html.indexOf('id="selected-calculator-status"'));
  });

  test(`${locale}: guides stay beside the matching results and link to local articles`, () => {
    const calculator = locale === 'en-gb' ? 'en-gb/' : prefix.slice(1);
    const html = read(calculator + 'alcohol-unit-calculator/index.html');
    const unit = html.indexOf('data-calculator-guide="drink_units"');
    const weekly = html.indexOf('data-calculator-guide="weekly_patterns"');
    const order = ['id="selected-calories"', 'id="total-add-row"', 'id="total-totals"', 'id="edit-drink"',
      'id="total-rows"', 'id="total-grams"', 'id="total-equivalent-container"'].map(marker => html.indexOf(marker));
    order.push(weekly, html.indexOf('id="equivalent-container"'), unit, html.indexOf('</section>', html.indexOf('id="calculator"')));
    assert.ok(order.every((pos, i) => pos > (i ? order[i - 1] : 0)), 'Saved and single-drink guides must follow their results');
    for (const [guide, slug] of [['drink_units', 'what-counts-as-a-drink-alcohol-units'], ['weekly_patterns', 'why-weekly-drinking-patterns-matter']]) {
      assert.equal(html.split(`data-calculator-guide="${guide}"`).length - 1, 1);
      const target = guide === 'weekly_patterns' ? '#example-week' : '';
      assert.ok(html.includes(`href="${prefix}blog/${slug}.html${target}" data-calculator-guide="${guide}"`));
    }
    const guide = read(prefix.slice(1) + 'blog/what-counts-as-a-drink-alcohol-units.html');
    const links = guide.match(/<\/dl>\s*<p class="guide-links">([\s\S]*?)<\/p>/)[1];
    assert.deepEqual([...links.matchAll(/href="([^"]+)"/g)].map(m => m[1]),
      [`${prefix}alcohol-unit-calculator/`, `${prefix}alcohol-units.html`]);
    const answer = read(prefix.slice(1) + 'alcohol-units.html').match(/<main>[\s\S]*?<\/main>/)[0];
    assert.ok(answer.includes(`href="${prefix}blog/what-counts-as-a-drink-alcohol-units.html"`));
  });
}

function fixture(pathname = '/de/alcohol-unit-calculator/', privacySignal = false) {
  const events = [];
  const controller = createAnalyticsController({
    privacySignal,
    getContext: () => ({ locale: 'de', pathname }),
    loadConfig: async () => ({ publicToken: 'phc_test', apiHost: 'https://eu.i.posthog.com' }),
    loadPosthog: async () => ({ init() {}, capture: (event, properties) => events.push({ event, properties }) }),
  });
  return { controller, events };
}

test('guide exposures deduplicate independently and preserve the minimal payload', async () => {
  const { controller, events } = fixture('/de/alcohol-unit-calculator/?private=value#total');
  assert.equal(controller.calculatorGuideViewed('drink_units'), true);
  assert.equal(controller.calculatorGuideViewed('drink_units'), false);
  assert.equal(controller.calculatorGuideViewed('weekly_patterns'), true);
  assert.equal(controller.calculatorGuideViewed('private text'), false);
  await controller.ready();
  assert.deepEqual(events, ['drink_units', 'weekly_patterns'].map(guide => ({
    event: 'calculator_guide_viewed',
    properties: { locale: 'de', page_path: '/de/alcohol-unit-calculator/', calculator_type: 'alcohol_unit', guide, $geoip_disable: true },
  })));
  await controller.setOptOut(true);
  assert.equal(controller.calculatorGuideViewed('weekly_patterns'), false);
});

test('guide exposure stays disabled outside calculators and under privacy signals', async () => {
  for (const [path, blocked] of [['/de/', false], ['/de/alcohol-unit-calculator/', true]]) {
    const { controller, events } = fixture(path, blocked);
    assert.equal(controller.calculatorGuideViewed('drink_units'), false);
    await controller.ready();
    assert.deepEqual(events, []);
  }
});

test('guide properties accept fixed names only and cannot leak into other events', () => {
  assert.equal(sanitizePosthogEvent({ event: 'calculator_guide_viewed', properties: { guide: 'private free text' } }), null);
  assert.equal(sanitizePosthogEvent({ event: 'calculator_guide_viewed', properties: {} }), null);
  const event = sanitizePosthogEvent({ event: 'calculator_guide_viewed', properties: {
    guide: 'drink_units', locale: 'de', $current_url: 'https://example.org/private', volume: 500, result: 19.7,
  } });
  assert.deepEqual(event.properties, { guide: 'drink_units', locale: 'de' });
  assert.deepEqual(sanitizePosthogEvent({ event: 'calculator_started', properties: { guide: 'drink_units' } }).properties, {});
});
