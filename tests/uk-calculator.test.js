import { exampleRows } from './fixtures/calculator-examples.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { calculateDrinkResult } from '../shared/alcohol/formulas.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const international = '/alcohol-unit-calculator/';
const uk = '/en-gb' + international;
const page = path => read(path.slice(1) + 'index.html');
const locales = ['en', 'fr', 'de', 'es', 'pt', 'it', 'id', 'ja'];

test('English switches describe their reset behavior in the initial HTML', () => {
  for (const path of [international, uk]) {
    const nav = page(path).match(/<nav class="calculator-version"[^]*?<\/nav>/)[0];
    assert.match(nav, /<small id="calculator-version-note">Switching versions starts a new calculation\.<\/small>/);
    assert.match(nav, /<a [^>]*aria-describedby="calculator-version-note"/);
    assert.equal(nav.match(/aria-current=/g).length, 1);
  }
});

test('English editions share controls, sections, guide links and the English app invitation', () => {
  const original = page(international);
  const regional = page(uk);
  for (const pattern of [/<section\b[^>]*>/g, /href="[^"]+" data-calculator-guide="[^"]+"/g]) {
    assert.deepEqual(regional.match(pattern), original.match(pattern));
  }
  // The result cards deliberately put different measures first.
  assert.equal((original.match(/id="example-en-/g) || []).length, 5);
  assert.doesNotMatch(regional, /id="example-/);
  assert.equal((original.match(/id="compare-en-/g) || []).length, 2);
  assert.doesNotMatch(regional, /id="compare-/);
  const ids = html => html.match(/\bid="(?!(?:example|compare)-en-)[^"]+"/g).sort();
  assert.deepEqual(ids(regional), ids(original));
  assert.equal(regional.match(/<section class="answer-cta">[\s\S]*?<\/section>/)[0],
    original.match(/<section class="answer-cta">[\s\S]*?<\/section>/)[0]);
  assert.match(regional, /href="https:\/\/www\.nhs\.uk\/[^"]+"[^>]*>NHS guide to alcohol units/);
  for (const prefix of ['selected', 'total']) {
    assert.ok(regional.indexOf(`id="${prefix}-uk-units"`) < regional.indexOf(`id="${prefix}-global"`));
  }
});

test('UK examples show the shared engine results in every table column', () => {
  const rows = exampleRows(page(uk));
  assert.deepEqual(rows.map(cells => cells.slice(0, 4)), [
    ['Pint of beer', '568 mL', '4.5%', '2.6'],
    ['Glass of wine', '175 mL', '12%', '2.1'],
    ['Single spirit measure', '25 mL', '40%', '1.0'],
  ]);
  for (const [, volume, strength, units, global, us, grams] of rows) {
    const result = calculateDrinkResult({ volumeMl: parseFloat(volume), abvPercent: parseFloat(strength), quantity: 1 });
    assert.deepEqual([units, global, us, grams], [
      result.ukUnits.toFixed(1), result.globalStandardDrinks.toFixed(1),
      result.usStandardDrinks.toFixed(1), result.alcoholGrams.toFixed(1) + ' g',
    ]);
  }
});

test('UK FAQ structured data matches the visible questions and answers in order', () => {
  const html = page(uk);
  const visible = [...html.matchAll(/class="faq-item">\s*<h3>([^<]*)<\/h3>\s*<p>([^<]*)<\/p>/g)].map(m => [m[1], m[2]]);
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(schema['@type'], 'FAQPage');
  assert.equal(visible.length, 7);
  assert.deepEqual(schema.mainEntity.map(q => [q.name, q.acceptedAnswer.text]), visible);
});

test('UK language menu says other languages open the International calculator', () => {
  const html = page(uk);
  const navigation = html.match(/<div class="language-menu">([\s\S]*?)<\/div>/)[1];
  assert.match(navigation, /<p class="language-edition-note">Other languages open the International calculator\.<\/p>/);
  assert.doesNotMatch(navigation, /\sid="/);
  assert.doesNotMatch(page(international), /Other languages open the International calculator/);
});

test('regional edition stays separate from the language menu and general English links', () => {
  for (const path of [international, uk, ...locales.slice(1).map(lang => '/' + lang + international)]) {
    const html = page(path);
    const navigation = html.match(/<div class="language-menu">([\s\S]*?)<\/div>/)[1];
    const destinations = [...navigation.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(destinations.sort(), locales.map(lang =>
      lang === 'en' ? (path === uk ? uk : international) : '/' + lang + international).sort());
    assert.ok(html.includes('hreflang="en-GB" href="https://mindrink.me' + uk + '"'));
    for (const lang of ['en', 'x-default']) {
      assert.ok(html.includes('hreflang="' + lang + '" href="https://mindrink.me' + international + '"'));
    }
  }
  for (const file of ['index.html', 'discover/index.html', 'faq.html', 'alcohol-units.html',
    'blog/what-counts-as-a-drink-alcohol-units.html']) {
    const html = read(file);
    assert.ok(html.includes('href="' + international + '"'), file);
    assert.ok(!html.includes('href="' + uk + '"'), file);
  }
});
