import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { calculateDrinkResult, calculateTotals } from '../shared/alcohol/formulas.js';
import { auditSite, readSite, CALCULATOR_HREFLANG_LOCALES } from '../tools/check-site-seo.js';
import { engagementLocale } from '../scripts/analytics-engagement.js';
import { createAnalyticsController, normalizePagePath, sanitizePosthogEvent } from '../scripts/analytics-core.js';
import { exampleRows } from './fixtures/calculator-examples.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const origin = 'https://mindrink.me';
const calculatorPath = '/alcohol-unit-calculator/';
const routes = [
  ['alcohol-unit-calculator/index.html', '/alcohol-unit-calculator/', 'en'],
  ['en-gb/alcohol-unit-calculator/index.html', '/en-gb/alcohol-unit-calculator/', 'en-GB'],
  ['de/alcohol-unit-calculator/index.html', '/de/alcohol-unit-calculator/', 'de'],
  ['fr/alcohol-unit-calculator/index.html', '/fr/alcohol-unit-calculator/', 'fr'],
  ['es/alcohol-unit-calculator/index.html', '/es/alcohol-unit-calculator/', 'es'],
  ['pt/alcohol-unit-calculator/index.html', '/pt/alcohol-unit-calculator/', 'pt-BR'],
  ['pt-pt/alcohol-unit-calculator/index.html', '/pt-pt/alcohol-unit-calculator/', 'pt-PT'],
  ['id/alcohol-unit-calculator/index.html', '/id/alcohol-unit-calculator/', 'id'],
  ['it/alcohol-unit-calculator/index.html', '/it/alcohol-unit-calculator/', 'it'],
  ['ja/alcohol-unit-calculator/index.html', '/ja/alcohol-unit-calculator/', 'ja'],
];
const alternateUrls = {
  en: origin + calculatorPath,
  'en-GB': origin + '/en-gb' + calculatorPath,
  de: origin + '/de' + calculatorPath,
  fr: origin + '/fr' + calculatorPath,
  es: origin + '/es' + calculatorPath,
  'pt-BR': origin + '/pt' + calculatorPath,
  pt: origin + '/pt' + calculatorPath,
  'pt-PT': origin + '/pt-pt' + calculatorPath,
  id: origin + '/id' + calculatorPath,
  it: origin + '/it' + calculatorPath,
  ja: origin + '/ja' + calculatorPath,
  'x-default': origin + calculatorPath,
};
const expectedCodes = ['en', 'en-GB', 'de', 'fr', 'es', 'pt-BR', 'pt', 'pt-PT', 'id', 'it', 'ja', 'x-default'];
const brazilSource = 'https://www.gov.br/saude/pt-br/centrais-de-conteudo/publicacoes/notas-tecnicas/2024/nota-tecnica-conjunta-no-263-2024-svsa-saps-saes-ms.pdf#page=6';
const portugalSource = 'https://www.dgs.pt/directrizes-da-dgs/normas-e-circulares-normativas/norma-n-0302012-de-28122012-png.aspx#page=6';

