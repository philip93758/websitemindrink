import { WEBSITE_DRINK_PRESETS, getDrinkPreset } from '/shared/alcohol/drinks.js?v=calculator-20261130';
import {
  calculateDrinkResult,
  calculateEquivalents,
  calculateTotals,
} from '/shared/alcohol/formulas.js?v=calculator-20261012it';
import {
  trackAppCtaClicked,
  trackAppCtaViewed,
  trackCalculationCompleted,
  trackCalculatorStarted,
  trackCalculatorTotalAdded,
} from '/scripts/analytics.js?v=analytics-20261107b';
import { observeCtaExposure } from '/scripts/analytics-cta.js?v=analytics-20261107b';
import {
  ETHANOL_DENSITY_G_PER_ML,
  GLOBAL_STANDARD_DRINK_GRAMS,
  CALCULATOR_REFERENCE_GRAMS_BY_LOCALE,
  MAX_ABV_PERCENT,
  MAX_QUANTITY,
  MAX_VOLUME_ML,
} from '/shared/alcohol/constants.js?v=calculator-20261012it';

const MIN_ADD_QUANTITY = 1;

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
    enterDetails: 'Enter drink details to see results.',
    limits: 'Use volume up to {volume}ml, ABV up to {abv}%, and quantity up to {quantity}.',
    totalEmpty: "No drinks added yet.",
    totalOptional: 'Optional: add the drink above to estimate a total.',
    rowDetail: '{quantity} x {volume}ml at {abv}%',
    standardUnits: "10 g units",
    remove: 'Remove',
    byDrinkType: 'By drink type:',
    breakdown: '{count} drinks, {standard} standard units, {uk} UK units, {calories} calories',
    totalIncomplete: 'Some rows need volume, ABV, and quantity before they count.',
    addToTotal: "Add this drink to total",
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
    enterDetails: 'Getränkedaten eingeben, um Ergebnisse zu sehen.',
    limits: 'Nutze höchstens {volume} ml, {abv}% ABV und Menge {quantity}.',
    totalEmpty: "Noch keine Getränke hinzugefügt.",
    totalOptional: 'Freiwillig: Füge das Getränk oben hinzu, um eine Gesamtsumme zu schätzen.',
    rowDetail: '{quantity} x {volume} ml bei {abv}%',
    standardUnits: "10-g-Einheiten",
    remove: 'Entfernen',
    byDrinkType: 'Nach Getränk:',
    breakdown: '{count} Getränke, {standard} Standardeinheiten, {uk} UK-Einheiten, {calories} Kalorien',
    totalIncomplete: 'Einige Zeilen brauchen Volumen, ABV und Anzahl.',
    addToTotal: "Dieses Getränk zur Summe hinzufügen",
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
    enterDetails: 'Saisissez les détails de la boisson pour voir les résultats.',
    limits: 'Utilisez jusqu’à {volume} ml, {abv}% ABV et une quantité de {quantity}.',
    totalEmpty: "Aucune boisson ajoutée pour le moment.",
    totalOptional: 'Facultatif : ajoutez la boisson ci-dessus pour estimer un total.',
    rowDetail: '{quantity} x {volume} ml à {abv}%',
    standardUnits: "Unités de 10 g",
    remove: 'Supprimer',
    byDrinkType: 'Par type de boisson :',
    breakdown: '{count} boissons, {standard} unités standard, {uk} unités UK, {calories} calories',
    totalIncomplete: 'Certaines lignes ont besoin du volume, de l’ABV et de la quantité.',
    addToTotal: "Ajouter cette boisson au total",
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
    enterDetails: 'Introduce los datos de la bebida para ver resultados.',
    limits: 'Usa hasta {volume} ml, {abv}% ABV y cantidad {quantity}.',
    totalEmpty: "Aún no has añadido bebidas.",
    totalOptional: 'Voluntario: añade la bebida de arriba para estimar un total.',
    rowDetail: '{quantity} x {volume} ml al {abv}%',
    standardUnits: "Unidades de 10 g",
    remove: 'Eliminar',
    byDrinkType: 'Por tipo de bebida:',
    breakdown: '{count} bebidas, {standard} unidades estándar, {uk} unidades UK, {calories} calorías',
    totalIncomplete: 'Algunas filas necesitan volumen, ABV y cantidad.',
    addToTotal: "Añadir esta bebida al total",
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
    enterDetails: 'Insira os dados da bebida para ver os resultados.',
    limits: 'Use até {volume} ml, {abv}% ABV e quantidade {quantity}.',
    totalEmpty: "Nenhuma bebida adicionada ainda.",
    totalOptional: 'Voluntário: adicione a bebida acima para estimar um total.',
    rowDetail: '{quantity} x {volume} ml a {abv}%',
    standardUnits: "Unidades de 10 g",
    remove: 'Remover',
    byDrinkType: 'Por tipo de bebida:',
    breakdown: '{count} bebidas, {standard} unidades padrão, {uk} unidades UK, {calories} calorias',
    totalIncomplete: 'Algumas linhas precisam de volume, ABV e quantidade.',
    addToTotal: "Adicionar esta bebida ao total",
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
    enterDetails: 'Masukkan detail minuman untuk melihat hasil.',
    limits: 'Gunakan maksimal {volume} ml, ABV {abv}%, dan jumlah {quantity}.',
    totalEmpty: "Belum ada minuman yang ditambahkan.",
    totalOptional: 'Sukarela: tambahkan minuman di atas untuk memperkirakan total.',
    rowDetail: '{quantity} x {volume} ml pada {abv}%',
    standardUnits: "Unit 10 g",
    remove: 'Hapus',
    byDrinkType: 'Menurut jenis minuman:',
    breakdown: '{count} minuman, {standard} unit standar, {uk} unit UK, {calories} kalori',
    totalIncomplete: 'Beberapa baris membutuhkan volume, ABV, dan jumlah.',
    addToTotal: "Tambahkan minuman ini ke total",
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
    enterDetails: 'Inserisci i dettagli della bevanda per vedere i risultati.',
    limits: 'Usa fino a {volume} ml, {abv}% ABV e quantità {quantity}.',
    totalEmpty: "Nessuna bevanda aggiunta.",
    totalOptional: 'Facoltativo: aggiungi la bevanda sopra per stimare un totale.',
    rowDetail: '{quantity} x {volume} ml al {abv}%',
    standardUnits: "Unità Mindrink (10 g)",
    italianUnits: 'UA italiane (12 g)',
    remove: 'Rimuovi',
    byDrinkType: 'Per tipo di bevanda:',
    breakdown: '{count} bevande, {standard} unità Mindrink (10 g), {calories} calorie dell’alcol',
    totalIncomplete: 'Alcune righe richiedono volume, ABV e quantità.',
    addToTotal: "Aggiungi questa bevanda al totale",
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
    enterDetails: '結果を見るには飲み物の詳細を入力してください。',
    limits: '容量は{volume} mlまで、アルコール度数は{abv}%まで、数量は{quantity}までです。',
    totalEmpty: "まだ飲み物が追加されていません。",
    totalOptional: '必要に応じて、上の飲み物を追加すると合計を確認できます。',
    rowDetail: '{volume} ml・{abv}% × {quantity}',
    standardUnits: "ドリンク（10 g）",
    remove: '削除',
    byDrinkType: '飲み物別:',
    breakdown: '数量{count}、{standard}ドリンク（10 g）、{uk} UK単位、アルコール由来のカロリー{calories}',
    totalIncomplete: '一部の行で容量、アルコール度数、数量を確認してください。',
    addToTotal: "この飲み物を合計に追加",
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

