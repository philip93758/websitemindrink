import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { comparison, file, languages } from '../tools/serving-comparisons.mjs';

for (const lang of languages) {
  test(lang + ': country comparison is static and uses the same serving for every measure', () => {
    const html = readFileSync(file(lang), 'utf8').replace(/\r\n/g, '\n');
    const block = comparison(lang);
    assert.ok(html.includes(block.replaceAll('\n', '\n                    ')));
    assert.equal(html.match(/id="unit-definitions"/g).length, 1);
    assert.equal(block.match(/<th scope="col">/g).length, 3);
    assert.equal(block.match(/<th scope="row"><a href=/g).length, 3);
    assert.match(block, /<table aria-labelledby="unit-definitions">/);
    assert.doesNotMatch(block, /<details|\bhidden\b(?!="true")/);
    const [, ml, strength] = block.match(/<span>(\d+) mL · (\d+)\s?%/);
    // Round the final ratios only, including 1.65 UK units for 330 mL at 5%.
    const pure = Number(ml) * Number(strength) / 100;
    const grams = pure * 0.789;
    const format = value => (Math.round(value * 10) / 10).toFixed(1)
      .replace('.', ['en', 'ja'].includes(lang) ? '.' : ',');
    const values = [...block.matchAll(/<td>([^<]+)<\/td>/g)].map(m => m[1]);
    assert.deepEqual(values, ['10 mL', format(pure / 10), '10 g', format(grams / 10), '14 g', format(grams / 14)]);
    assert.ok(block.includes(format(grams) + ' g'));
    if (lang === 'it') assert.ok(block.includes(format(grams / 12) + ' UA'));
  });
}
