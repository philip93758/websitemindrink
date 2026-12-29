// Regenerate only the serving guides' static comparison with
// node tools/serving-comparisons.mjs --write (omit --write to check).
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { calculateDrinkResult } from '../shared/alcohol/formulas.js';

const nhs = 'https://www.nhs.uk/live-well/alcohol-advice/calculating-alcohol-units/';
const niaaa = 'https://www.niaaa.nih.gov/alcohols-effects-health/what-standard-drink';

const examples = {
  en: {
    heading: 'How many units are in a pint?',
    drink: 'A pint of beer', icon: 'beer', ml: 568, abv: 5, strength: '% ABV',
    mass: '≈ {grams} g of pure alcohol',
    columns: ['Measure', 'One unit or drink', 'This pint'],
    measures: ['UK unit', 'Mindrink unit', 'US standard drink'],
    note: 'The amount of alcohol stays the same. UK units use millilitres of pure alcohol. Mindrink and US standard drinks use grams.',
    guide: 'Worked examples of alcohol units and serving sizes',
    sources: [],
  },
  de: {
    heading: 'Wie viele Einheiten stecken in einem halben Liter Bier?',
    drink: 'Ein halber Liter Bier', icon: 'beer', ml: 500, abv: 5, strength: ' % vol.',
    mass: '≈ {grams} g reiner Alkohol',
    columns: ['Maß', 'Alkohol je Einheit', 'Dieses Bier'],
    measures: ['Britische Einheit', 'Mindrink-Einheit', 'US-Standarddrink'],
    note: 'In Deutschland enthält ein Standardglas meist etwa 10 bis 12 g reinen Alkohol. Mindrink rechnet mit 10 g je Einheit.',
    guide: 'Rechenbeispiele zu Portionsgrößen und Alkoholeinheiten',
    sources: [
      ['BIÖG · Kenn dein Limit', 'https://www.kenn-dein-limit.de/haeufige-fragen-zum-thema-alkohol/'],
    ],
  },
  es: {
    heading: '¿Cuántas unidades tiene una cerveza?',
    drink: 'Una cerveza', icon: 'beer', ml: 330, abv: 5, strength: ' % vol.',
    mass: '≈ {grams} g de alcohol puro',
    columns: ['Medida', 'Alcohol por unidad', 'Esta cerveza'],
    measures: ['Unidad británica', 'Unidad Mindrink', 'Bebida estándar de EE. UU.'],
    note: 'En España, una unidad de bebida estándar (UBE) equivale a 10 g de alcohol puro. Esta cerveza contiene unas {units} UBE.',
    guide: 'Ejemplos paso a paso de porciones y unidades de alcohol',
    sources: [
      ['Ministerio de Sanidad · PDF, p. 45', 'https://www.sanidad.gob.es/areas/promocionPrevencion/alcohol/documentosTecnicos/guiasAlcohol/docs/glosarioDefiniciones.pdf#page=45'],
    ],
  },
  fr: {
    heading: 'Combien d’unités dans un verre de vin ?',
    drink: 'Un verre de vin', icon: 'wine', ml: 150, abv: 13, strength: ' % vol.',
    mass: '≈ {grams} g d’alcool pur',
    columns: ['Mesure', 'Alcool par unité', 'Ce verre'],
    measures: ['Unité britannique', 'Unité Mindrink', 'Verre standard américain'],
    note: 'En France, un verre standard contient environ 10 g d’alcool pur. Ce verre de vin représente donc environ {units} verre standard.',
    guide: 'Exemples détaillés sur les portions et les unités d’alcool',
    sources: [
      ['Santé publique France', 'https://www.santepubliquefrance.fr/alcool/quels-sont-les-risques-de-la-consommation-dalcool-pour-la-sante'],
    ],
  },
  id: {
    heading: 'Berapa unit alkohol dalam sebotol bir?',
    drink: 'Sebotol bir', icon: 'beer', ml: 330, abv: 5, strength: '% ABV',
    mass: '≈ {grams} g alkohol murni',
    columns: ['Ukuran', 'Alkohol per unit', 'Sebotol bir'],
    measures: ['Unit Inggris', 'Unit Mindrink', 'Minuman standar AS'],
    note: 'Mindrink memakai 10 g per unit. Dalam survei Riskesdas 2018, satu minuman standar mengandung sekitar 10 g alkohol murni, dengan kisaran 8–13 g.',
    guide: 'Contoh perhitungan ukuran sajian dan unit alkohol',
    sources: [
      ['Kemenkes · Riskesdas 2018, PDF hlm. 130', 'https://www.badankebijakan.kemkes.go.id/repositori/id/eprint/4606/1/Pedoman_Kues_Rkd_2018_1.pdf#page=130'],
    ],
  },
  it: {
    heading: 'Quante unità alcoliche ci sono in una birra?',
    drink: 'Una birra', icon: 'beer', ml: 330, abv: 5, strength: '% vol.',
    mass: '≈ {grams} g di alcol puro',
    columns: ['Misura', 'Alcol per unità', 'Questa birra'],
    measures: ['Unità britannica', 'Unità Mindrink', 'Drink standard USA'],
    note: 'In Italia un’unità alcolica (UA) corrisponde a 12 g di alcol puro. Questa birra equivale a circa {ua} UA italiane, rispetto alle {units} unità Mindrink da 10 g.',
    guide: 'Esempi passo passo su porzioni e unità alcoliche',
    sources: [
      ['ISS · PASSI', 'https://www.epicentro.iss.it/passi/indicatori/alcol'],
    ],
  },
  ja: {
    heading: '日本酒1合は何ドリンク？',
    drink: '日本酒1合', icon: 'sake', ml: 180, abv: 15, strength: '%',
    mass: '純アルコール 約{grams} g',
    columns: ['基準', '1単位あたり', 'この1合'],
    measures: ['英国のユニット', 'Mindrinkのドリンク', '米国の標準ドリンク'],
    note: '1合は180 mLという容量です。純アルコール10 gを1ドリンクとすると、この日本酒は約{units}ドリンクです。従来の1単位は約20 gです。Mindrinkの計算ではアルコール1 mLを0.789 g、厚生労働省の計算例では0.8 gとしています。',
    guide: 'お酒の容量とドリンク数の計算例',
    sources: [
      ['厚生労働省「飲酒量の単位」', 'https://kennet.mhlw.go.jp/information/information/alcohol/a-02-001.html'],
      ['厚生労働省の計算例（PDF 3ページ）', 'https://www.mhlw.go.jp/content/12200000/001211974.pdf#page=3'],
    ],
  },
  pt: {
    heading: 'Quantas unidades tem uma cerveja?',
    drink: 'Uma cerveja', icon: 'beer', ml: 330, abv: 5, strength: '% vol.',
    mass: '≈ {grams} g de álcool puro',
    columns: ['Medida', 'Álcool por unidade', 'Esta cerveja'],
    measures: ['Unidade britânica', 'Unidade Mindrink', 'Dose padrão dos EUA'],
    note: 'A dose-padrão brasileira e a bebida padrão portuguesa correspondem a 10 g de álcool puro nas referências abaixo. Esta cerveja equivale a cerca de {units} dose-padrão.',
    guide: 'Exemplos passo a passo de porções e unidades de álcool',
    sources: [
      ['Brasil · Ministério da Saúde (PDF, p. 6)', 'https://www.gov.br/saude/pt-br/centrais-de-conteudo/publicacoes/notas-tecnicas/2024/nota-tecnica-conjunta-no-263-2024-svsa-saps-saes-ms.pdf#page=6'],
      ['Portugal · DGS (PDF, p. 6)', 'https://www.dgs.pt/directrizes-da-dgs/normas-e-circulares-normativas/norma-n-0302012-de-28122012-png.aspx#page=6'],
    ],
  },
};

