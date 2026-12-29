import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { calculateDrinkResult } from '../shared/alcohol/formulas.js';
import { exampleRows } from './fixtures/calculator-examples.js';

const editions = JSON.parse(readFileSync(new URL('./fixtures/calculator-examples.json', import.meta.url)));
for (const [lang, expected] of Object.entries(editions)) {
  test(lang + ': static examples retain every localized serving, result and unit', () => {
    const html = readFileSync(new URL('../' + expected.path, import.meta.url), 'utf8');
    const rows = exampleRows(html);
    assert.equal(rows.length, expected.rows.length);
    assert.deepEqual(
      [...html.matchAll(/<th scope="col" role="columnheader">([^<]+)<\/th>/g)].slice(1).map((m) => m[1]),
      expected.headers,
    );
    const types = [
      ...html.matchAll(/<tr role="row" data-type="([^"]+)" data-ml="([^"]+)" data-abv="([^"]+)"/g),
    ];
    for (const [i, [name, ml, strength, type, ...answers]] of expected.rows.entries()) {
      assert.deepEqual(types[i].slice(1), [type, ml, strength.slice(0, -1)]);
      const display = expected.displayVolumes?.[i] || ml + ' mL';
      assert.deepEqual(rows[i], [name, display, strength, ...answers]);
      const r = calculateDrinkResult(
        { volumeMl: Number(ml), abvPercent: parseFloat(strength), quantity: 1 },
        lang === 'it' ? 12 : 10,
      );
      const pair = lang.startsWith('en')
        ? [r.ukUnits, r.globalStandardDrinks]
        : [r.globalStandardDrinks, lang === 'it' ? r.referenceUnits : r.ukUnits];
      assert.deepEqual(
        answers.map((x) => parseFloat(x.replace(',', '.'))),
        [...pair, r.usStandardDrinks, r.alcoholGrams],
      );
    }
  });
}
