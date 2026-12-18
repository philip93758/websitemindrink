import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildArticleOverlay } from '../tools/history-article-preview.mjs';
import { chinaSlug } from '../tools/history-china-preview.mjs';
import { japanFigures, japanSlug, loadJapan, parseJapan } from '../tools/history-japan-preview.mjs';

const caption = key => `*A *detail* from the collection. [Record](${japanFigures[key].record}).*`;
const references = Array.from({ length: 15 }, (_, i) =>
  `[${i + 1}] Source [text](https://example.org/${i + 1}) and [page](https://example.org/book_(a)#page=${i + 1}).`);
const sample = [
  '# Example & title', 'Opening.[1]', caption('senju'), 'After the image.[2]',
  '## Part one', '<!-- section:feast -->', '### First', 'Example.[3][4][5]', '### Second',
  caption('white-sake'), '### Third', 'Another paragraph.[6]',
  '## Part two', '### First', '> Quoted verse.[7]', '### Second', 'Text.[8][9]', '### Third', 'Text.[10]',
  '## Part three', '### First', caption('sake-feast'), '### Second', 'Text.[11][12]', '### Third', 'Text.[13][14]',
  '## Closing', 'Last line.[15]', '## Sources', ...references,
  '[Extra](https://example.org/a) and [more](https://example.org/b).',
].join('\n\n');

test('Japan preserves captions, grouped citations, the quotation and the entire closing section', () => {
  const article = parseJapan(sample.replaceAll('\n', '\r\n'), 'en');
  assert.equal(article.intro[1].key, 'senju');
  assert.equal(article.intro[2].text, 'After the image.[2]');
  assert.equal(article.sections[0].blocks[3].key, 'white-sake');
  assert.equal(article.sections[2].blocks[1].key, 'sake-feast');
  assert.deepEqual(article.sections[1].blocks[1], { type: 'quote', text: 'Quoted verse.[7]' });
  assert.equal(article.sections.at(-1).blocks[0].text, 'Last line.[15]');
  assert.equal(article.refs.length, 15);
  assert.match(article.refs.at(-1), /example\.org\/b/);
});

test('Japan rejects missing or misplaced records, leaked notes, lost links and broken structure', () => {
  for (const [from, to] of [
    [caption('white-sake'), caption('senju')], ['<!-- section:feast -->', '<!-- draft -->'],
    ['### Second', 'Second'], ['> Quoted verse.', 'Quoted verse.'], ['[15] Source', '[14] Source'],
    ['[Extra](https://example.org/a)', 'Extra'],
  ]) assert.throws(() => parseJapan(sample.replace(from, to), 'en'));
});

test('Japan validates the local preview manifest and source hashes before reading draft content', t => {
  const dir = mkdtempSync(join(tmpdir(), 'japan-preview-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const manifest = {
    publication_authorized: false, status: 'LOCAL_PREVIEW_HUMAN_APPROVAL_PENDING',
    schema_version: 1, episode: '1.7', english_reference_language: 'en', reference_count_per_article: 15,
    articles: Array(8).fill({ language: 'en', locale: 'en', edition: 'V3', file: 'sample.md', sha256: '0'.repeat(64) }),
  };
  writeFileSync(join(dir, 'sample.md'), sample);
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  assert.throws(() => loadJapan(dir), /hash mismatch/);
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ ...manifest, publication_authorized: true }));
  assert.throws(() => loadJapan(dir), /local-only/);
});

test('Japan overlay links the Season card, article and previous episode without a publication date', () => {
  const previous = {
    drafts: { en: { title: 'Previous' } },
    pages: new Map([['/science/' + chinaSlug, '<nav class="history-series-navigation" aria-label="Series"><a href="/science/">Science</a></nav>']]),
  };
  const pages = buildArticleOverlay({
    drafts: { en: parseJapan(sample, 'en') }, episode: '1.7', slug: japanSlug, previousSlug: chinaSlug, previous,
    figureHtml: ({ key }) => `<figure data-illustration="${key}"></figure>`,
  });
  const html = pages.get('/science/' + japanSlug);
  assert.match(html, /<blockquote><p>Quoted verse\.<a class="citation" href="#ref-7"/);
  assert.match(html, /\[3\]<\/a><a [^>]+>\[4\]<\/a><a [^>]+>\[5\]<\/a>/);
  assert.match(html, /href="https:\/\/example\.org\/book_\(a\)#page=15"/);
  assert.equal(html.match(/<li id="ref-\d+">/g).length, 15);
  assert.equal(html.match(/<figure /g).length, 3);
  assert.ok(html.includes(`href="/science/${chinaSlug}" rel="prev"`));
  assert.ok(pages.get('/science/' + chinaSlug).includes(`href="/science/${japanSlug}" rel="next"`));
  assert.match(pages.get('/science/'), /data-status="preview">\s*<div>\s*<p class="science-card-label">Episode 1\.7<\/p>\s*<h3>Example &amp; title<\/h3>/);
  assert.doesNotMatch(html, /datePublished|dateModified|section:feast/);
});
