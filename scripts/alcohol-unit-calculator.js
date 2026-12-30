import { WEBSITE_DRINK_PRESETS, getDrinkPreset } from '/shared/alcohol/drinks.js?v=calculator-20261130';
import {
  calculateDrinkResult,
  calculateEquivalents,
  calculateTotals,
  validateCalculatorDraft,
} from '/shared/alcohol/formulas.js?v=calculator-20261230b';
import {
  ETHANOL_DENSITY_G_PER_ML,
  GLOBAL_STANDARD_DRINK_GRAMS,
  CALCULATOR_REFERENCE_GRAMS_BY_LOCALE,
  MAX_ABV_PERCENT,
  MAX_QUANTITY,
  MAX_VOLUME_ML,
} from '/shared/alcohol/constants.js?v=calculator-20261012it';

// The page also loads this module for its own tracking. A blocker or a
// failed request must leave the calculator usable without any tracking.
let analytics;

const EDITOR_FIELDS = [
  { field: 'volumeMl', id: 'selected-volume', max: MAX_VOLUME_ML },
  { field: 'abvPercent', id: 'selected-abv', max: MAX_ABV_PERCENT },
  { field: 'quantity', id: 'selected-quantity', max: MAX_QUANTITY },
];

const LOCALES = {
  en: {
    drinks: {
      beer: 'Beer',
      wine: 'Wine',
      sparkling_wine: 'Sparkling wine',
      cider: 'Cider',
      spirits: 'Spirits',
      cocktail: 'Cocktail',
      liqueur: 'Liqueur',
      fortified_wine: 'Fortified wine',
      custom: 'Custom',
    },
    incomplete: 'Incomplete',
    validation: {
      volumeMl: { missing: 'Enter the volume in mL.', below: 'Volume must be greater than 0 mL.', above: 'Volume must be {max} mL or less.' },
      abvPercent: { single: 'Enter one alcohol strength, such as 4.5%.', missing: 'Enter the alcohol strength (ABV).', below: 'Alcohol strength must be 0% or higher.', above: 'Alcohol strength must be {max}% or less.' },
      quantity: { missing: 'Enter the number of drinks.', below: 'Enter at least 1 drink.', above: 'Enter no more than {max} drinks.', whole: 'Enter a whole number of drinks.' },
    },
    totalEmpty: "No drinks added yet.",
    totalOptional: 'Optional: add the drink above to estimate a total.',
    rounding: 'Totals use unrounded values.',
    languageNote: 'Other languages open in a new tab. Your calculation stays here.',
    partial: 'Enter the volume you drank. For half of 500 mL, enter 250 mL and quantity 1.',
    rowDetail: '{quantity} x {volume}ml at {abv}%',
    standardUnits: "10 g units",
    remove: 'Remove',
    byDrinkType: 'By drink type:',
    breakdown: '{count} drinks, {standard} standard units, {uk} UK units, {calories} calories',
    addToTotal: "Add to total",
    savedPrefix: "So far",
    equivalents: { less: 'less than {number}', times: 'times' },
  },
  de: {
    drinks: { beer: 'Bier', wine: 'Wein', sparkling_wine: 'Sekt', cider: 'Cidre', spirits: 'Spirituosen', cocktail: 'Cocktail', liqueur: 'Likör', fortified_wine: 'Likörwein', custom: 'Eigene Eingabe' },
    incomplete: 'Unvollständig',
    validation: {
      volumeMl: { missing: 'Gib die Getränkemenge in ml ein.', below: 'Die Getränkemenge muss größer als 0 ml sein.', above: 'Die Getränkemenge darf höchstens {max} ml betragen.' },
      abvPercent: { single: 'Gib einen einzelnen Alkoholgehalt ein, z. B. 4,5 %.', missing: 'Gib den Alkoholgehalt ein.', below: 'Der Alkoholgehalt muss mindestens 0 % betragen.', above: 'Der Alkoholgehalt darf höchstens {max} % betragen.' },
      quantity: { missing: 'Gib die Anzahl der Getränke ein.', below: 'Gib mindestens 1 Getränk ein.', above: 'Gib höchstens {max} Getränke ein.', whole: 'Gib die Anzahl der Getränke als ganze Zahl ein.' },
    },
    totalEmpty: "Noch keine Getränke hinzugefügt.",
    totalOptional: 'Freiwillig: Füge das Getränk oben hinzu, um eine Gesamtsumme zu schätzen.',
    rounding: 'Die Summe wird vor dem Runden berechnet.',
    languageNote: 'Andere Sprachen öffnen sich in einem neuen Tab. Deine Berechnung bleibt hier.',
    partial: 'Gib die getrunkene Menge ein. Für die Hälfte von 500 ml: 250 ml und Anzahl 1.',
    rowDetail: '{quantity} x {volume} ml bei {abv}%',
    standardUnits: "10-g-Einheiten",
    remove: 'Entfernen',
    byDrinkType: 'Nach Getränk:',
    breakdown: '{count} Getränke, {standard} Standardeinheiten, {uk} UK-Einheiten, {calories} Kalorien',
    addToTotal: "Zur Summe hinzufügen",
    savedPrefix: "Bisher",
    equivalents: { less: 'weniger als {number}', times: 'mal' },
  },
  fr: {
    drinks: { beer: 'Bière', wine: 'Vin', sparkling_wine: 'Vin pétillant', cider: 'Cidre', spirits: 'Spiritueux', cocktail: 'Cocktail', liqueur: 'Liqueur', fortified_wine: 'Vin fortifié', custom: 'Personnalisé' },
    incomplete: 'Incomplet',
    validation: {
      volumeMl: { missing: 'Indiquez le volume de la boisson en ml.', below: 'Le volume doit être supérieur à 0 ml.', above: 'Le volume ne peut pas dépasser {max} ml.' },
      abvPercent: { single: 'Indiquez un seul degré d’alcool, par exemple 4,5 %.', missing: 'Indiquez le degré d’alcool.', below: 'Le degré d’alcool ne peut pas être négatif.', above: 'Le degré d’alcool ne peut pas dépasser {max} %.' },
      quantity: { missing: 'Indiquez le nombre de boissons.', below: 'Indiquez au moins 1 boisson.', above: 'Indiquez au maximum {max} boissons.', whole: 'Indiquez un nombre entier de boissons.' },
    },
    totalEmpty: "Aucune boisson ajoutée pour le moment.",
    totalOptional: 'Facultatif : ajoutez la boisson ci-dessus pour estimer un total.',
    rounding: 'Le total est calculé avant arrondi.',
    languageNote: 'Les autres langues s’ouvrent dans un nouvel onglet. Votre calcul reste ici.',
    partial: 'Indiquez le volume bu. Pour la moitié de 500 ml, saisissez 250 ml et une quantité de 1.',
    rowDetail: '{quantity} x {volume} ml à {abv}%',
    standardUnits: "Unités de 10 g",
    remove: 'Supprimer',
    byDrinkType: 'Par type de boisson :',
    breakdown: '{count} boissons, {standard} unités standard, {uk} unités UK, {calories} calories',
    addToTotal: "Ajouter au total",
    savedPrefix: "Total",
    equivalents: { less: 'moins de {number}', times: 'fois' },
  },
  es: {
    drinks: { beer: 'Cerveza', wine: 'Vino', sparkling_wine: 'Espumoso', cider: 'Sidra', spirits: 'Destilados', cocktail: 'Cóctel', liqueur: 'Licor', fortified_wine: 'Vino fortificado', custom: 'Personalizado' },
    incomplete: 'Incompleto',
    validation: {
      volumeMl: { missing: 'Introduce el volumen de la bebida en ml.', below: 'El volumen debe ser mayor que 0 ml.', above: 'El volumen no puede superar los {max} ml.' },
      abvPercent: { single: 'Introduce una sola graduación alcohólica, por ejemplo, 4,5 %.', missing: 'Introduce la graduación alcohólica.', below: 'La graduación alcohólica no puede ser negativa.', above: 'La graduación alcohólica no puede superar el {max} %.' },
      quantity: { missing: 'Introduce el número de bebidas.', below: 'Introduce al menos 1 bebida.', above: 'Introduce como máximo {max} bebidas.', whole: 'Introduce un número entero de bebidas.' },
    },
    totalEmpty: "Aún no has añadido bebidas.",
    totalOptional: 'Voluntario: añade la bebida de arriba para estimar un total.',
    rounding: 'El total se calcula antes de redondear.',
    languageNote: 'Los demás idiomas se abren en otra pestaña. Tu cálculo se queda aquí.',
    partial: 'Indica el volumen que bebiste. Para la mitad de 500 ml, introduce 250 ml y una cantidad de 1.',
    rowDetail: '{quantity} x {volume} ml al {abv}%',
    standardUnits: "Unidades de 10 g",
    remove: 'Eliminar',
    byDrinkType: 'Por tipo de bebida:',
    breakdown: '{count} bebidas, {standard} unidades estándar, {uk} unidades UK, {calories} calorías',
    addToTotal: "Añadir al total",
    savedPrefix: "Total",
    equivalents: { less: 'menos de {number}', times: 'por' },
  },
  pt: {
    drinks: { beer: 'Cerveja', wine: 'Vinho', sparkling_wine: 'Espumante', cider: 'Cidra', spirits: 'Destilados', cocktail: 'Coquetel', liqueur: 'Licor', fortified_wine: 'Vinho fortificado', custom: 'Personalizado' },
    incomplete: 'Incompleto',
    validation: {
      volumeMl: { missing: 'Informe o volume da bebida em mL.', below: 'O volume deve ser maior que 0 mL.', above: 'O volume não pode passar de {max} mL.' },
      abvPercent: { single: 'Informe apenas um teor alcoólico, por exemplo, 4,5%.', missing: 'Informe o teor alcoólico.', below: 'O teor alcoólico não pode ser negativo.', above: 'O teor alcoólico não pode passar de {max}%.' },
      quantity: { missing: 'Informe a quantidade de bebidas.', below: 'Informe pelo menos 1 bebida.', above: 'Informe no máximo {max} bebidas.', whole: 'Informe um número inteiro de bebidas.' },
    },
    totalEmpty: "Nenhuma bebida adicionada ainda.",
    totalOptional: 'Opcional: adicione a bebida acima para estimar o total.',
    rounding: 'O total é calculado antes do arredondamento.',
    languageNote: 'Outros idiomas abrem em uma nova aba. Seu cálculo fica aqui.',
    partial: 'Informe o volume que você bebeu. Para metade de 500 mL, informe 250 mL e 1 na quantidade.',
    rowDetail: '{quantity} x {volume} mL a {abv}%',
    standardUnits: "Doses-padrão (10 g)",
    remove: 'Remover',
    byDrinkType: 'Por tipo de bebida:',
    breakdown: '{count} bebidas, {standard} doses-padrão, {uk} unidades do Reino Unido, {calories} calorias',
    addToTotal: "Adicionar ao total",
    savedPrefix: "Seu total",
    equivalents: { less: 'menos de {number}', times: 'vezes' },
  },
  'pt-pt': {
    drinks: { beer: 'Cerveja', wine: 'Vinho', sparkling_wine: 'Espumante', cider: 'Cidra', spirits: 'Destilados', cocktail: 'Coquetel', liqueur: 'Licor', fortified_wine: 'Vinho fortificado', custom: 'Personalizado' },
    incomplete: 'Incompleto',
    validation: {
      volumeMl: { missing: 'Indique o volume da bebida em mL.', below: 'O volume deve ser superior a 0 mL.', above: 'O volume não pode exceder {max} mL.' },
      abvPercent: { single: 'Indique apenas um teor alcoólico, por exemplo, 4,5%.', missing: 'Indique o teor alcoólico.', below: 'O teor alcoólico não pode ser negativo.', above: 'O teor alcoólico não pode exceder {max}%.' },
      quantity: { missing: 'Indique a quantidade de bebidas.', below: 'Indique pelo menos 1 bebida.', above: 'Indique no máximo {max} bebidas.', whole: 'Indique um número inteiro de bebidas.' },
    },
    totalEmpty: "Ainda não foram adicionadas bebidas.",
    totalOptional: 'Opcional: adicione a bebida acima para estimar o total.',
    rounding: 'O total é calculado antes do arredondamento.',
    languageNote: 'Outros idiomas abrem num novo separador. O cálculo fica aqui.',
    partial: 'Indique o volume que bebeu. Para metade de 500 mL, introduza 250 mL e 1 na quantidade.',
    rowDetail: '{quantity} x {volume} mL a {abv}%',
    standardUnits: "Unidades de bebida padrão (10 g)",
    remove: 'Remover',
    byDrinkType: 'Por tipo de bebida:',
    breakdown: '{count} bebidas, {standard} unidades de bebida padrão, {uk} unidades do Reino Unido, {calories} calorias',
    addToTotal: "Adicionar ao total",
    savedPrefix: "Total",
    equivalents: { less: 'menos de {number}', times: 'vezes' },
  },
  id: {
    drinks: { beer: 'Bir', wine: 'Anggur', sparkling_wine: 'Sparkling wine', cider: 'Sider', spirits: 'Minuman keras', cocktail: 'Koktail', liqueur: 'Liqueur', fortified_wine: 'Anggur fortifikasi', custom: 'Kustom' },
    incomplete: 'Belum lengkap',
    validation: {
      volumeMl: { missing: 'Masukkan volume minuman dalam ml.', below: 'Volume minuman harus lebih dari 0 ml.', above: 'Volume minuman maksimal {max} ml.' },
      abvPercent: { single: 'Masukkan satu nilai kadar alkohol, misalnya 4,5%.', missing: 'Masukkan kadar alkohol.', below: 'Kadar alkohol tidak boleh kurang dari 0%.', above: 'Kadar alkohol maksimal {max}%.' },
      quantity: { missing: 'Masukkan jumlah minuman.', below: 'Masukkan minimal 1 minuman.', above: 'Masukkan maksimal {max} minuman.', whole: 'Masukkan jumlah minuman dalam bilangan bulat.' },
    },
    totalEmpty: "Belum ada minuman yang ditambahkan.",
    totalOptional: 'Sukarela: tambahkan minuman di atas untuk memperkirakan total.',
    rounding: 'Total dihitung sebelum pembulatan.',
    languageNote: 'Bahasa lain terbuka di tab baru. Perhitunganmu tetap di sini.',
    partial: 'Masukkan volume yang diminum. Untuk setengah dari 500 ml, isi volume 250 ml dan jumlah 1.',
    rowDetail: '{quantity} x {volume} ml pada {abv}%',
    standardUnits: "Unit 10 g",
    remove: 'Hapus',
    byDrinkType: 'Menurut jenis minuman:',
    breakdown: '{count} minuman, {standard} unit standar, {uk} unit UK, {calories} kalori',
    addToTotal: "Tambahkan ke total",
    savedPrefix: "Total",
    equivalents: { less: 'kurang dari {number}', times: 'kali' },
  },
  it: {
    drinks: { beer: 'Birra', wine: 'Vino', sparkling_wine: 'Spumante', cider: 'Sidro', spirits: 'Superalcolici', cocktail: 'Cocktail', liqueur: 'Liquore', fortified_wine: 'Vino fortificato', custom: 'Personalizzato' },
    incomplete: 'Incompleto',
    validation: {
      volumeMl: { missing: 'Inserisci il volume della bevanda in ml.', below: 'Il volume deve essere superiore a 0 ml.', above: 'Il volume non può superare {max} ml.' },
      abvPercent: { single: 'Inserisci un solo grado alcolico, ad esempio 4,5%.', missing: 'Inserisci il grado alcolico.', below: 'Il grado alcolico non può essere negativo.', above: 'Il grado alcolico non può superare il {max}%.' },
      quantity: { missing: 'Inserisci il numero di bevande.', below: 'Inserisci almeno 1 bevanda.', above: 'Inserisci al massimo {max} bevande.', whole: 'Inserisci un numero intero di bevande.' },
    },
    totalEmpty: "Nessuna bevanda aggiunta.",
    totalOptional: 'Facoltativo: aggiungi la bevanda sopra per stimare un totale.',
    rounding: 'Il totale si calcola prima di arrotondare.',
    languageNote: 'Le altre lingue si aprono in una nuova scheda. Il tuo calcolo resta qui.',
    partial: 'Indica il volume bevuto. Per metà di 500 ml, inserisci 250 ml e quantità 1.',
    rowDetail: '{quantity} x {volume} ml al {abv}%',
    standardUnits: "Unità Mindrink (10 g)",
    italianUnits: 'UA italiane (12 g)',
    remove: 'Rimuovi',
    byDrinkType: 'Per tipo di bevanda:',
    breakdown: '{count} bevande, {standard} unità Mindrink (10 g), {calories} calorie dell’alcol',
    addToTotal: "Aggiungi al totale",
    savedPrefix: "Totale",
    equivalents: { less: 'meno di {number}', times: 'per' },
  },
  ja: {
    drinks: { beer: 'ビール', wine: 'ワイン', sparkling_wine: 'スパークリングワイン', cider: 'シードル', spirits: '蒸留酒', cocktail: 'カクテル', liqueur: 'リキュール', fortified_wine: '酒精強化ワイン', custom: 'その他（容量・度数を入力）' },
    incomplete: '未入力',
    validation: {
      volumeMl: { missing: '飲み物の容量を ml で入力してください。', below: '容量は 0 ml より大きい値を入力してください。', above: '容量は {max} ml 以下で入力してください。' },
      abvPercent: { single: 'アルコール度数は「4.5%」のように、数値を1つだけ入力してください。', missing: 'アルコール度数を入力してください。', below: 'アルコール度数は 0% 以上で入力してください。', above: 'アルコール度数は {max}% 以下で入力してください。' },
      quantity: { missing: '飲み物の数量を入力してください。', below: '飲み物の数量は 1 以上で入力してください。', above: '飲み物の数量は {max} 以下で入力してください。', whole: '飲み物の数量は整数で入力してください。' },
    },
    totalEmpty: "まだ飲み物が追加されていません。",
    totalOptional: '必要に応じて、上の飲み物を追加すると合計を確認できます。',
    rounding: '合計は四捨五入する前の値で計算します。',
    languageNote: '別の言語は新しいタブで開きます。計算内容はこのタブに残ります。',
    partial: '飲んだ量を入力してください。500 mlの半分なら、容量は250 ml、数量は1です。',
    rowDetail: '{volume} ml・{abv}% × {quantity}',
    standardUnits: "ドリンク（10 g）",
    remove: '削除',
    byDrinkType: '飲み物別:',
    breakdown: '数量{count}、{standard}ドリンク（10 g）、{uk} UK単位、アルコール由来のカロリー{calories}',
    addToTotal: "合計に追加",
    savedPrefix: "合計",
    equivalents: { less: '{number}未満', times: 'かける' },
  },
};