function alternates(html) {
  return [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map(match => [match[1], match[2]]);
}
function sourceLinks(html) {
  const paragraph = html.match(/<section id="what-are-units"[\s\S]*?<h2>[^<]+<\/h2>\s*<p>([\s\S]*?)<\/p>/)[1];
  return [...paragraph.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(match => ({ href: match[1], name: match[2], tag: match[0] }));
}
function editionNav(html) {
  return html.match(/<nav class="calculator-version"[\s\S]*?<\/nav>/)[0];
}

test('all ten calculator pages have distinct self-canonicals and the ordered reciprocal twelve-code cluster', () => {
  assert.deepEqual(CALCULATOR_HREFLANG_LOCALES, expectedCodes.map(code => code.toLowerCase()));
  const canonicals = new Set();
  for (const [file, route, lang] of routes) {
    const html = read(file);
    assert.ok(html.includes(`<html lang="${lang}"`), file);
    assert.ok(html.includes(`<link rel="canonical" href="${origin}${route}">`), file);
    assert.ok(html.includes(`<meta property="og:url" content="${origin}${route}">`), file);
    canonicals.add(origin + route);
    assert.deepEqual(alternates(html), expectedCodes.map(code => [code, alternateUrls[code]]), file);
  }
  assert.equal(canonicals.size, 10);
  const sitemap = read('sitemap.xml');
  for (const [, route] of routes) {
    const block = sitemap.match(new RegExp(`<url>\\s*<loc>${origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</loc>[\\s\\S]*?</url>`))?.[0];
    assert.ok(block, route);
    const xmlAlternates = [...block.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\/>/g)].map(match => [match[1], match[2]]);
    assert.deepEqual(xmlAlternates, expectedCodes.map(code => [code, alternateUrls[code]]), route);
  }
  assert.equal((sitemap.match(/<url>/g) || []).length, 253);
});

test('the generic Portuguese fallback is calculator-scoped and the real inventory passes SEO audit', () => {
  for (const file of ['index.html', 'pt/alcohol-units.html', 'pt/blog/what-counts-as-a-drink-alcohol-units.html', 'de/alcohol-units.html']) {
    const tags = alternates(read(file));
    assert.ok(!tags.some(([code]) => code === 'pt' || code === 'pt-PT'), file);
  }
  const result = auditSite(readSite());
  assert.deepEqual(result.errors, [], result.errors.map(error => `${error.file} [${error.code}] ${error.message}`).join('\n'));
  assert.equal(result.pageCount, 254);
});

test('Brazil and Portugal keep local authority order, PDF cues and reviewed metadata', () => {
  const brazil = read('pt/alcohol-unit-calculator/index.html');
  const portugal = read('pt-pt/alcohol-unit-calculator/index.html');
  assert.ok(brazil.includes('<title>Calculadora de doses-padrão e gramas de álcool | Mindrink</title>'));
  assert.ok(brazil.includes('<h1>Calculadora de doses-padrão e gramas de álcool</h1>'));
  assert.ok(portugal.includes('<title>Calculadora de unidades de álcool em Portugal | Mindrink</title>'));
  assert.ok(portugal.includes('<h1>Calculadora de unidades de álcool em Portugal</h1>'));
  assert.ok(portugal.includes('<meta property="og:locale" content="pt_PT">'));
  assert.ok(brazil.includes('<meta property="og:locale" content="pt_BR">'));
  const brLinks = sourceLinks(brazil);
  const ptLinks = sourceLinks(portugal);
  assert.deepEqual(brLinks.map(link => [link.name, link.href]), [['Ministério da Saúde', brazilSource], ['Direção-Geral da Saúde', portugalSource]]);
  assert.deepEqual(ptLinks.map(link => [link.name, link.href]), [['Direção-Geral da Saúde', portugalSource], ['Ministério da Saúde', brazilSource]]);
  for (const link of [...brLinks, ...ptLinks]) {
    assert.match(link.tag, /aria-description="PDF, página 6"/);
    assert.match(link.tag, /title="PDF, página 6"/);
  }
  assert.ok(brazil.includes('Doses-padrão (10 g)'));
  assert.ok(portugal.includes('Unidades de bebida padrão (10 g)'));
  assert.ok(brazil.includes('As definições variam em outros países. Não estima a alcoolemia.'));
  assert.ok(portugal.includes('As definições variam noutros países. Não estima a alcoolemia.'));
});

test('edition switches are real links with one current edition and eight language choices', () => {
  const brazil = read('pt/alcohol-unit-calculator/index.html');
  const portugal = read('pt-pt/alcohol-unit-calculator/index.html');
  const brNav = editionNav(brazil);
  const ptNav = editionNav(portugal);
  assert.match(brNav, /<strong aria-current="page">Brasil \(atual\)<\/strong>/);
  assert.match(brNav, /<a href="\/pt-pt\/alcohol-unit-calculator\/" aria-describedby="calculator-version-note">Portugal<\/a>/);
  assert.match(brNav, /Ao mudar de versão, você começa um novo cálculo\./);
  assert.match(ptNav, /<strong aria-current="page">Portugal \(atual\)<\/strong>/);
  assert.match(ptNav, /<a href="\/pt\/alcohol-unit-calculator\/" aria-describedby="calculator-version-note">Brasil<\/a>/);
  assert.match(ptNav, /Ao mudar de versão, inicia um novo cálculo\./);
  for (const html of [brazil, portugal]) {
    const menu = html.match(/<div class="language-menu">([\s\S]*?)<\/div>/)[1];
    assert.equal((menu.match(/<a href=/g) || []).length, 8);
    assert.equal((menu.match(/>Português</g) || []).length, 1);
    assert.ok(menu.includes('href="/pt/alcohol-unit-calculator/"'));
    assert.ok(menu.includes('href="/alcohol-unit-calculator/"'));
  }
  const ptMenu = portugal.match(/<div class="language-menu">([\s\S]*?)<\/div>/)[1];
  assert.ok(ptMenu.includes('<a href="/pt/alcohol-unit-calculator/" class="language-option">Português</a>'));
  assert.ok(!ptMenu.includes('aria-current'));
  assert.ok(ptMenu.includes('Se voltar pelo menu de idiomas, a calculadora abre na versão do Brasil.'));
  const ptBody = portugal.match(/<body[\s\S]*<\/body>/)[0];
  assert.ok(!ptBody.includes('href="/pt-pt/'), 'Portugal must not create regional navigation or article links');
  assert.ok(ptBody.includes('href="/pt/blog/what-counts-as-a-drink-alcohol-units.html"'));
  assert.ok(ptBody.includes('href="/pt/alcohol-units.html#drink-examples"'));
});

test('local example displays keep cL conversions separate from mL engine inputs', () => {
  const brazil = read('pt/alcohol-unit-calculator/index.html');
  const portugal = read('pt-pt/alcohol-unit-calculator/index.html');
  const brRows = exampleRows(brazil);
  const ptRows = exampleRows(portugal);
  assert.deepEqual(brRows[0].slice(0, 4), ['Lata de cerveja', '350 mL', '5%', '1,4']);
  assert.deepEqual(ptRows[0].slice(0, 4), ['Copo de cerveja', '20 cL (200 mL)', '5%', '0,8']);
  assert.ok(brazil.includes('<tr role="row" data-type="beer" data-ml="350" data-abv="5">'));
  assert.ok(portugal.includes('<tr role="row" data-type="beer" data-ml="200" data-abv="5">'));
  assert.ok(portugal.includes('id="example-pt-pt-beer-large" data-type="beer" data-ml="330" data-abv="5"'));
  assert.ok(portugal.includes('Garrafa de cerveja <span>33 cL (330 mL) · 5%</span>'));
  assert.ok(!portugal.includes('data-ml="20"'));
  assert.ok(!portugal.includes('data-ml="33"'));
  assert.ok(brazil.includes('Garrafa de cerveja <span>600 mL · 5%</span>'));
  assert.ok(brazil.includes('<th scope="col">Doses-padrão (10 g)</th>'));
  assert.ok(portugal.includes('<th scope="col">Unidades de bebida padrão (10 g)</th>'));
});

test('Portugal collapsed more-servings panel is complete and independently calculated', () => {
  const html = read('pt-pt/alcohol-unit-calculator/index.html');
  const block = html.match(/<details class="more-servings">[\s\S]*?<\/details>/)?.[0];
  assert.ok(block);
  assert.equal((html.match(/class="more-servings"/g) || []).length, 1);
  const fixture = JSON.parse(read('tests/fixtures/more-serving-sizes.json'))['pt-pt'];
  assert.ok(block.includes('<summary>Outras porções <span>4</span></summary>'));
  assert.deepEqual(
    [...block.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map(match => match[1]),
    fixture.headers,
  );
  const rows = [...block.matchAll(/<th scope="row">([^<]+) <span>([^<]+)<\/span><\/th><td>([^<]+)<\/td>/g)]
    .map(match => match.slice(1));
  assert.deepEqual(rows, fixture.rows.map(row => row.slice(0, 3)));
  const targets = new Map([...html.matchAll(/<span class="serving-target" id="([^"]+)" data-type="([^"]+)" data-ml="([^"]+)" data-abv="([^"]+)"/g)]
    .map(match => [match[1], { volumeMl: Number(match[3]), abvPercent: Number(match[4]), quantity: 1 }]));
  for (const [, , expected, id] of fixture.rows) {
    const input = targets.get(id);
    assert.ok(input, id);
    const result = calculateDrinkResult(input, 10);
    assert.equal(result.globalStandardDrinks.toFixed(1).replace('.', ','), expected, id);
  }
  assert.ok(block.includes('href="/pt/alcohol-units.html#drink-examples" target="_blank" rel="noopener"'));
  assert.ok(!block.includes('/pt-pt/'));
  assert.doesNotMatch(block, /<button|<input|<script| id=/);
});

test('shared engine preserves parity, quantity and unrounded total behavior', () => {
  const input = { volumeMl: 500, abvPercent: 5, quantity: 1 };
  const result = calculateDrinkResult(input, 10);
  assert.equal(result.alcoholGrams, 19.7);
  assert.equal(result.globalStandardDrinks, 2.0);
  assert.equal(result.ukUnits, 2.5);
  assert.equal(result.usStandardDrinks, 1.4);
  const quantity = calculateTotals([{ volumeMl: 350, abvPercent: 5, quantity: 2 }], 10);
  const separate = calculateTotals([
    { volumeMl: 350, abvPercent: 5, quantity: 1 },
    { volumeMl: 350, abvPercent: 5, quantity: 1 },
  ], 10);
  assert.deepEqual(quantity, separate);
  const bottles = calculateTotals([
    { volumeMl: 600, abvPercent: 5, quantity: 1 },
    { volumeMl: 600, abvPercent: 5, quantity: 1 },
  ], 10);
  assert.equal(calculateDrinkResult({ volumeMl: 600, abvPercent: 5, quantity: 1 }, 10).globalStandardDrinks, 2.4);
  assert.equal(bottles.totalGlobalStandardDrinks, 4.7);
  assert.notEqual(bottles.totalGlobalStandardDrinks, 4.8);
});

test('Portugal analytics uses the existing pt scope only on the exact calculator route', async () => {
  const path = '/pt-pt/alcohol-unit-calculator/';
  assert.equal(engagementLocale(path), 'pt');
  assert.equal(normalizePagePath(path + 'index.html'), path);
  for (const lookalike of ['/pt-pt/', '/pt-pt/alcohol-units.html', '/pt-pt/blog/what-counts-as-a-drink-alcohol-units.html', '/pt-pt/alcohol-unit-calculator/foo']) {
    assert.equal(engagementLocale(normalizePagePath(lookalike)), null, lookalike);
  }
  const safe = sanitizePosthogEvent({ event: 'calculator_started', properties: {
    locale: 'pt', page_path: path, calculator_type: 'alcohol_unit', volume: 500, result: 19.7,
  } });
  assert.deepEqual(safe.properties, { locale: 'pt', page_path: path, calculator_type: 'alcohol_unit' });
  const events = [];
  const controller = createAnalyticsController({
    getContext: () => ({ locale: 'pt', pathname: path }),
    loadConfig: async () => ({ publicToken: 'phc_test', apiHost: 'https://eu.i.posthog.com' }),
    loadPosthog: async () => ({ init() {}, capture: (event, properties) => events.push({ event, properties }) }),
  });
  assert.equal(controller.calculatorGuideViewed('drink_units'), true);
  await controller.ready();
  assert.equal(events.length, 1);
  assert.equal(events[0].event, 'calculator_guide_viewed');
  assert.equal(events[0].properties.locale, 'pt');
  assert.equal(events[0].properties.page_path, path);
  assert.equal(events[0].properties.guide, 'drink_units');
  assert.ok(!JSON.stringify(events).includes('500'));
});
