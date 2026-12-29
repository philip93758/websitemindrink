import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { panel, editions } from '../tools/more-serving-sizes.mjs';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const expected = JSON.parse(read('tests/fixtures/more-serving-sizes.json'));
const pages = JSON.parse(read('tests/fixtures/calculator-examples.json'));

// Check each amount independently. A rounded pour cannot give the bottle total.
const bottleAndPour = {
  en: ['700 mL', '40%', '22.1 units', '25 mL', '0.8 units'],
  'en-gb': ['40%', '700 mL', '28 UK units', '25 mL', '1 UK unit'],
  de: ['40 %', '700 mL', '22,1 Einheiten', '20 mL', '0,6 Einheiten'],
  es: ['750 mL', '13 %', '7,7 unidades', '125 mL', '1,3 unidades'],
  fr: ['750 mL', '13 %', '7,7 unités', '125 mL', '1,3'],
  id: ['700 mL', '40%', '22,1 unit', '30 mL', '0,9 unit'],
  it: ['750 mL', '13%', '6,4 unità alcoliche (UA) da 12 g', '125 mL', '1,1'],
  ja: ['15%', '720 mL', '85.2 g（約8.5ドリンク）', '90 mL', '10.7 g（約1.1ドリンク）'],
  pt: ['750 mL', '13%', '7,7 doses-padrão', '125 mL', '1,3 doses-padrão'],
};

for (const lang of editions)
  test(lang + ' extra servings match the guide and the independent display fixtures', () => {
    const html = read(pages[lang].path);
    const prefix = lang.startsWith('en') ? '' : lang + '/';
    const guide = read(prefix + 'alcohol-units.html');
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(html.match(/class="more-servings"/g).length, 1);
    const [, block] = html.match(
      /<div class="drink-examples">[\s\S]*?<\/div>\s*(<details class="more-servings">[\s\S]*?<\/details>)/,
    );
    assert.equal(block, panel(lang, html).trim());
    const [, comparison] = block.match(
      /<\/table>\s*<p class="bottle-and-pour">([^<]+)<\/p>\s*<a href=/,
    );
    let offset = 0;
    for (const phrase of bottleAndPour[lang]) {
      const start = comparison.indexOf(phrase, offset);
      assert.ok(start >= 0, `Missing or misplaced ${phrase} in ${lang}`);
      offset = start + phrase.length;
    }
    if (lang === 'ja') assert.match(html, /<\/details>\s*<p>表は/);
    const { headers, rows } = expected[lang];
    assert.equal(rows.length, lang === 'ja' ? 2 : 4);
    const [, label, count] = block.match(/<summary>([^<]+) <span>(\d+)<\/span><\/summary>/);
    assert.equal(Number(count), rows.length);
    assert.ok(block.includes('<table aria-label="' + label + '">'));
    assert.deepEqual(
      [...block.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map((m) => m[1]),
      headers,
    );
    const contents = [
      ...block.matchAll(/<th scope="row">([^<]+) <span>([^<]+)<\/span><\/th><td>(.*?)<\/td>/g),
    ];
    assert.deepEqual(
      contents.map(([, name, size, value]) => [name, size, value.replace('<br>', ' / ')]),
      rows.map((r) => r.slice(0, 3)),
    );
    for (const [name, size, , id] of rows) {
      const source = guide.split('<tr>').find((s) => s.includes('id="' + id + '"'));
      assert.ok(source?.startsWith('<th scope="row">' + name + ' <span>' + size + '</span>'));
    }
    assert.equal(block.match(/<a /g).length, 1);
    assert.ok(
      block.includes(
        'href="/' + prefix + 'alcohol-units.html#drink-examples" target="_blank" rel="noopener"',
      ),
    );
    assert.doesNotMatch(block, /<button|<input|<script| id=/);
    if (lang === 'en-gb') {
      assert.match(block, /330 ml bottle · 5%<\/span><\/th><td>1\.7<\/td>/);
      assert.match(block, /750 ml bottle · 13%<\/span><\/th><td>9\.8<\/td>/);
      assert.ok(block.includes('The guide uses 10 g units. Adjust opens the International calculator.'));
    }
  });