const locale = document.documentElement.lang.toLowerCase();
const language = locale.split('-')[0];
const edition = document.documentElement.dataset?.calculatorEdition;
const copy = LOCALES[locale] || LOCALES[language] || LOCALES.en;
const referenceGrams = CALCULATOR_REFERENCE_GRAMS_BY_LOCALE[language] || GLOBAL_STANDARD_DRINK_GRAMS;
const initialBeer = getDrinkPreset('beer', edition);

function t(template, values = {}) {
  return Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, value),
    template
  );
}

const calculatorState = {
  draftDrink: { drinkType: initialBeer.id, volumeMl: initialBeer.defaultVolumeMl, abvPercent: initialBeer.defaultAbvPercent, quantity: 1 },
  totalRows: [],
  invalidStrengthPaste: false,
  protectDraft: false,
  nextRowId: 1,
  lastCompletedDraftSignature: null,
};

// Localize the displayed string only. Saved inputs retain their original precision.
function localDecimal(value) {
  const text = String(value);
  return ['de', 'es', 'fr', 'id', 'it', 'pt'].includes(language) ? text.replace('.', ',') : text;
}

function formatNumber(value, decimals = 1) {
  if (value === null || value === undefined) return '';
  return localDecimal(value.toFixed(decimals));
}

function formatCalories(value) {
  if (value === null || value === undefined) return '';
  return Math.round(value).toString();
}

