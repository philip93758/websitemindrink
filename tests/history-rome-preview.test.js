import assert from 'node:assert/strict';
import test from 'node:test';
import { parseRome } from '../tools/history-rome-preview.mjs';
import { episode13Inline } from '../scripts/sync-history-episode13-content.js';

const sources = Array.from({ length: 10 }, (_, i) => `${i + 1}. Entry ${i + 1}`).join('\n');
const sample = `# Rome

Opening.

## Harvest
<!-- section:harvest -->

Drinks [2,7].

## Morning

Advice [6].

## Guest

“The closing quote.” [10]

## Sources

${sources}
`;

test('Rome parser preserves the three sections, closing quote and reference sequence', () => {
  const parsed = parseRome(sample, 'en');
  assert.deepEqual(parsed.body.map(section => section.heading), ['Harvest', 'Morning', 'Guest']);
  assert.deepEqual(parsed.body[0].paragraphs, ['Drinks [2,7].']);
  assert.deepEqual(parsed.body.at(-1).paragraphs, ['“The closing quote.” [10]']);
  assert.equal(parsed.refs.length, 10);
  assert.throws(() => parseRome(sample.replace('2. Entry', '3. Entry'), 'en'), /reference/i);
});

test('Grouped citations link each number while keeping the original punctuation', () => {
  const html = episode13Inline('Wine [2, 7] and oysters [10].', 'fr');
  assert.deepEqual([...html.matchAll(/href="#ref-(\d+)"/g)].map(match => match[1]), ['2', '7', '10']);
  assert.equal(html.replace(/<[^>]+>/g, ''), 'Wine [2, 7] and oysters [10].');
  assert.ok(html.includes('aria-label="Référence 7"'));
  const referenceLink = '[Excerpt](https://example.com/archive_(scan).pdf#page=11)';
  assert.match(episode13Inline(referenceLink, 'en', false), /archive_\(scan\)\.pdf#page=11"/);
});
