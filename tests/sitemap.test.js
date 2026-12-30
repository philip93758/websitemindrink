import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  buildExpectedSitemap,
  SITEMAP_PATH,
  sitemapUrlToFile,
  sourcesForPage,
  significantPathsFromDiff,
} from '../scripts/update-sitemap-lastmod.js';


test('maps canonical sitemap URLs to local HTML files', () => {
  assert.equal(sitemapUrlToFile('https://mindrink.me/'), 'index.html');
  assert.equal(sitemapUrlToFile('https://mindrink.me/de/'), 'de/index.html');
  assert.equal(
    sitemapUrlToFile('https://mindrink.me/blog/best-alcohol-tracking-apps.html'),
    'blog/best-alcohol-tracking-apps.html',
  );
});

test('tracks shared calculator logic as a significant page dependency', () => {
  const sources = sourcesForPage('fr/alcohol-unit-calculator/index.html');

  assert.deepEqual(sources, [
    'fr/alcohol-unit-calculator/index.html',
    'scripts/alcohol-unit-calculator.js',
    'shared/alcohol/constants.js',
    'shared/alcohol/drinks.js',
    'shared/alcohol/formulas.js',
  ]);
});

test('only International tracks the optional tool and edition-specific help', () => {
  const page = 'alcohol-unit-calculator/index.html';
  for (const path of ['scripts/alcohol-calculator-agent.js', 'shared/alcohol/agent-contract.js']) {
    assert.ok(sourcesForPage(page).includes(path));
    assert.ok(!sourcesForPage('en-gb/' + page).includes(path));
  }
  const script = 'scripts/alcohol-unit-calculator.js';
  const diff = [
    `diff --git a/${script} b/${script}`,
    '-const message = partial ? copy.partial : issues[field]',
    '+const message = partial ? (input.dataset?.partialMessage || copy.partial) : issues[field]',
  ].join('\n');
  assert.deepEqual([...significantPathsFromDiff(diff)], []);
  assert.deepEqual([...significantPathsFromDiff(diff + '\n+renderResults();')], [script]);
});

test('keeps sitemap lastmod values synchronized with page sources', () => {
  const sitemapText = readFileSync(SITEMAP_PATH, 'utf8');
  const { changes, entries, output } = buildExpectedSitemap(sitemapText);

  assert.equal(entries.length, 253);
  assert.deepEqual(
    changes,
    [],
    'Run npm run sitemap:update before committing significant page changes',
  );
  assert.equal(output, sitemapText);
});

test('French question-mark spacing preserves lastmod without hiding editorial changes', () => {
  const file = 'fr/science/egypt-drinking-with-the-gods.html';
  const diff = [
    'diff --git a/' + file + ' b/' + file,
    '-<p>Le culte ?</p>',
    '+<p>Le culte\u202f?</p>',
  ].join('\n');
  assert.deepEqual([...significantPathsFromDiff(diff)], []);
  assert.deepEqual([...significantPathsFromDiff(diff.replace('+<p>Le', '+<p>Quel'))], [file]);
  assert.deepEqual([...significantPathsFromDiff(diff + '\n+<p>Suite.</p>')], [file]);
});

test('analytics loader cache changes alone are not significant sitemap modifications', () => {
  const diff = [
    'diff --git a/index.html b/index.html', '--- a/index.html', '+++ b/index.html', '@@ -1 +1 @@',
    '-    <script type="module" src="/scripts/analytics.js?v=old"></script>',
    '+    <script type="module" src="/scripts/analytics.js?v=new"></script>',
  ].join('\n');
  assert.deepEqual([...significantPathsFromDiff(diff)], []);
  assert.deepEqual([...significantPathsFromDiff(diff + '\n-<p>Old copy</p>\n+<p>New copy</p>')], ['index.html']);
  assert.deepEqual([...significantPathsFromDiff('diff --git a/scripts/alcohol-unit-calculator.js b/scripts/alcohol-unit-calculator.js\n+const changed = true;')], ['scripts/alcohol-unit-calculator.js']);
  const optionalImport = [
    'diff --git a/scripts/alcohol-unit-calculator.js b/scripts/alcohol-unit-calculator.js',
    "-  import('/scripts/analytics.js?v=old')",
    "+  import('/scripts/analytics.js?v=new')",
  ].join('\n');
  assert.deepEqual([...significantPathsFromDiff(optionalImport)], []);
  assert.deepEqual([...significantPathsFromDiff(optionalImport + '\n+  renderDraftResults(true);')], ['scripts/alcohol-unit-calculator.js']);
});

test('moving only the menu and footer scripts preserves lastmod without hiding page edits', () => {
  const diff = [
    'diff --git a/about.html b/about.html',
    '-<script defer>document.getElementById(\'current-year\').textContent = new Date().getFullYear();</script>',
    '-<!-- Mobile menu toggle -->',
    '-<script>',
    "-const toggle = document.querySelector('.menu-toggle');",
    '-</script>',
    '+<script type="module" src="/scripts/navigation.js?v=20261219"></script>',
  ].join('\n');
  assert.deepEqual([...significantPathsFromDiff(diff)], []);
  for (const edit of ['-<p>Text</p>', '+<a href="/science/">Science</a>', '-<script type="application/ld+json">{}</script>']) {
    assert.deepEqual([...significantPathsFromDiff(diff + '\n' + edit)], ['about.html']);
  }
  const compact = diff.replace('-<script defer>', '-</footer><script defer>')
    .replace('+<script type=', '+</footer><script type=');
  assert.deepEqual([...significantPathsFromDiff(compact)], []);
  assert.deepEqual([...significantPathsFromDiff(compact.replace('+</footer>', '+<p>Updated</p></footer>'))], ['about.html']);
});