function unitNumber(value, positive, spoken = false) {
  if (!positive || value !== 0) return formatNumber(value);
  const number = formatNumber(0.1);
  return spoken ? t(copy.equivalents.less, { number }) : '<' + number;
}

function renderUnit(element, visible, spoken) {
  if (!element) return;
  element.textContent = visible;
  if (visible !== spoken) {
    element.setAttribute('role', 'img');
    element.setAttribute('aria-label', spoken);
  } else {
    element.removeAttribute('role');
    element.removeAttribute('aria-label');
  }
}

function setUnit(id, value, positive) {
  renderUnit(document.getElementById(id), unitNumber(value, positive), unitNumber(value, positive, true));
}

function formatUnitSummary(result, positive, spoken) {
  if (edition === 'uk') return `${unitNumber(result.ukUnits, positive, spoken)} UK units`;
  const mindrink = `${unitNumber(result.globalStandardDrinks, positive, spoken)} ${copy.standardUnits}`;
  return copy.italianUnits
    ? `${mindrink} · ${unitNumber(result.referenceUnits, positive, spoken)} ${copy.italianUnits}`
    : mindrink;
}

function generateRowId() {
  return `row-${calculatorState.nextRowId++}`;
}

function getDrinkLabel(drinkType) {
  return copy.drinks[drinkType] || getDrinkPreset(drinkType).label;
}