const icons = {
  beer: '<path fill="var(--amber)" stroke="none" d="M7 15q5-4 10-1t10 0l-3 29H10Z"/><path d="M4 3h26l-4 42q-9 3-18 0ZM8 9q4-4 9-1t9 0M12 19l2 18"/>',
  wine: '<path fill="var(--amber)" stroke="none" d="M6 17q6-3 11 0t11 0a11 11 0 0 1-22 0Z"/><path d="M8 3h18l4 14a13 13 0 0 1-26 0ZM17 30v15M8 46h18"/>',
  sake: '<path fill="var(--amber)" stroke="none" d="M7 26q5-4 10-1t10 0q2 8-2 17H9q-4-10-2-16Z"/><path d="M12 3h10v6H12zM13 9v4C4 22 1 32 7 45q10 3 20 0c6-13 3-23-6-32V9M10 28q-1 5 1 10"/>',
};

export const languages = Object.keys(examples);
export const file = lang => new URL('../' + (lang === 'en' ? '' : lang + '/') + 'alcohol-units.html', import.meta.url);

export function comparison(lang) {
  const x = examples[lang];
  const prefix = lang === 'en' ? '/' : '/' + lang + '/';
  // The shared engine calculates each result before rounding, including Italy's 12 g UA.
  const result = calculateDrinkResult({ volumeMl: x.ml, abvPercent: x.abv, quantity: 1 }, 12);
  const decimal = value => value.toFixed(1).replace('.', ['en', 'ja'].includes(lang) ? '.' : ',');
  const mass = x.mass.replace('{grams}', decimal(result.alcoholGrams));
  const note = x.note.replace('{units}', decimal(result.globalStandardDrinks)).replace('{ua}', decimal(result.referenceUnits));
  const rows = [
    [nhs, '10 mL', result.ukUnits],
    [prefix + 'alcohol-unit-calculator/', '10 g', result.globalStandardDrinks],
    [niaaa, '14 g', result.usStandardDrinks],
  ];
  const link = (label, href) => `<a href="${href}">${label}</a>`;
  const sources = x.sources.map(([label, href]) => link(label, href));
  const guides = [link(x.guide, prefix + 'blog/what-counts-as-a-drink-alcohol-units.html')];
  if (lang === 'it') guides.push(link('Metodologia', '/it/methodology.html'));

  return [
    `<h2 id="unit-definitions" tabindex="-1">${x.heading}</h2>`,
    '<div class="unit-comparison">',
    '    <div class="unit-serving">',
    `        <svg aria-hidden="true" focusable="false" width="34" height="50" viewBox="0 0 34 50" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${icons[x.icon]}</svg>`,
    `        <div><strong>${x.drink}</strong><span>${x.ml} mL · ${x.abv}${x.strength}</span> <span>${mass}</span></div>`,
    '    </div>',
    '    <table aria-labelledby="unit-definitions">',
    '        <thead><tr>' + x.columns.map(c => `<th scope="col">${c}</th>`).join('') + '</tr></thead>',
    '        <tbody>',
    ...rows.map(([url, basis, value], i) =>
      `            <tr><th scope="row">${link(x.measures[i], url)}</th><td>${basis}</td><td>${decimal(value)}</td></tr>`),
    '        </tbody>',
    '    </table>',
    `    <p>${note}${sources.length ? '<span class="unit-sources">' + sources.join(' ') + '</span>' : ''}</p>`,
    `    <p class="unit-guides">${guides.join(' ')}</p>`,
    '</div>',
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const lang of languages) {
    const path = file(lang);
    const html = readFileSync(path, 'utf8');
    const start = html.indexOf('<h2 id="unit-definitions"');
    const end = html.indexOf('<a class="serving-back"', start);
    if (start < 0 || end < 0 || end > html.indexOf('</section>', start)) throw Error('Missing comparison in ' + lang);
    const indent = html.includes('\r\n') ? '\r\n                    ' : '\n                    ';
    const updated = html.slice(0, start) + comparison(lang).replaceAll('\n', indent) + indent + html.slice(end);
    if (html === updated) continue;
    if (!process.argv.includes('--write')) throw Error('Outdated serving comparison in ' + lang);
    writeFileSync(path, updated);
  }
}
