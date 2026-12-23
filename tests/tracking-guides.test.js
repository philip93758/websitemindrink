import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const comparisonPath = 'blog/best-alcohol-tracking-apps.html';
const weekPath = 'blog/why-weekly-drinking-patterns-matter.html';
const comparison = html => html.match(/<dl class="tracker-comparison">([\s\S]*?)<\/dl>/)?.[1];
const links = html => [...html.matchAll(/<a href="([^"]+)"/g)].map(match => match[1]);
const panel = html => html.match(/<details class="app-sources">([\s\S]*?)<\/details>/)[1];
const sources = links(panel(read(comparisonPath))).filter(href => href.startsWith('https://'));

for (const locale of ['en', 'fr', 'de', 'es', 'pt', 'it', 'ja', 'id']) {
  test(locale + ': the sourced app comparison opens its own illustrated example week', () => {
    const prefix = locale === 'en' ? '' : locale + '/';
    const list = comparison(read(prefix + comparisonPath));
    assert.ok(list, 'comparison list');
    assert.deepEqual([...list.matchAll(/<dt><a [^>]+>([^<]+)<\/a> <span>/g)].map(match => match[1]),
      ['DrinkControl', 'Reframe', 'Try Dry', 'Mindrink']);
    const destinations = links(panel(read(prefix + comparisonPath)));
    assert.equal(destinations.length, 11);
    assert.equal(sources.length, 10);
    assert.deepEqual(destinations.filter(href => href.startsWith('https://')), sources);
    assert.deepEqual(destinations.filter(href => href.startsWith('/')), ['/' + prefix + weekPath + '#example-week']);

    const week = read(prefix + weekPath);
    assert.equal(week.match(/id="example-week"/g)?.length, 1);
    const example = week.match(/<section class="diary-example" aria-labelledby="example-week">([\s\S]*?)<\/section>/)?.[1];
    assert.ok(example, 'example section');
    assert.match(example, /<h3[^>]*id="example-week"[^>]*>[^<]+<\/h3>/);
    assert.match(example, /<img[^>]+src="\/assets\/blog\/mindrink-example-week\.png"[^>]+alt="[^"]+"/);
    assert.match(example, /<figcaption>[\s\S]+?<\/figcaption>/);
    const days = [...example.matchAll(/<dt>([^<]+)<\/dt><dd>([^<]+)<\/dd>/g)];
    assert.deepEqual(days.map(day => day[1].normalize('NFKC').match(/\d+/)?.[0]),
      ['23', '24', '25', '26', '27', '28', '29']);
    assert.match(days[1][2].normalize('NFKC'), /2/);
    assert.match(days[4][2].normalize('NFKC'), /4/);
  });
}
