import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('..' + path, import.meta.url), 'utf8');
const links = html => [...html.matchAll(/<a href="([^"]+)"/g)].map(m => m[1]);

for (const locale of ['en', 'de', 'es', 'fr', 'id', 'it', 'ja', 'pt']) {
  const prefix = locale === 'en' ? '/' : '/' + locale + '/';
  test(locale + ': static guide disclosures match Discover and retain the next article', () => {
    const list = read(prefix + 'discover/index.html').match(/<ol class="discover-steps">([\s\S]*?)<\/ol>/)[1];
    const urls = links(list);
    const titles = [...list.matchAll(/class="discover-step-title">([^<]+)</g)].map(m => m[1]);
    assert.equal(new Set(urls).size, 9);
    for (const [i, url] of urls.entries()) {
      const main = read(url).match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
      const menu = main.match(/<details class="guide-menu">([\s\S]*?)<\/details>/)[1];
      assert.deepEqual(links(menu), urls);
      assert.deepEqual([...menu.matchAll(/<li><a [^>]+>([^<]+)<\/a>/g)].map(m => m[1]), titles);
      assert.equal(menu.match(/aria-current="page"/g).length, 1);
      assert.ok(menu.includes('href="' + url + '" aria-current="page"'));
      assert.ok(menu.includes(' ' + (i + 1) + ' / 9</summary>'));
      const article = main.split('</nav>')[1];
      if (i < 8) assert.ok(links(article).includes(urls[i + 1]));
      assert.notEqual(article.match(/<h1[^>]*>(.*?)<\/h1>/)[1], article.match(/<h2[^>]*>(.*?)<\/h2>/)[1]);
    }
  });

  test(locale + ': serving summary agrees with the four detailed examples', () => {
    const html = read(prefix + 'blog/what-counts-as-a-drink-alcohol-units.html');
    const summary = html.match(/<dl class="guide-servings">([\s\S]*?)<\/dl>/)[1];
    const method = html.match(/<details class="guide-method">([\s\S]*?)<\/details>/)[1];
    const rows = [...summary.matchAll(/<small>(\d+) mL · (\d+)%<\/small><\/dt><dd>≈ ([^<]+)<\/dd>/g)];
    const worked = method.split('<h3 ').slice(1);
    assert.equal(rows.length, 4);
    assert.equal(worked.length, 4);
    for (const [i, [, ml, strength, result]] of rows.entries()) {
      const value = worked[i].match(/<strong>(\d+[.,]\d)/)[1];
      assert.ok(worked[i].includes(ml) && worked[i].replace(/\s+%/g, '%').includes(strength + '%'));
      assert.ok(result.startsWith(value));
      const grams = Number(ml) * Number(strength) / 100 * 0.789;
      assert.equal(value.replace(',', '.'), (grams / (locale === 'it' ? 12 : 10)).toFixed(1));
    }
  });
}
