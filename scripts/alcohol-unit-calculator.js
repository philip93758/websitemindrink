import { WEBSITE_DRINK_PRESETS, getDrinkPreset } from '/shared/alcohol/drinks.js?v=calculator-20261130';
import {
  calculateDrinkResult,
  calculateEquivalents,
  calculateTotals,
  validateCalculatorDraft,
} from '/shared/alcohol/formulas.js?v=calculator-20261209';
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
    rowDetail: '{quantity} x {volume}ml at {abv}%',
    standardUnits: "10 g units",
    remove: 'Remove',
    byDrinkType: 'By drink type:',
    breakdown: '{count} drinks, {standard} standard units, {uk} UK units, {calories} calories',
    addToTotal: "Add to total",
    savedPrefix: "So far",
    equivalents: {
      heading: 'Equivalent to',
      beerTitle: 'Pint of beer',
      beerSubtitle: '500ml 5%',
      wineTitle: 'Bottle of wine',
      wineSubtitle: '750ml 12%',
    },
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
    rowDetail: '{quantity} x {volume} ml bei {abv}%',
    standardUnits: "10-g-Einheiten",
    remove: 'Entfernen',
    byDrinkType: 'Nach Getränk:',
    breakdown: '{count} Getränke, {standard} Standardeinheiten, {uk} UK-Einheiten, {calories} Kalorien',
    addToTotal: "Zur Summe hinzufügen",
    savedPrefix: "Bisher",
    equivalents: {
      heading: 'Entspricht',
      beerTitle: 'Bierglas',
      beerSubtitle: '500ml 5%',
      wineTitle: 'Weinflasche',
      wineSubtitle: '750ml 12%',
    },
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
    rowDetail: '{quantity} x {volume} ml à {abv}%',
    standardUnits: "Unités de 10 g",
    remove: 'Supprimer',
    byDrinkType: 'Par type de boisson :',
    breakdown: '{count} boissons, {standard} unités standard, {uk} unités UK, {calories} calories',
    addToTotal: "Ajouter au total",
    savedPrefix: "Total",
    equivalents: {
      heading: 'Équivaut à',
      beerTitle: 'Pinte de bière',
      beerSubtitle: '500ml 5%',
      wineTitle: 'Bouteille de vin',
      wineSubtitle: '750ml 12%',
    },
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
    rowDetail: '{quantity} x {volume} ml al {abv}%',
    standardUnits: "Unidades de 10 g",
    remove: 'Eliminar',
    byDrinkType: 'Por tipo de bebida:',
    breakdown: '{count} bebidas, {standard} unidades estándar, {uk} unidades UK, {calories} calorías',
    addToTotal: "Añadir al total",
    savedPrefix: "Total",
    equivalents: {
      heading: 'Equivalente a',
      beerTitle: 'Pinta de cerveza',
      beerSubtitle: '500ml 5%',
      wineTitle: 'Botella de vino',
      wineSubtitle: '750ml 12%',
    },
  },
  pt: {
    drinks: { beer: 'Cerveja', wine: 'Vinho', sparkling_wine: 'Espumante', cider: 'Cidra', spirits: 'Destilados', cocktail: 'Coquetel', liqueur: 'Licor', fortified_wine: 'Vinho fortificado', custom: 'Personalizado' },
    incomplete: 'Incompleto',
    validation: {
      volumeMl: { missing: 'Informe o volume da bebida em ml.', below: 'O volume deve ser maior que 0 ml.', above: 'O volume não pode passar de {max} ml.' },
      abvPercent: { single: 'Indique apenas um teor alcoólico, por exemplo, 4,5%.', missing: 'Informe o teor alcoólico.', below: 'O teor alcoólico não pode ser negativo.', above: 'O teor alcoólico não pode passar de {max}%.' },
      quantity: { missing: 'Informe a quantidade de bebidas.', below: 'Informe pelo menos 1 bebida.', above: 'Informe no máximo {max} bebidas.', whole: 'Informe um número inteiro de bebidas.' },
    },
    totalEmpty: "Nenhuma bebida adicionada ainda.",
    totalOptional: 'Voluntário: adicione a bebida acima para estimar um total.',
    rowDetail: '{quantity} x {volume} ml a {abv}%',
    standardUnits: "Unidades de 10 g",
    remove: 'Remover',
    byDrinkType: 'Por tipo de bebida:',
    breakdown: '{count} bebidas, {standard} unidades padrão, {uk} unidades UK, {calories} calorias',
    addToTotal: "Somar ao total",
    savedPrefix: "Total",
    equivalents: {
      heading: 'Equivalente a',
      beerTitle: 'Copo de cerveja',
      beerSubtitle: '500ml 5%',
      wineTitle: 'Garrafa de vinho',
      wineSubtitle: '750ml 12%',
    },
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
    rowDetail: '{quantity} x {volume} ml pada {abv}%',
    standardUnits: "Unit 10 g",
    remove: 'Hapus',
    byDrinkType: 'Menurut jenis minuman:',
    breakdown: '{count} minuman, {standard} unit standar, {uk} unit UK, {calories} kalori',
    addToTotal: "Tambahkan ke total",
    savedPrefix: "Total",
    equivalents: {
      heading: 'Setara dengan',
      beerTitle: 'Gelas bir',
      beerSubtitle: '500ml 5%',
      wineTitle: 'Botol anggur',
      wineSubtitle: '750ml 12%',
    },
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
    rowDetail: '{quantity} x {volume} ml al {abv}%',
    standardUnits: "Unità Mindrink (10 g)",
    italianUnits: 'UA italiane (12 g)',
    remove: 'Rimuovi',
    byDrinkType: 'Per tipo di bevanda:',
    breakdown: '{count} bevande, {standard} unità Mindrink (10 g), {calories} calorie dell’alcol',
    addToTotal: "Aggiungi al totale",
    savedPrefix: "Totale",
    equivalents: {
      heading: 'Equivalente a',
      beerTitle: 'Pinta di birra',
      beerSubtitle: '500ml 5%',
      wineTitle: 'Bottiglia di vino',
      wineSubtitle: '750ml 12%',
    },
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
    rowDetail: '{volume} ml・{abv}% × {quantity}',
    standardUnits: "ドリンク（10 g）",
    remove: '削除',
    byDrinkType: '飲み物別:',
    breakdown: '数量{count}、{standard}ドリンク（10 g）、{uk} UK単位、アルコール由来のカロリー{calories}',
    addToTotal: "合計に追加",
    savedPrefix: "合計",
    equivalents: {
      heading: '換算すると',
      beerTitle: 'ビール500 ml分',
      beerSubtitle: 'アルコール度数5%',
      wineTitle: 'ワイン1本',
      wineSubtitle: '750 ml・アルコール度数12%',
    },
  },
};

