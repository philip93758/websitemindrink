import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (name) => readFileSync(name, 'utf8');
const pages = JSON.parse(read('tests/fixtures/calculator-examples.json'));
const translations = JSON.parse(read('tests/fixtures/calculator-results.json'));
const plain = (html) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;|\s+/g, ' ')
    .trim();

test('Portuguese unit explanation links both 10 g definitions to page six of the official sources', () => {
  const html = read(pages.pt.path);
  const intro = html.match(/<h2>O que esta calculadora mostra<\/h2>\s*<p>(.*?)<\/p>/s)[1];
  const links = [...intro.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
  assert.deepEqual(links.map(([, href, name]) => [name, href]), [
    [
      'Ministério da Saúde',
      'https://www.gov.br/saude/pt-br/centrais-de-conteudo/publicacoes/notas-tecnicas/2024/nota-tecnica-conjunta-no-263-2024-svsa-saps-saes-ms.pdf#page=6',
    ],
    [
      'Direção-Geral da Saúde',
      'https://www.dgs.pt/directrizes-da-dgs/normas-e-circulares-normativas/norma-n-0302012-de-28122012-png.aspx#page=6',
    ],
  ]);
});

for (const [locale, page] of Object.entries(pages)) {
  test(locale + ' exposes one static unit explanation and both comparison contexts', () => {
    const html = read(page.path),
      copy = translations[locale];
    const matches = (pattern) => [...html.matchAll(pattern)].map((m) => plain(m[1]));
    assert.deepEqual(
      matches(
        /<a class="unit-question" id="(?:current|saved)-unit-question" href="#what-are-units">([^<]+)<\/a>/g,
      ),
      [copy.question, copy.question],
    );
    assert.deepEqual(matches(/<section id="what-are-units"[^>]*>\s*<h2>[^<]+<\/h2>\s*<p>(.*?)<\/p>/gs), [
      copy.intro,
    ]);
    assert.deepEqual(
      matches(/<a class="unit-return" href="#current-unit-question">.*?<\/span>\s*([^<]+)<\/a>/g),
      [copy.back],
    );
    assert.deepEqual(
      matches(/<p class="equivalent-label"[^>]*>(.*?)<\/p>/g),
      [copy.saved + ' · ' + copy.heading, copy.heading],
    );
    assert.deepEqual(matches(/<h3 class="results-panel-title"[^>]*>([^<]+)<\/h3>/g), [copy.current, copy.saved]);
    assert.deepEqual(
      matches(/<span class="equivalent-card-title">(.*?)<\/span>/g),
      [copy.beer, copy.wine, copy.beer, copy.wine].map(plain),
    );
    assert.deepEqual(matches(/<span class="equivalent-or">(.*?)<\/span>/g), [copy.separator, copy.separator]);
    assert.deepEqual(matches(/<span class="equivalent-amount">(.*?)<\/span><\/span>/g), [
      '× 500 mL',
      '× 750 mL',
      '× 500 mL',
      '× 750 mL',
    ]);
    assert.equal(matches(/<div class="equivalent-card [^"]+" id="([^"]+)" role="group">/g).length, 4);
    assert.equal(matches(/<span class="(equivalent-card-icon)" aria-hidden="true">/g).length, 4);
    assert.doesNotMatch(html, /equivalent-card-subtitle/);
  });
}
