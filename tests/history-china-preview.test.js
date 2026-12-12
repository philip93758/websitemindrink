import assert from 'node:assert/strict';
import test from 'node:test';
import { parseChina, chinaSlug } from '../tools/history-china-preview.mjs';
import { renderHistoryPreview } from '../tools/history-rome-preview.mjs';
import { readFileSync } from 'node:fs';

const refs = Array.from({ length: 11 }, (_, i) => `[${i + 1}] Entry ${i + 1}`).join('\n\n');
const sample = `# Episode title

Opening [1].

*Caption [Record](https://commons.example/Dahuting_tomb_banquet_scene,_mural_detail,_Eastern_Han_Dynasty.jpg).*

## First section
<!-- section:why-pour -->

### First subsection
The bronze [2, 3].

*Caption with *zun*. [Object](https://digitalarchive.npm.gov.tw/Collection/Detail/304?dep=U).*

### Second subsection

The relief [4][5].

*Credit [Photo](https://commons.example/DSC04782.jpg).*

## Second section

Another paragraph.

## Third section

More text.

## Closing section

Kong Rong's closing passage.[10]

## Sources

${refs}
`;

test('China preserves caption order, nested headings, citations and closing passage', () => {
  const parsed = parseChina(sample.replaceAll('\n', '\r\n'), 'en');
  assert.equal(parsed.title, 'Episode title');
  assert.deepEqual(parsed.sections[0].blocks.map(({ type }) => type), ['heading', 'paragraph', 'figure', 'heading', 'paragraph', 'figure']);
  assert.equal(parsed.intro.at(-1).key, 'dahuting-banquet');
  assert.equal(parsed.sections[0].blocks[1].text, 'The bronze [2, 3].');
  assert.match(parsed.sections[0].blocks[2].text, /with \*zun\*/);
  assert.equal(parsed.sections.at(-1).blocks.at(-1).text, "Kong Rong's closing passage.[10]");
  assert.equal(parsed.referencesHeading, 'Sources');
  assert.deepEqual(parsed.refs, Array.from({ length: 11 }, (_, i) => `Entry ${i + 1}`));
});

test('China rejects lost captions, internal comments, missing closing citation and misnumbered sources', () => {
  assert.throws(() => parseChina(sample.replace('DSC04782.jpg', 'unrelated.jpg'), 'en'), /figures/);
  assert.throws(() => parseChina(sample.replace('<!-- section:why-pour -->', '<!-- Editorial note -->'), 'en'), /structure/);
  assert.throws(() => parseChina(sample.replace('passage.[10]', 'passage.'), 'en'), /closing passage/);
  assert.throws(() => parseChina(sample.replace('[4] Entry', '[5] Entry'), 'en'), /Unordered China reference 4/);
});

test('History preview replaces route, episode number and previous episode without assigning a publication date', () => {
  const template = readFileSync(new URL('../ja/science/greece-wine-and-the-human-mind.html', import.meta.url), 'utf8');
  const html = renderHistoryPreview(template, {
    title: 'Preview title', description: 'Preview description', introHtml: '<p>Opening.</p>', copy: '<p>Body.</p>',
    slug: chinaSlug, episode: '1.6', previousHref: '/ja/science/rome-and-the-wine-on-the-table.html', previousTitle: 'Rome title',
  });
  assert.match(html, /第1\.6話/);
  assert.ok(html.includes(`href="https://mindrink.me/ja/science/${chinaSlug}"`));
  assert.ok(html.includes(`href="/ja/science/${chinaSlug}" class="language-option is-active"`));
  assert.match(html, /href="\/ja\/science\/rome-and-the-wine-on-the-table\.html" rel="prev"/);
  assert.ok(!html.includes('datePublished'));
});