function canAddDraft(issues = validateCalculatorDraft(calculatorState.draftDrink)) {
  return !Object.values(issues).some(Boolean);
}

function renderValidation(issues) {
  const messages = [];
  for (const { field, id, max } of EDITOR_FIELDS) {
    const input = document.getElementById(id);
    const error = document.getElementById(`${id}-error`);
    if (!input || !error) continue;

    const quantity = calculatorState.draftDrink.quantity;
    const partial = field === 'quantity' && quantity > 0 && quantity <= max && !Number.isInteger(quantity);
    const message = partial ? (input.dataset?.partialMessage || copy.partial) : issues[field]
      ? t(copy.validation[field][issues[field]], { max: max.toLocaleString(language) }) : '';
    if (error.textContent !== message) error.textContent = message;
    error.hidden = !message;
    if (message) {
      input.setAttribute('aria-invalid', 'true');
      messages.push(message);
    } else {
      input.removeAttribute('aria-invalid');
    }
    const description = [message && error.id, field === 'volumeMl' && 'volume-hint'].filter(Boolean).join(' ');
    if (description) input.setAttribute('aria-describedby', description);
    else input.removeAttribute('aria-describedby');
  }

  const status = document.getElementById('selected-calculator-status');
  const announcement = messages.join(' ');
  if (status && status.textContent !== announcement) status.textContent = announcement;
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function syncEditorFields() {
  const draft = calculatorState.draftDrink;
  const type = document.getElementById('selected-drink-type');
  if (type) type.value = draft.servingLabel ? 'serving' : draft.drinkType;
  for (const { field, id } of EDITOR_FIELDS) {
    const input = document.getElementById(id);
    if (input) input.value = draft[field] ?? '';
  }
}

function unroundedAlcoholGrams({ volumeMl, abvPercent, quantity }) {
  return volumeMl * (abvPercent / 100) * ETHANOL_DENSITY_G_PER_ML * quantity;
}

function sumAlcoholGrams(rows) {
  // Kahan summation keeps repeated additions from shifting a half-tenth tie.
  let total = 0;
  let compensation = 0;
  for (const row of rows) {
    const grams = unroundedAlcoholGrams(row) - compensation;
    const next = total + grams;
    compensation = (next - total) - grams;
    total = next;
  }
  return total;
}

function fillEquivalentCards(prefix, alcoholGrams, positive) {
  const container = document.getElementById(prefix + 'equivalent-container');
  if (!container) return;
  container.hidden = alcoholGrams == null;
  if (container.hidden) return;

  const values = calculateEquivalents(alcoholGrams);
  const { less, times } = copy.equivalents;
  for (const [drink, value] of [
    ['beer', values.beer500mlAt5Percent],
    ['wine', values.wine750mlAt12Percent],
  ]) {
    const id = prefix + 'equivalent-' + drink;
    const card = document.getElementById(id + '-card');
    const title = card.querySelector('.equivalent-card-title').textContent;
    const volume = card.querySelector('.equivalent-amount span').textContent;
    // Each reference rounds independently. A true zero is still a numeric zero.
    const small = positive && value === 0;
    const number = formatNumber(small ? 0.1 : value);
    setText(id, (small ? '<' : '') + number);
    const spoken = small ? t(less, { number }) : number;
    card.setAttribute('aria-label', [title, spoken, times, volume].join(' '));
  }
}

// The sticky header can grow beyond the CSS scroll margin when the new-tab
// notice wraps. Keep the focus outline clear, including links above a heading.
function focusAndReveal(target, section = target, block = 'start') {
  target.focus({ preventScroll: true });
  section.scrollIntoView({ block, behavior: 'instant' });
  const header = document.querySelector('.header');
  if (!header) return;
  const top = Math.min(target.getBoundingClientRect().top, section.getBoundingClientRect().top);
  const clearance = top - header.getBoundingClientRect().bottom;
  if (clearance < 8) window.scrollBy({ top: clearance - 8, behavior: 'instant' });
}

// Native fragments work without scripts. While editing, leave the incoming
// guide fragment and history untouched and keep the origin in this document.
function setupUnitLinks() {
  const heading = document.querySelector('#what-are-units h2');
  const current = document.getElementById('current-unit-question');
  const back = document.querySelector('.unit-return');
  let origin;
  heading.tabIndex = -1;

  function follow(link, target) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      const destination = target();
      focusAndReveal(destination, destination.closest('.result-heading') || destination);
    });
  }

  for (const link of document.querySelectorAll('.unit-question')) {
    follow(link, () => {
      origin = link;
      return heading;
    });
  }
  follow(back, () => {
    const link = origin?.getClientRects().length ? origin : current;
    origin = null;
    return link;
  });
}

