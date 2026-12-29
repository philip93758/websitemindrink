import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const locales = ['en', 'de', 'es', 'fr', 'id', 'it', 'ja', 'pt'];

test('calculator script protects the header logo and restores the serving-return note', () => {
  const js = read('scripts/alcohol-unit-calculator.js');
  assert.match(js, /\.logo-section a\[href\]/);
  assert.match(js, /restoreServingReturnNote/);
  assert.doesNotMatch(js, /guide-tab-note-quiet/);
  const css = read('styles.css');
  assert.match(css, /\.logo-section a \.guide-tab-note \{/);
  assert.doesNotMatch(css, /guide-tab-note-quiet/);
});

test('homepage skip link and reassurance dots stay readable', () => {
  const css = read('assets/homepage/homepage.css');
  assert.match(css, /home-skip-link:focus \{ top: 8px; left: max\(176px/);
  assert.match(css, /home-hero-facts li \{ flex: none; white-space: nowrap; \}/);
  assert.match(css, /home-hero-facts li \+ li::before \{ content: '\\00b7\\00a0'/);
  assert.match(read('assets/homepage/homepage-ja.css'), /home-hero-copy \{ line-break: strict; \}/);
  for (const locale of ['es', 'id', 'pt']) {
    const localeCss = read('assets/homepage/homepage-' + locale + '.css');
    assert.match(localeCss, /@media \(max-width: 259px\) \{\s*\.home-page \.home-hero-facts \{ gap: 6px 4px; \}\s*\.home-page \.home-hero-facts li \+ li::before \{ margin-right: 0; \}/);
  }
  for (const locale of locales) {
    const path = locale === 'en' ? 'index.html' : locale + '/index.html';
    const html = read(path);
    assert.match(html, /class="home-skip-link"/);
    assert.match(html, /class="home-hero-facts"/);
  }
});

test('calculator keeps the serving-guide return clear of the sticky header', () => {
  const js = read('scripts/alcohol-unit-calculator.js');
  assert.match(js, /focusAndReveal\(back, guide && !guide\.hidden \? guide : back\)/);
  assert.match(js, /function focusAndReveal\(target, section = target, block = 'start'\)[^]*?section\.scrollIntoView\(\{ block, behavior: 'instant' \}\)/);
  assert.match(read('assets/serving-examples.css'), /serving-return \{ justify-self: start; gap: 5px; scroll-margin-top: 96px; \}/);
});

for (const locale of locales) {
  test(locale + ': Egypt shows the next episode beside the title', () => {
    const prefix = locale === 'en' ? '' : locale + '/';
    const html = read(prefix + 'science/egypt-drinking-with-the-gods.html');
    const title = html.indexOf('<h1 class="history-title">');
    const near = html.indexOf('history-near-title-next');
    const meta = html.indexOf('history-meta');
    assert.ok(title >= 0 && near > title && meta > near);
    assert.match(
      html,
      new RegExp(
        'href="/' + prefix + 'science/greece-wine-and-the-human-mind.html" rel="next"',
      ),
    );
    assert.equal((html.match(/rel="next"/g) || []).length, 2);
  });
}
