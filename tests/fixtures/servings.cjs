// Independent serving fixtures: key, volume (mL), ABV, grams, 10 g units, optional 12 g UA.
const common = [
  ['beer-bottle', 330, 5, 13, 1.3, 1.1],
  ['beer-large', 500, 5, 19.7, 2, 1.6],
  ['wine-glass', 150, 13, 15.4, 1.5, 1.3],
  ['wine-large', 250, 13, 25.6, 2.6, 2.1],
  ['spirits-shot', 40, 40, 12.6, 1.3, 1.1],
];
const brazil = [
  ['beer-can-350', 350, 5, 13.8, 1.4],
  ['beer-bottle-600', 600, 5, 23.7, 2.4],
  common[2],
  common[3],
  common[4],
];
const english = [
  common[0],
  ['beer-pint', 568, 5, 22.4, 2.2],
  ['wine-glass', 175, 12, 16.6, 1.7],
  ['wine-bottle', 750, 13, 76.9, 7.7],
  ['spirits-shot', 25, 40, 7.9, 0.8],
];
const japanese = [
  ['beer-can', 500, 5, 19.7, 2],
  ['sake-cup', 180, 15, 21.3, 2.1],
  ['shochu', 100, 25, 19.7, 2],
  ['chuhai-can', 350, 7, 19.3, 1.9],
  ['chuhai-large', 500, 9, 35.5, 3.6],
];
const labels = {
  en: ['Adjust', 'Beer', 'Wine', 'Spirits'],
  de: ['Anpassen', 'Bier', 'Wein', 'Spirituosen'],
  fr: ['Ajuster', 'Bière', 'Vin', 'Spiritueux'],
  es: ['Ajustar', 'Cerveza', 'Vino', 'Destilados'],
  it: ['Modifica', 'Birra', 'Vino', 'Superalcolici'],
  id: ['Ubah', 'Bir', 'Anggur', 'Minuman keras'],
  ja: ['調整', 'ビール', '日本酒', '焼酎（割る前）', '缶チューハイ', '缶チューハイ'],
  pt: ['Ajustar', 'Cerveja', 'Vinho', 'Destilados'],
};
function servings(lang) {
  if (!labels[lang]) return [];
  const rows = lang === 'ja' ? japanese : lang === 'en' ? english : lang === 'pt' ? brazil : common;
  return rows.map(([key, ml, abv, grams, units, ua], i) => ({
    hash: '#example-' + lang + '-' + key,
    ml,
    abv,
    grams,
    units,
    ua,
    verb: labels[lang][0],
    label: labels[lang][1 + (lang === 'ja' ? i : Math.floor(i / 2))],
  }));
}
module.exports = { servings, locales: Object.keys(labels) };