function renderDraftResults(syncFields = false) {
  if (syncFields) syncEditorFields();
  const draft = calculatorState.draftDrink;
  const issues = validateCalculatorDraft(draft);
  if (calculatorState.invalidStrengthPaste) issues.abvPercent = 'single';
  const valid = canAddDraft(issues);
  const result = valid ? calculateDrinkResult(draft, referenceGrams) : null;
  renderValidation(issues);

  const addButton = document.getElementById('total-add-row');
  if (addButton) addButton.disabled = !valid;

  // Once a row is saved, only the total can show a comparison, even if it is zero.
  const draftGrams = valid && !calculatorState.totalRows.length ? unroundedAlcoholGrams(draft) : null;
  // Valid volume and quantity are positive. Multiplying tiny values can underflow.
  const positive = valid && draft.abvPercent > 0;
  setUnit('selected-uk-units', result?.ukUnits, positive);
  setUnit('selected-global', result?.globalStandardDrinks, positive);
  setUnit('selected-italian', result?.referenceUnits, positive);
  setUnit('selected-us', result?.usStandardDrinks, positive);
  setText('selected-grams', formatNumber(result?.alcoholGrams));
  setText('selected-calories', formatCalories(result?.calories));
  fillEquivalentCards('', draftGrams, positive);
}