const language = document.documentElement.lang.split('-')[0];
const edition = document.documentElement.dataset?.calculatorEdition;
const copy = LOCALES[language] || LOCALES.en;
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

function formatNumber(value, decimals = 1) {
  if (value === null || value === undefined) return '';
  const formatted = value.toFixed(decimals);
  return document.documentElement.lang === 'it' ? formatted.replace('.', ',') : formatted;
}

function formatCalories(value) {
  if (value === null || value === undefined) return '';
  return Math.round(value).toString();
}

function formatUnitSummary(result) {
  if (edition === 'uk') return `${formatNumber(result.ukUnits)} UK units`;
  const mindrink = `${formatNumber(result.globalStandardDrinks)} ${copy.standardUnits}`;
  return copy.italianUnits
    ? `${mindrink} · ${formatNumber(result.referenceUnits)} ${copy.italianUnits}`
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

    const message = issues[field] ? t(copy.validation[field][issues[field]], { max: max.toLocaleString(language) }) : '';
    if (error.textContent !== message) error.textContent = message;
    error.hidden = !message;
    if (message) {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', error.id);
      messages.push(message);
    } else {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }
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

function fillEquivalentCards(ids, alcoholGrams, visible) {
  const container = document.getElementById(ids.container);
  if (!container) return;

  if (!visible || alcoholGrams == null) {
    container.hidden = true;
    return;
  }

  const equiv = calculateEquivalents(alcoholGrams);
  const equivalents = copy.equivalents;

  const labelEl = document.getElementById(ids.label);
  if (labelEl) {
    labelEl.textContent = equivalents.heading;
  }

  const beerValueEl = document.getElementById(ids.beer);
  const beerTitleEl = document.getElementById(ids.beerTitle);
  const beerSubtitleEl = document.getElementById(ids.beerSubtitle);
  const beerCard = document.getElementById(ids.beerCard);
  if (beerValueEl && beerTitleEl && beerSubtitleEl) {
    const beerValue = equiv.beer500mlAt5Percent !== null ? equiv.beer500mlAt5Percent.toFixed(1) : '';
    beerValueEl.textContent = beerValue;
    // The shared comparison is always 500 mL at 5%, even on the UK pint preset.
    beerTitleEl.textContent = edition === 'uk' ? 'Bottle of beer' : equivalents.beerTitle;
    beerSubtitleEl.textContent = equivalents.beerSubtitle;
    if (beerCard) {
      beerCard.setAttribute(
        'aria-label',
        `${beerValue} ${beerTitleEl.textContent}, ${beerSubtitleEl.textContent}`
      );
    }
  }

  const wineValueEl = document.getElementById(ids.wine);
  const wineTitleEl = document.getElementById(ids.wineTitle);
  const wineSubtitleEl = document.getElementById(ids.wineSubtitle);
  const wineCard = document.getElementById(ids.wineCard);
  if (wineValueEl && wineTitleEl && wineSubtitleEl) {
    const wineValue = equiv.wine750mlAt12Percent !== null ? equiv.wine750mlAt12Percent.toFixed(1) : '';
    wineValueEl.textContent = wineValue;
    wineTitleEl.textContent = equivalents.wineTitle;
    wineSubtitleEl.textContent = equivalents.wineSubtitle;
    if (wineCard) {
      wineCard.setAttribute(
        'aria-label',
        `${wineValue} ${wineTitleEl.textContent}, ${wineSubtitleEl.textContent}`
      );
    }
  }

  container.hidden = false;
}

function renderEquivalents(visible) {
  fillEquivalentCards(
    {
      container: 'equivalent-container',
      label: 'equivalent-heading',
      beer: 'equivalent-beer',
      beerTitle: 'equivalent-beer-title',
      beerSubtitle: 'equivalent-beer-subtitle',
      beerCard: 'equivalent-beer-card',
      wine: 'equivalent-wine',
      wineTitle: 'equivalent-wine-title',
      wineSubtitle: 'equivalent-wine-subtitle',
      wineCard: 'equivalent-wine-card',
    },
    visible ? unroundedAlcoholGrams(calculatorState.draftDrink) : null,
    visible
  );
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

  setText('selected-uk-units', formatNumber(result?.ukUnits));
  setText('selected-global', formatNumber(result?.globalStandardDrinks));
  setText('selected-italian', formatNumber(result?.referenceUnits));
  setText('selected-us', formatNumber(result?.usStandardDrinks));
  setText('selected-grams', formatNumber(result?.alcoholGrams));
  setText('selected-calories', formatCalories(result?.calories));
  renderEquivalents(valid);
}

function renderTotalRows() {
  const container = document.getElementById('total-rows');
  if (!container) return;

  const hasRows = calculatorState.totalRows.length > 0;
  container.hidden = !hasRows;
  container.innerHTML = '';
  if (!hasRows) return;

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
      volume: row.volumeMl ?? '-',
      abv: row.abvPercent ?? '-',
    });

    const units = document.createElement('span');
    units.className = 'drink-list-units';
    units.textContent = result.isValid
      ? formatUnitSummary(result)
      : copy.incomplete;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'total-remove';
    remove.dataset.rowId = row.id;
    remove.textContent = copy.remove;

    item.append(name, detail, units, remove);
    container.appendChild(item);
  });
}

