import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';
import { ROOT } from '../tools/check-site-seo.js';

const pages = [];
const walk = directory => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.html')) pages.push(full);
  }
};
walk(join(ROOT, 'pt'));

test('Portuguese pages use pt-BR language tags and pt_BR Open Graph locale', () => {
  assert.equal(pages.length, 31);
  for (const file of pages) {
    const html = readFileSync(file, 'utf8');
    const path = relative(ROOT, file).replaceAll('\\', '/');
    assert.match(html, /<html lang="pt-BR"(?:\s[^>]*)?>/, path);
    assert.match(html, /<meta property="og:locale" content="pt_BR">/, path);
    assert.doesNotMatch(html, /pt_PT/, path);
    if (path === 'pt/alcohol-unit-calculator/index.html') assert.match(html, /hreflang="pt"/, path);
    else assert.doesNotMatch(html, /hreflang="pt"/, path);
    assert.match(html, /hreflang="pt-BR"/, path);
    for (const match of html.matchAll(/"inLanguage"\s*:\s*"([^"]+)"/g)) {
      assert.equal(match[1], 'pt-BR', path);
    }
  }
});
