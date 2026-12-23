import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

for (const locale of ['en', 'fr', 'de', 'es', 'pt', 'it', 'id', 'ja']) {
  test(`${locale}: dry-day and drink-logging guides link once to the localized example week`, () => {
    const prefix = locale === 'en' ? '' : `${locale}/`;
    const week = `${prefix}blog/why-weekly-drinking-patterns-matter.html`;
    const destination = `/${week}#example-week`;
    for (const slug of ['dry-day.html', 'blog/how-to-track-alcohol-consumption-without-rules.html']) {
      const main = read(prefix + slug).match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
      const examples = [...main.matchAll(/<a href="([^"]+#example-week)"[^>]*>([^<]+)<\/a>/g)];
      assert.equal(examples.length, 1, slug);
      assert.equal(examples[0][1], destination, slug);
      assert.ok(examples[0][2].trim(), slug);
    }

    const dryDay = `${prefix}dry-day.html`;
    const summaryLink = locale === 'en' ? 'marked alcohol-free'
      : locale === 'fr' ? 'marqués sans alcool'
      : locale === 'de' ? 'als alkoholfrei markiert'
      : locale === 'es' ? 'marcados sin alcohol'
      : locale === 'pt' ? 'marcados sem álcool'
      : locale === 'id' ? 'ditandai tanpa alkohol'
      : locale === 'it' ? 'segnati come senza alcol'
      : '「飲酒なし」と記録した';
    const target = read(week);
    assert.match(target, new RegExp(`<figcaption>[\\s\\S]*<a href="/${dryDay}">${summaryLink}</a>[\\s\\S]*</figcaption>`));
    assert.equal([...target.matchAll(/\bid="example-week"/g)].length, 1);
    const example = target.match(/<section class="diary-example" aria-labelledby="example-week">([\s\S]*?)<\/section>/)[1];
    assert.match(example, /<h3[^>]*id="example-week"/);
    assert.match(example, /<figure>\s*<figcaption>[^]*?<\/figcaption>\s*<div class="diary-example-layout">\s*<div>\s*<h4>[^<]+<\/h4>\s*<dl class="diary-days">[^]*?<\/dl>\s*<\/div>\s*<img /);
    const days = [...example.matchAll(/<div><dt>[^<]+<\/dt><dd>([^<]+)<\/dd><\/div>/g)].map(m => m[1]);
    assert.equal(days.length, 7);
    assert.deepEqual(days, [days[0], days[1], days[2], days[0], days[4], days[2], days[0]]);
    assert.notEqual(days[0], days[2]);
    assert.match(days[1], /2/);
    assert.match(days[4], /4/);
    assert.match(example, /<img[^>]*src="\/assets\/blog\/mindrink-example-week\.png"/);
  });
}