function renderTotalRows(totals) {
  const container = document.getElementById('total-rows');
  if (!container) return;

  const hasRows = calculatorState.totalRows.length > 0;
  container.hidden = !hasRows;
  container.innerHTML = '';
  if (!hasRows) return;

  let displayedTenths = 0;
  let italianTenths = 0;
  calculatorState.totalRows.forEach((row) => {
    const result = calculateDrinkResult(row, referenceGrams);
    const item = document.createElement('div');
    item.className = 'total-row drink-list-row';

    const name = document.createElement('span');
    name.className = 'drink-list-name';
    name.textContent = row.servingLabel || getDrinkLabel(row.drinkType);

    const detail = document.createElement('span');
    detail.className = 'drink-list-detail';
    detail.textContent = t(copy.rowDetail, {
      quantity: row.quantity ?? '-',
      volume: localDecimal(row.volumeMl ?? '-'),
      abv: localDecimal(row.abvPercent ?? '-'),
    });

    const units = document.createElement('span');
    units.className = 'drink-list-units';
    const positive = row.abvPercent > 0;
    displayedTenths += Math.round(10 * (edition === 'uk' ? result.ukUnits : result.globalStandardDrinks));
    italianTenths += Math.round(10 * result.referenceUnits);
    if (result.isValid) {
      renderUnit(units, formatUnitSummary(result, positive, false), formatUnitSummary(result, positive, true));
    } else {
      units.textContent = copy.incomplete;
    }

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'total-remove';
    remove.dataset.rowId = row.id;
    remove.textContent = copy.remove;

    item.append(name, detail, units, remove);
    container.appendChild(item);
  });
  const primary = edition === 'uk' ? totals.totalUkUnits : totals.totalGlobalStandardDrinks;
  if (totals.isValid && (displayedTenths !== Math.round(primary * 10) ||
      (language === 'it' && italianTenths !== Math.round(totals.totalReferenceUnits * 10)))) {
    const note = document.createElement('p');
    note.className = 'calculator-guide rounding-note';
    note.textContent = copy.rounding;
    container.appendChild(note);
  }
}

function renderTotalTotals(totals) {
  const hasRows = calculatorState.totalRows.length > 0;
  const grams = formatNumber(totals.totalAlcoholGrams);
  const summary = hasRows && totals.isValid ? `${copy.savedPrefix} ${grams} g` : '';
  setText('saved-amount', summary);
  setText('total-status', summary || copy.totalEmpty);

  const totalsContainer = document.getElementById('total-totals');
  if (!totalsContainer) return;

  if (!hasRows) {
    totalsContainer.hidden = true;
    fillEquivalentCards('total-', null);
    return;
  }

  const positive = calculatorState.totalRows.some(row => row.abvPercent > 0);
  const totalGrams = sumAlcoholGrams(calculatorState.totalRows);
  if (totals.isValid) {
    setUnit('total-global', totals.totalGlobalStandardDrinks, positive);
    setUnit('total-italian', totals.totalReferenceUnits, positive);
    setUnit('total-uk-units', totals.totalUkUnits, positive);
    setUnit('total-us', totals.totalUsStandardDrinks, positive);
    setText('total-grams', grams);
    setText('total-calories', formatCalories(totals.totalCalories));
  } else {
    ['total-global', 'total-italian', 'total-uk-units', 'total-us', 'total-grams', 'total-calories']
      .forEach((id) => setText(id, ''));
  }

  fillEquivalentCards('total-', totals.isValid && positive ? totalGrams : null, positive);
  totalsContainer.hidden = !totals.isValid;
}

function renderCalculator(syncFields = false) {
  renderDraftResults(syncFields);
  const totals = calculateTotals(calculatorState.totalRows, referenceGrams);
  renderTotalRows(totals);
  renderTotalTotals(totals);
}

// A guide can recreate its initial serving, but not subsequent edits or saved
// rows. Keep this document alive once the reader starts their own calculation.
let readingNotice;
let readingProtected = false;
function readingTabNote() {
  return document.querySelector('.calculator-guide .guide-tab-note');
}
function markReadingLink(link) {
  if (!link || link.pathname === location.pathname) return;
  const note = readingTabNote();
  link.target = '_blank';
  link.relList.add('noopener');
  if (note && !link.querySelector('.guide-tab-note')) {
    link.append(note.cloneNode(true));
  }
}
function restoreServingReturnNote() {
  if (!readingProtected) return;
  markReadingLink(document.querySelector('.serving-return:not([hidden])'));
}
function protectReadingLinks() {
  if (!readingNotice && !readingProtected) return;
  const links = document.querySelectorAll(
    '.serving-return:not([hidden]), #what-are-units p a[href], #faq a[href="/methodology.html"], .answer-cta a.cta-button, .logo-section a[href]'
  );
  for (const link of links) markReadingLink(link);
  readingProtected = true;
  readingNotice = null;
}

function updateDraft(updater, syncFields = false) {
  protectReadingLinks();
  analytics?.trackCalculatorStarted?.();
  calculatorState.protectDraft = true;
  updater(calculatorState.draftDrink);
  // Preserve the active editor's raw text and caret while typing, including
  // intermediate decimal values. Preset changes explicitly replace fields.
  renderDraftResults(syncFields);
}

function trackCompletedDraft() {
  if (!canAddDraft()) return;

  // The signature stays in page memory only and is never passed to analytics.
  const signature = JSON.stringify(calculatorState.draftDrink);
  if (signature === calculatorState.lastCompletedDraftSignature) return;
  calculatorState.lastCompletedDraftSignature = signature;
  analytics?.trackCalculationCompleted?.();
}

function addDraftToTotal() {
  analytics?.trackCalculatorStarted?.();
  if (!canAddDraft()) {
    renderDraftResults();
    return;
  }

  calculatorState.protectDraft = false;
  protectReadingLinks();
  calculatorState.totalRows.push({
    id: generateRowId(),
    ...calculatorState.draftDrink,
  });
  renderCalculator();
  trackCompletedDraft();
  analytics?.trackCalculatorTotalAdded?.();
}

