// Regenerate with node tools/more-serving-sizes.mjs --write. npm test checks for drift.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { calculateDrinkResult } from '../shared/alcohol/formulas.js';
import { CALCULATOR_REFERENCE_GRAMS_BY_LOCALE } from '../shared/alcohol/constants.js';

const labels = {
  en: ['More serving sizes', 'View the full serving guide', 'Open the guide in a new tab'],
  'en-gb': [
    'More serving sizes',
    'View the international guide',
    'Open the international guide in a new tab',
  ],
  de: ['Weitere Portionsgrößen', 'Alle Beispiele ansehen', 'Tabelle in neuem Tab öffnen'],
  es: ['Más tamaños de bebida', 'Ver la tabla completa', 'Abrir la tabla en otra pestaña'],
  fr: ['Autres formats', 'Voir le tableau complet', 'Ouvrir le tableau dans un nouvel onglet'],
  id: ['Takaran lainnya', 'Lihat tabel lengkap', 'Buka tabel di tab baru'],
  it: ['Altre porzioni', 'Vedi la tabella completa', 'Apri la tabella in una nuova scheda'],
  ja: ['ほかの量の例', '一覧を見る', '新しいタブで一覧を開く'],
  pt: ['Outras porções', 'Ver a tabela completa', 'Abrir a tabela num novo separador'],
};
export const editions = Object.keys(labels);
const prefix = (lang) => (lang === 'en' ? '' : lang + '/');
const calculator = (lang) => prefix(lang) + 'alcohol-unit-calculator/index.html';
const file = (path) => new URL('../' + path, import.meta.url);
const read = (path) => readFileSync(file(path), 'utf8');

function serving(tag) {
  const attrs = Object.fromEntries([...tag.matchAll(/data-(\w+)="([^"]+)"/g)].map(([, k, v]) => [k, v]));
  const { type, label, ml, abv } = attrs;
  if (!type || !ml || !abv || (type === 'custom' && !label)) throw Error('Missing serving identity');
  // The common sake label includes the size in gō. The guide stores it separately.
  const drink = type === 'custom' ? label.replace(/（1合）$/u, '') : type;
  return {
    key: [drink, Number(ml), Number(abv)].join('|'),
    volumeMl: Number(ml),
    abvPercent: Number(abv),
    quantity: 1,
  };
}

function answer(lang, input) {
  const r = calculateDrinkResult(input, CALCULATOR_REFERENCE_GRAMS_BY_LOCALE[lang]);
  if (!r.isValid) throw Error('Invalid fixed serving');
  const fmt = (n) => n.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (lang === 'ja') return fmt(r.alcoholGrams) + ' g<br>約' + fmt(r.globalStandardDrinks);
  return fmt(lang === 'en-gb' ? r.ukUnits : lang === 'it' ? r.referenceUnits : r.globalStandardDrinks);
}

export function panel(lang, html) {
  const source = lang === 'en-gb' ? 'en' : lang;
  const guide = prefix(source) + 'alcohol-units.html';
  const table = read(guide).match(/<table class="answer-table serving-table">([\s\S]*?)<\/table>/)[1];
  const [drink, units] = [...table.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map((m) => m[1]);
  const targets = new Map(
    [...read(calculator(source)).matchAll(/<span class="serving-target" id="(example-[^"]+)"[^>]*>/g)].map(
      ([tag, id]) => [id, serving(tag)],
    ),
  );
  const seen = new Set(
    [...html.matchAll(/<tr role="row" data-type=[^>]+>/g)].map(([tag]) => serving(tag).key),
  );
  const rows = [];
  // Only guide rows with a fixed Adjust target have defined volumes and strengths.
  for (const [, row] of table.matchAll(/<tr>(.*?)<\/tr>/gs)) {
    const id = row.match(/<a id="(example-[^"]+)"/)?.[1];
    if (!id) continue;
    const input = targets.get(id);
    if (!input) throw Error('Unknown guide target ' + id);
    targets.delete(id);
    const [, name, value] = row.match(/<th scope="row">(.+?)<\/th><td>(.+?)<\/td>/);
    if (answer(source, input) !== value) throw Error('Guide calculation mismatch ' + id);
    if (seen.has(input.key)) continue;
    seen.add(input.key);
    rows.push(
      '                                <tr><th scope="row">' +
        name +
        '</th><td>' +
        answer(lang, input) +
        '</td></tr>',
    );
  }
  if (targets.size || !rows.length) throw Error('Incomplete guide mapping ' + lang);
  const [summary, link, notice] = labels[lang];
  return [
    '                    <details class="more-servings">',
    '                        <summary>' + summary + ' <span>' + rows.length + '</span></summary>',
    '                        <table aria-label="' + summary + '">',
    '                            <thead><tr><th scope="col">' +
      drink +
      '</th><th scope="col">' +
      (lang === 'en-gb' ? 'UK units' : units) +
      '</th></tr></thead>',
    '                            <tbody>',
    ...rows,
    '                            </tbody>',
    '                        </table>',
    '                        <a href="/' +
      guide +
      '#drink-examples" target="_blank" rel="noopener" aria-label="' +
      link +
      ' — ' +
      notice +
      '">' +
      link +
      ' <span aria-hidden="true">↗</span></a>',
    ...(lang === 'en-gb'
      ? [
          '                        <p>The guide uses 10 g units. Adjust opens the International calculator.</p>',
        ]
      : []),
    '                    </details>',
  ].join(html.includes('\r\n') ? '\r\n' : '\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const lang of editions) {
    const path = calculator(lang),
      html = read(path);
    const block = panel(lang, html);
    const anchor =
      /(<div class="drink-examples">[\s\S]*?<\/div>\r?\n)(?: *<details class="more-servings">[\s\S]*?<\/details>\r?\n)?/;
    if (!anchor.test(html)) throw Error('Examples missing ' + path);
    const updated = html.replace(
      anchor,
      (_, before) => before + block + (html.includes('\r\n') ? '\r\n' : '\n'),
    );
    if (updated === html) continue;
    if (!process.argv.includes('--write')) throw Error('Stale serving sizes ' + path);
    writeFileSync(file(path), updated);
    console.log(path);
  }
}