function getInputHint({ volumeMl, abvPercent, quantity }) {
  if (volumeMl === null || volumeMl === '' || abvPercent === null || abvPercent === '' || quantity === null || quantity === '') {
    return copy.enterDetails;
  }

  if (quantity < MIN_ADD_QUANTITY || !Number.isInteger(quantity)) {
    return copy.enterDetails;
  }

  if (
    volumeMl < 0 ||
    abvPercent < 0 ||
    quantity < 0 ||
    volumeMl > MAX_VOLUME_ML ||
    abvPercent > MAX_ABV_PERCENT ||
    quantity > MAX_QUANTITY
  ) {
    return t(copy.limits, { volume: MAX_VOLUME_ML, abv: MAX_ABV_PERCENT, quantity: MAX_QUANTITY });
  }

  return '';
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function syncEditorFields() {
  const fields = {
    type: document.getElementById('selected-drink-type'),
    volume: document.getElementById('selected-volume'),
    abv: document.getElementById('selected-abv'),
    quantity: document.getElementById('selected-quantity'),
  };
  const draft = calculatorState.draftDrink;

  if (fields.type) fields.type.value = draft.drinkType;
  if (fields.volume) fields.volume.value = draft.volumeMl ?? '';
  if (fields.abv) fields.abv.value = draft.abvPercent ?? '';
  if (fields.quantity) fields.quantity.value = draft.quantity ?? '';
}

function unroundedAlcoholGrams(drink) {
  const volumeMl = Number(drink.volumeMl);
  const abvPercent = Number(drink.abvPercent);
  const quantity = Number(drink.quantity);

  if (!Number.isFinite(volumeMl) || !Number.isFinite(abvPercent) || !Number.isFinite(quantity)) {
    return null;
  }
  if (volumeMl < 0 || abvPercent < 0 || quantity < MIN_ADD_QUANTITY) {
    return null;
  }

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

function renderEquivalents() {
  const draft = calculatorState.draftDrink;
  const result = calculateDrinkResult(draft, referenceGrams);
  const hint = getInputHint(draft);
  fillEquivalentCards(
    {
      container: 'equivalent-container',
      label: 'equivalent-label',
      beer: 'equivalent-beer',
      beerTitle: 'equivalent-beer-title',
      beerSubtitle: 'equivalent-beer-subtitle',
      beerCard: 'equivalent-beer-card',
      wine: 'equivalent-wine',
      wineTitle: 'equivalent-wine-title',
      wineSubtitle: 'equivalent-wine-subtitle',
      wineCard: 'equivalent-wine-card',
    },
    unroundedAlcoholGrams(draft),
    result.isValid && hint === ''
  );
}

function renderDraftResults() {
  const draft = calculatorState.draftDrink;
  const hint = getInputHint(draft);
  const result = calculateDrinkResult(draft, referenceGrams);
  const statusEl = document.getElementById('selected-calculator-status');
  const resultIds = [
    'selected-uk-units',
    'selected-italian',
    'selected-global',
    'selected-us',
    'selected-grams',
    'selected-calories',
  ];

  if (statusEl) {
    statusEl.textContent = hint;
    statusEl.hidden = hint === '';
  }

  if (!result.isValid || hint !== '') {
    resultIds.forEach((id) => setText(id, ''));
    renderEquivalents();
    return;
  }

  setText('selected-uk-units', formatNumber(result.ukUnits));
  setText('selected-global', formatNumber(result.globalStandardDrinks));
  setText('selected-italian', formatNumber(result.referenceUnits));
  setText('selected-us', formatNumber(result.usStandardDrinks));
  setText('selected-grams', formatNumber(result.alcoholGrams));
  setText('selected-calories', formatCalories(result.calories));
  renderEquivalents();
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
    name.textContent = getDrinkLabel(row.drinkType);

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
  const emptyState = document.getElementById('total-empty');
  if (emptyState) {
    emptyState.textContent = copy.totalEmpty;
    emptyState.hidden = hasRows;
  }
  const totals = calculateTotals(calculatorState.totalRows, referenceGrams);
  const rowHints = calculatorState.totalRows.map(getInputHint).filter(Boolean);
  const blockingHint = rowHints.find((message) => message !== copy.enterDetails) || '';
  const totalHint = blockingHint ||
    (!totals.isValid && rowHints.length > 0 ? copy.totalIncomplete : '');

  const totalsContainer = document.getElementById('total-totals');
  if (!totalsContainer) return;

  if (!hasRows) {
    totalsContainer.hidden = true;
    fillEquivalentCards(TOTAL_EQUIVALENT_IDS, null, false);
    return;
  }

  if (totals.isValid && totalHint === '') {
    setText('total-global', formatNumber(totals.totalGlobalStandardDrinks));
    setText('total-italian', formatNumber(totals.totalReferenceUnits));
    setText('total-uk-units', formatNumber(totals.totalUkUnits));
    setText('total-us', formatNumber(totals.totalUsStandardDrinks));
    setText('total-grams', formatNumber(totals.totalAlcoholGrams));
    setText('total-calories', formatCalories(totals.totalCalories));
  } else {
    ['total-global', 'total-italian', 'total-uk-units', 'total-us', 'total-grams', 'total-calories']
      .forEach((id) => setText(id, ''));
  }

  const totalGrams = calculatorState.totalRows.reduce((sum, row) => {
    const grams = unroundedAlcoholGrams(row);
    return grams == null ? sum : sum + grams;
  }, 0);

  fillEquivalentCards(
    TOTAL_EQUIVALENT_IDS,
    totalGrams,
    totals.isValid && totalHint === '' && totalGrams > 0
  );

  totalsContainer.hidden = !hasRows || totalHint !== '';
}

function syncAddButton() {
  const addRowBtn = document.getElementById('total-add-row');
  if (!addRowBtn) return;

  const hint = getInputHint(calculatorState.draftDrink);
  const result = calculateDrinkResult(calculatorState.draftDrink, referenceGrams);
  addRowBtn.disabled = hint !== '' || !result.isValid;
}

function renderCalculator(syncFields = true) {
  if (syncFields) syncEditorFields();
  renderDraftResults();
  renderTotalRows();
  renderTotalTotals();
  syncAddButton();
}

function parseNumericInput(value) {
  if (value === '') return null;
  const parsed = Number(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function updateDraft(updater, syncFields = false) {
  showVersionNote();
  trackCalculatorStarted();
  updater(calculatorState.draftDrink);
  // Preserve the active editor's raw text and caret while typing, including
  // intermediate decimal values. Preset changes explicitly replace fields.
  renderCalculator(syncFields);
}

function showVersionNote() {
  const note = document.getElementById('calculator-version-note');
  if (note?.hidden) {
    note.hidden = false;
    note.parentElement.querySelector('a').setAttribute('aria-describedby', note.id);
  }
}

function trackCompletedDraft() {
  const hint = getInputHint(calculatorState.draftDrink);
  const result = calculateDrinkResult(calculatorState.draftDrink, referenceGrams);
  if (hint !== '' || !result.isValid) return;

  // The signature stays in page memory only and is never passed to analytics.
  const signature = JSON.stringify(calculatorState.draftDrink);
  if (signature === calculatorState.lastCompletedDraftSignature) return;
  calculatorState.lastCompletedDraftSignature = signature;
  trackCalculationCompleted();
}

function addDraftToTotal() {
  trackCalculatorStarted();
  const hint = getInputHint(calculatorState.draftDrink);
  const result = calculateDrinkResult(calculatorState.draftDrink, referenceGrams);
  if (hint !== '' || !result.isValid) {
    renderCalculator();
    return;
  }

  calculatorState.totalRows.push({
    id: generateRowId(),
    ...calculatorState.draftDrink,
  });
  showVersionNote();
  renderCalculator();
  trackCompletedDraft();
  trackCalculatorTotalAdded();
}

function setupEditorEvents() {
  const drinkSelect = document.getElementById('selected-drink-type');
  const volumeInput = document.getElementById('selected-volume');
  const abvInput = document.getElementById('selected-abv');
  const quantityInput = document.getElementById('selected-quantity');

  if (drinkSelect) {
    drinkSelect.innerHTML = WEBSITE_DRINK_PRESETS.map((preset) =>
      `<option value="${preset.id}">${getDrinkLabel(preset.id)}</option>`
    ).join('');

    drinkSelect.addEventListener('change', (event) => {
      updateDraft((draft) => {
        const preset = getDrinkPreset(event.target.value, edition);
        draft.drinkType = preset.id;
        draft.volumeMl = preset.defaultVolumeMl;
        draft.abvPercent = preset.defaultAbvPercent;
      }, true);
      trackCompletedDraft();
    });
  }

  if (volumeInput) {
    volumeInput.addEventListener('input', (event) => {
      updateDraft((draft) => {
        draft.volumeMl = parseNumericInput(event.target.value);
      });
    });
    volumeInput.addEventListener('change', trackCompletedDraft);
  }

  if (abvInput) {
    abvInput.addEventListener('input', (event) => {
      updateDraft((draft) => {
        draft.abvPercent = parseNumericInput(event.target.value);
      });
    });
    abvInput.addEventListener('change', trackCompletedDraft);
  }

  if (quantityInput) {
    quantityInput.addEventListener('input', (event) => {
      updateDraft((draft) => {
        draft.quantity = parseNumericInput(event.target.value);
      });
    });
    quantityInput.addEventListener('change', trackCompletedDraft);
  }
}

function setupListEvents() {
  const addRowBtn = document.getElementById('total-add-row');
  const container = document.getElementById('total-rows');

  if (addRowBtn) {
    addRowBtn.textContent = copy.addToTotal;
    addRowBtn.setAttribute('aria-label', copy.addToTotal);
    addRowBtn.addEventListener('click', addDraftToTotal);
  }

  if (container) {
    container.addEventListener('click', (event) => {
      const removeButton = event.target.closest('.total-remove');
      if (!removeButton) return;

      calculatorState.totalRows = calculatorState.totalRows.filter((row) => row.id !== removeButton.dataset.rowId);
      renderCalculator();
    });
  }
}

function setupCTAEvent() {
  const ctaBtn = document.querySelector('.answer-cta a, .answer-cta button');
  if (ctaBtn) {
    observeCtaExposure(ctaBtn, () => trackAppCtaViewed('calculator_footer'));
    ctaBtn.addEventListener('click', () => {
      trackAppCtaClicked('calculator_footer');
    });
  }
}

function initCalculator() {
  setupEditorEvents();
  setupListEvents();
  setupCTAEvent();
  renderCalculator();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCalculator);
} else {
  initCalculator();
}
