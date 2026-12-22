import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const locales = {
  en: {
    path: 'blog/what-counts-as-a-drink-alcohol-units.html',
    summary: 'Where do these numbers come from?',
    source: 'https://www.nhs.uk/live-well/alcohol-advice/calculating-alcohol-units/',
    heading: "Mindrink's calculation",
    result: '6.5',
  },
  de: {
    path: 'de/blog/what-counts-as-a-drink-alcohol-units.html',
    summary: 'Wie kommen diese Zahlen zustande?',
    source: 'https://www.kenn-dein-limit.de/haeufige-fragen-zum-thema-alkohol/',
    heading: 'So rechnet Mindrink',
    result: '1,2',
  },
  es: {
    path: 'es/blog/what-counts-as-a-drink-alcohol-units.html',
    summary: '¿De dónde salen estas cifras?',
    source:
      'https://www.sanidad.gob.es/areas/promocionPrevencion/alcohol/documentosTecnicos/docs/ConsumoAlcohol_cuantoconsumo.pdf#page=1',
    heading: 'Cómo lo calcula Mindrink',
    result: '1 UBE',
  },
  fr: {
    path: 'fr/blog/what-counts-as-a-drink-alcohol-units.html',
    summary: 'D’où viennent ces chiffres ?',
    source:
      'https://www.santepubliquefrance.fr/alcool/quels-sont-les-risques-de-la-consommation-dalcool-pour-la-sante',
    heading: 'Le calcul de Mindrink',
    result: '0,9',
  },
  id: {
    path: 'id/blog/what-counts-as-a-drink-alcohol-units.html',
    summary: 'Dari mana angka ini berasal?',
    source: 'https://sbi.euro.who.int/tools/quiz/guess-standard-drinks',
    heading: 'Cara Mindrink menghitung',
    result: '1,2',
  },
  it: {
    path: 'it/blog/what-counts-as-a-drink-alcohol-units.html',
    summary: 'Da dove vengono questi numeri?',
    source: 'https://www.epicentro.iss.it/passi/indicatori/alcol',
    heading: 'Il calcolo di Mindrink',
    result: '5,9',
  },
  ja: {
    path: 'ja/blog/what-counts-as-a-drink-alcohol-units.html',
    summary: 'この数値はどう計算したの？',
    source: 'https://kennet.mhlw.go.jp/information/information/alcohol/a-02-001.html',
    heading: 'Mindrinkでの計算例',
    result: '1.9',
  },
  pt: {
    path: 'pt/blog/what-counts-as-a-drink-alcohol-units.html',
    summary: 'De onde vêm esses números?',
    source:
      'https://www.gov.br/saude/pt-br/centrais-de-conteudo/publicacoes/notas-tecnicas/2024/nota-tecnica-conjunta-no-263-2024-svsa-saps-saes-ms.pdf#page=6',
    heading: 'Como o Mindrink calcula',
    result: '1,4',
  },
};

for (const [locale, copy] of Object.entries(locales)) {
  test(locale + ': guide 3 keeps a closed source disclosure and Mindrink comparison colours', () => {
    const html = read(copy.path);
    const details = html.match(/<details class="guide-method"( open)?>/);
    assert.ok(details);
    assert.equal(details[1], undefined);
    assert.match(html, new RegExp('<summary>' + copy.summary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</summary>'));
    assert.ok(html.includes(copy.source));
    assert.ok(html.includes('<h2 class="feature-title">' + copy.heading + '</h2>'));
    assert.ok(html.includes(copy.result));
    assert.ok(html.includes('https://guides.sl.nsw.gov.au/drug-and-alcohol-information-pdhpe/alcohol'));
    assert.equal((html.match(/<details class="guide-method"/g) || []).length, 1);
    assert.doesNotMatch(html, /#ecf4ee|#20665d|#11554e|#125b54/);
    assert.match(html, /fill="#FFF4E6"/);
    const source = html.match(/<div class="guide-source">([\s\S]*?)<div class="feature">/)[1];
    assert.match(source, /target="_blank"/);
    assert.match(source, /rel="noopener noreferrer"/);
    assert.ok(html.indexOf('drink-comparison') < html.indexOf('guide-method'));
    assert.ok(html.includes('compare-' + locale + '-0'));
    assert.ok(html.includes('compare-' + locale + '-1'));
  });
}

test('guide 3 comparison styles no longer use the former green palette', () => {
  const css = read('assets/blog/drink-comparison.css');
  assert.doesNotMatch(css, /#20665d|#11554e|#125b54|#183e39|#ecf4ee/);
  assert.match(css, /#f4a261/);
  assert.match(css, /#1a1a1a/);
});
