import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const hrefs = html => [...html.matchAll(/<a href="([^"]+)"/g)].map(match => match[1]);
const settings = {
  fr: 'Gestion des données', de: 'Datenverwaltung', es: 'Gestión de datos',
  pt: 'Gestão de dados', it: 'Gestione dati', id: 'Data Management (pengelolaan data)', ja: 'データ管理',
};

for (const [locale, settingsLabel] of Object.entries(settings)) {
  test(`${locale}: private-tracking guide offers both stores, the local policy and a matching backup FAQ`, () => {
    const prefix = `${locale}/`;
    const html = read(prefix + 'private-alcohol-tracking.html');
    const hero = html.match(/<section class="answer-hero">([\s\S]*?)<\/section>/)[1];
    const paragraphs = [...hero.matchAll(/<p class="hero-intro">([\s\S]*?)<\/p>/g)].map(match => match[1]);
    assert.equal(paragraphs.length, 2);
    for (const brand of ['Mindrink', 'iPhone', 'Android']) assert.ok(paragraphs[0].includes(brand));
    const storeLinks = [...read(prefix + 'index.html').matchAll(/<a class="btn home-store-link home-(?:apple|google)" href="([^"]+)"/g)]
      .slice(0, 2).map(match => match[1]);
    assert.deepEqual(hrefs(paragraphs[1]), storeLinks);
    assert.match(storeLinks[0], /^https:\/\/apps\.apple\.com\/.*\/id6756892721$/);
    assert.equal(storeLinks[1], 'https://play.google.com/store/apps/details?id=com.mindrink.app');
    const privacy = html.match(/<section id="short-answer"[^>]*>([\s\S]*?)<\/section>/)[1];
    assert.ok(privacy.includes(settingsLabel));
    assert.deepEqual(hrefs(privacy), [`/${prefix}privacy.html`]);

    const faq = html.match(/<section id="faq"[^>]*>([\s\S]*?)<\/section>/)[1];
    const entries = [...faq.matchAll(/<details><summary>([^<]+)<\/summary><p(?: [^>]*)?>([^<]+)<\/p><\/details>/g)];
    assert.equal(entries.length, 5);
    const [, name, answer] = entries[1];
    assert.ok(entries[1][0].includes('<p id="transfer-diary" tabindex="-1"'));
    const mainFaq = read(prefix + 'faq.html');
    assert.ok(mainFaq.includes('href="/' + prefix + 'private-alcohol-tracking.html#transfer-diary"'));
    assert.match(answer, /Mindrink/);
    assert.match(answer, /CSV/);
    const schema = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map(match => JSON.parse(match[1])).find(item => item['@type'] === 'FAQPage');
    assert.equal(schema.mainEntity.length, entries.length);
    assert.deepEqual(schema.mainEntity.filter(item => item.name === name), [{
      '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text: answer },
    }]);
  });
}