function pasteStrength(event) {
  // Number inputs can silently strip separators before the input event.
  const raw = event.clipboardData?.getData('text/plain') ?? '';
  const single = raw.trim().replace(/[０-９．，％]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(',', '.').match(/^(-?(?:\d+(?:\.\d+)?|\.\d+))\s*%?$/);
  if (single && raw === single[1]) return; // Keep native editing for plain numbers.

  event.preventDefault();
  const input = event.currentTarget;
  input.value = single ? single[1] : '';
  calculatorState.invalidStrengthPaste = !single;
  updateDraft(draft => {
    draft.abvPercent = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : null;
  });
}

function setupEditorEvents() {
  const drinkSelect = document.getElementById('selected-drink-type');

  if (drinkSelect) {
    drinkSelect.innerHTML = WEBSITE_DRINK_PRESETS.map((preset) =>
      `<option value="${preset.id}">${getDrinkLabel(preset.id)}</option>`
    ).join('');

    drinkSelect.addEventListener('change', (event) => {
      updateDraft((draft) => {
        const preset = getDrinkPreset(event.target.value, edition);
        if (draft.servingLabel) {
          drinkSelect.querySelector('option[value="serving"]').remove();
          delete draft.servingLabel;
        }
        calculatorState.invalidStrengthPaste = false;
        draft.drinkType = preset.id;
        draft.volumeMl = preset.defaultVolumeMl;
        draft.abvPercent = preset.defaultAbvPercent;
      }, true);
      trackCompletedDraft();
    });
  }

  for (const { field, id } of EDITOR_FIELDS) {
    const input = document.getElementById(id);
    if (!input) continue;
    const error = document.createElement('span');
    error.id = `${id}-error`;
    error.className = 'calculator-field-error';
    error.hidden = true;
    input.after(error);

    if (field === 'abvPercent') input.addEventListener('paste', pasteStrength);
    input.addEventListener('input', () => {
      if (field === 'abvPercent') calculatorState.invalidStrengthPaste = false;
      updateDraft((draft) => {
        const value = input.valueAsNumber;
        draft[field] = Number.isFinite(value) ? value : null;
      });
    });
    input.addEventListener('change', trackCompletedDraft);
  }
}

function setupListEvents() {
  const addRowBtn = document.getElementById('total-add-row');
  const container = document.getElementById('total-rows');

  if (addRowBtn) {
    addRowBtn.setAttribute('aria-label', copy.addToTotal);
    addRowBtn.addEventListener('click', addDraftToTotal);
  }

  document.getElementById('edit-drink').addEventListener('click', () => {
    const picker = document.getElementById('selected-drink-type');
    picker.focus({ preventScroll: true });
    picker.scrollIntoView({ block: 'center', behavior: 'instant' });
  });

  if (container) {
    container.addEventListener('click', (event) => {
      const removeButton = event.target.closest('.total-remove');
      if (!removeButton) return;

      const index = calculatorState.totalRows.findIndex(row => row.id === removeButton.dataset.rowId);
      if (index < 0) return;
      calculatorState.totalRows.splice(index, 1);
      renderCalculator();

      const remaining = container.querySelectorAll('.total-remove');
      const next = remaining[index] || remaining[index - 1]
        || (addRowBtn.disabled ? document.getElementById('selected-drink-type') : addRowBtn);
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
  }
}

function setupCTAEvent() {
  const ctaBtn = document.querySelector('.answer-cta a, .answer-cta button');
  if (ctaBtn) {
    ctaBtn.addEventListener('click', () => {
      analytics?.trackAppCtaClicked?.('calculator_footer');
    });
  }
}

// Both the external guides and this page's examples provide typed serving data.
// Applying a serving is a prefill, not an edit or a saved drink.
function setServing({ type, ml, abv, label }) {
  const picker = document.getElementById('selected-drink-type');
  picker.querySelector('option[value="serving"]')?.remove();
  const draft = { drinkType: type, volumeMl: Number(ml), abvPercent: Number(abv), quantity: 1 };
  if (label) {
    draft.servingLabel = label;
    picker.add(new Option(label, 'serving'));
  }
  calculatorState.invalidStrengthPaste = false;
  calculatorState.draftDrink = draft;
}

function exampleButton(label, className) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  return button;
}

function focusExample(button, block = 'center') {
  focusAndReveal(button, button, block);
}

function setupCommonExamples() {
  const table = document.querySelector('.drink-examples table');
  if (!table) return;

  const labels = table.dataset;
  const guide = document.querySelector('.serving-return');
  const back = exampleButton(guide && !guide.hidden ? labels.localReturn : labels.return, 'example-back');
  back.hidden = true;
  if (guide) guide.after(back);
  else document.querySelector('.drink-editor').prepend(back);

  let selected;
  let pending;
  back.addEventListener('click', () => focusExample(selected));

  const column = document.createElement('th');
  column.scope = 'col';
  column.setAttribute('role', 'columnheader');
  column.textContent = labels.adjust;
  table.tHead.rows[0].append(column);

  // One movable choice row keeps the question beside the requested serving.
  const prompt = document.createElement('tr');
  prompt.className = 'example-choice';
  prompt.setAttribute('role', 'row');
  const cell = prompt.insertCell();
  cell.colSpan = 6;
  cell.setAttribute('role', 'cell');
  const question = document.createElement('p');
  question.id = 'replace-drink-question';
  question.textContent = labels.question;
  const keep = exampleButton(labels.keep, 'example-keep');
  const load = exampleButton(labels.load, 'example-load');
  for (const button of [keep, load]) button.setAttribute('aria-describedby', question.id);
  cell.append(question, keep, load);

  function dismiss() {
    pending?.setAttribute('aria-expanded', 'false');
    prompt.remove();
    pending = null;
  }

  function cancel() {
    const opener = pending;
    dismiss();
    focusExample(opener, 'nearest');
  }

  function apply(button) {
    dismiss();
    selected?.closest('tr').classList.remove('example-selected');
    selected = button;
    const row = selected.closest('tr');
    row.classList.add('example-selected');
    setServing(row.dataset);
    calculatorState.protectDraft = false;
    renderDraftResults(true);
    back.hidden = false;
    restoreServingReturnNote();
    focusAndReveal(back, guide && !guide.hidden ? guide : back);
  }

  // A reader can scroll back to the editor without answering the question.
  document.getElementById('total-add-row').addEventListener('click', () => {
    if (pending && !calculatorState.protectDraft) dismiss();
  });
  keep.addEventListener('click', cancel);
  load.addEventListener('click', () => apply(pending));
  table.addEventListener('keydown', event => {
    if (pending && event.key === 'Escape') {
      event.preventDefault();
      cancel();
    }
  });

  for (const row of table.tBodies[0].rows) {
    const button = exampleButton(labels.adjust, 'example-adjust');
    button.setAttribute('aria-label', labels.adjust + ' · ' + row.cells[0].textContent.trim());
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => {
      if (!calculatorState.protectDraft) return apply(button);
      dismiss();
      pending = button;
      button.setAttribute('aria-expanded', 'true');
      row.after(prompt);
      focusExample(keep, 'nearest');
    });
    const action = row.insertCell();
    action.className = 'example-action';
    action.setAttribute('role', 'cell');
    action.append(button);
  }
}

// Only fixed targets in this edition can seed a fresh document. A later
// hash change, history restore or render must never replace a reader's edits.
function loadServingExample() {
  const target = document.getElementById(location.hash.slice(1));
  if (!target?.matches('.drink-editor > .serving-target')) return;

  setServing(target.dataset);
  calculatorState.protectDraft = true;
  const back = document.querySelector('.serving-return');
  if (target.id.startsWith('compare-')) {
    const note = back.querySelector('.guide-tab-note');
    back.href = back.dataset.guide;
    back.replaceChildren(back.querySelector('span'), ' ' + back.dataset.guideLabel);
    if (note) back.append(note);
  }
  // Shared guides may have a different row ID or only a matching section.
  back.hash = target.dataset.returnId || target.id;
  back.hidden = false;
  restoreServingReturnNote();
}

// On history traversal without a cached document the browser can restore
// form controls after initialization. Reconcile without emitting user events.
function restoreEditor(event) {
  if (event.persisted) return;
  const draft = calculatorState.draftDrink;
  const picker = document.getElementById('selected-drink-type');
  const restored = picker.value !== (draft.servingLabel ? 'serving' : draft.drinkType)
    || EDITOR_FIELDS.some(({ field, id }) => document.getElementById(id).valueAsNumber !== draft[field]);
  if (!restored && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') return;
  calculatorState.protectDraft = true;
  protectReadingLinks();
  if (picker.value !== 'serving') {
    draft.drinkType = picker.value;
    delete draft.servingLabel;
    picker.querySelector('option[value="serving"]')?.remove();
  }
  for (const { field, id } of EDITOR_FIELDS) {
    const value = document.getElementById(id).valueAsNumber;
    draft[field] = Number.isFinite(value) ? value : null;
  }
  renderDraftResults();
}

// Keep private inputs in this document. A translated page starts independently.
function setupLanguageLinks() {
  const menu = document.querySelector('.language-dropdown');
  if (!menu) return;
  const note = document.createElement('small');
  note.id = 'calculator-language-note';
  note.textContent = copy.languageNote;
  note.style.cssText = 'display:block;padding:4px 14px;max-width:16rem;line-height:1.4';
  const options = menu.querySelector('.language-menu');
  const summary = menu.querySelector('summary');
  summary.addEventListener('click', () => {
    if (menu.open) return;
    const keep = calculatorState.totalRows.length > 0 || calculatorState.protectDraft;
    if (keep) options.prepend(note);
    else note.remove();
    for (const link of options.querySelectorAll('a:not([aria-current])')) {
      if (keep) {
        link.target = '_blank';
        link.rel = 'noopener';
        link.setAttribute('aria-describedby', note.id);
      } else {
        link.removeAttribute('target');
        link.removeAttribute('rel');
        link.removeAttribute('aria-describedby');
      }
    }
  });
  options.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link) return;
    if (link.hasAttribute('aria-current')) event.preventDefault();
    // The global navigation closes the menu after the click bubbles.
    requestAnimationFrame(() => {
      const button = document.querySelector('.menu-toggle');
      const control = button.offsetWidth ? button : summary;
      control.focus({ preventScroll: true });
    });
  });
}

function initCalculator() {
  setupLanguageLinks();
  import('/scripts/analytics.js?v=analytics-20261216')
    .then(module => { analytics = module; })
    .catch(() => { /* Optional. Keep calculations local when unavailable. */ });
  setupEditorEvents();
  loadServingExample();
  readingNotice = document.querySelector('.calculator-guide .guide-tab-note');
  window.addEventListener('pageshow', restoreEditor, { once: true });
  setupListEvents();
  setupCTAEvent();
  renderCalculator(true);
  setupCommonExamples();
  setupUnitLinks();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCalculator);
} else {
  initCalculator();
}