const TOTAL_EQUIVALENT_IDS = {
  container: 'total-equivalent-container',
  label: 'total-equivalent-label',
  beer: 'total-equivalent-beer',
  beerTitle: 'total-equivalent-beer-title',
  beerSubtitle: 'total-equivalent-beer-subtitle',
  beerCard: 'total-equivalent-beer-card',
  wine: 'total-equivalent-wine',
  wineTitle: 'total-equivalent-wine-title',
  wineSubtitle: 'total-equivalent-wine-subtitle',
  wineCard: 'total-equivalent-wine-card',
};

function renderTotalTotals() {
  const hasRows = calculatorState.totalRows.length > 0;
  const totals = calculateTotals(calculatorState.totalRows, referenceGrams);
  const grams = formatNumber(totals.totalAlcoholGrams);
  const summary = hasRows && totals.isValid ? `${copy.savedPrefix} ${grams} g` : '';
  setText('saved-amount', summary);
  setText('total-status', summary || copy.totalEmpty);
  document.getElementById('equivalent-context').hidden = !hasRows;

  const totalsContainer = document.getElementById('total-totals');
  if (!totalsContainer) return;

  if (!hasRows) {
    totalsContainer.hidden = true;
    fillEquivalentCards(TOTAL_EQUIVALENT_IDS, null, false);
    return;
  }

  if (totals.isValid) {
    setText('total-global', formatNumber(totals.totalGlobalStandardDrinks));
    setText('total-italian', formatNumber(totals.totalReferenceUnits));
    setText('total-uk-units', formatNumber(totals.totalUkUnits));
    setText('total-us', formatNumber(totals.totalUsStandardDrinks));
    setText('total-grams', grams);
    setText('total-calories', formatCalories(totals.totalCalories));
  } else {
    ['total-global', 'total-italian', 'total-uk-units', 'total-us', 'total-grams', 'total-calories']
      .forEach((id) => setText(id, ''));
  }

  const totalGrams = calculatorState.totalRows.reduce((sum, row) => sum + unroundedAlcoholGrams(row), 0);

  fillEquivalentCards(
    TOTAL_EQUIVALENT_IDS,
    totalGrams,
    totals.isValid && totalGrams > 0
  );

  totalsContainer.hidden = !totals.isValid;
}

function renderSavedDrinks() {
  renderTotalRows();
  renderTotalTotals();
}

function updateDraft(updater, syncFields = false) {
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
  calculatorState.totalRows.push({
    id: generateRowId(),
    ...calculatorState.draftDrink,
  });
  renderSavedDrinks();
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
      renderSavedDrinks();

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
  button.focus({ preventScroll: true });
  button.scrollIntoView({ block, behavior: 'instant' });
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
    focusExample(back, 'start');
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
    back.href = back.dataset.guide;
    back.replaceChildren(back.querySelector('span'), ' ' + back.dataset.guideLabel);
  }
  back.hash = target.id;
  back.hidden = false;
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

function initCalculator() {
  import('/scripts/analytics.js?v=analytics-20261216')
    .then(module => { analytics = module; })
    .catch(() => { /* Optional. Keep calculations local when unavailable. */ });
  setupEditorEvents();
  loadServingExample();
  window.addEventListener('pageshow', restoreEditor, { once: true });
  setupListEvents();
  setupCTAEvent();
  renderDraftResults(true);
  renderSavedDrinks();
  setupCommonExamples();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCalculator);
} else {
  initCalculator();
}
