import { calculateDrinkResult, validateCalculatorDraft } from './formulas.js?v=calculator-20261230b';
import { ETHANOL_DENSITY_G_PER_ML, GLOBAL_STANDARD_DRINK_GRAMS, US_STANDARD_DRINK_GRAMS,
  MAX_VOLUME_ML, MAX_ABV_PERCENT, MAX_QUANTITY } from './constants.js?v=calculator-20261012it';

const fields = ['volumeMl', 'abvPercent', 'quantity'];

export const inputSchema = {
  type: 'object',
  properties: {
    volumeMl: { type: 'number', exclusiveMinimum: 0, maximum: MAX_VOLUME_ML, description: 'Millilitres in one serving.' },
    abvPercent: { type: 'number', minimum: 0, maximum: MAX_ABV_PERCENT, description: 'Alcohol by volume in percentage points. Use 5 for 5%.' },
    quantity: { type: 'integer', minimum: 1, maximum: MAX_QUANTITY, description: 'Number of identical servings. Use 1 for one serving.' },
  },
  required: [...fields],
  additionalProperties: false,
};

function failure(code, field = null) {
  return { version: 1, ok: false, error: { code, field } };
}

export function calculateAlcoholUnits(input) {
  try {
    if (!input || typeof input !== 'object' || Array.isArray(input)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(input))) return failure('invalid_shape');
    if (Reflect.ownKeys(input).some(key => !fields.includes(key))) return failure('unexpected_field');

    // Take one numeric snapshot. Never invoke a getter or coerce a caller's value.
    const draft = {};
    for (const field of fields) {
      const descriptor = Object.getOwnPropertyDescriptor(input, field);
      if (!descriptor) return failure('missing', field);
      if (!Number.isFinite(descriptor.value)) return failure('invalid_type', field);
      draft[field] = descriptor.value;
    }

    // The engine normalizes out-of-range values. Reject those before calculating.
    const issues = validateCalculatorDraft(draft);
    for (const field of fields) {
      if (issues[field] !== null) return failure(issues[field], field);
    }
    const result = calculateDrinkResult(draft);
    const { alcoholGrams, globalStandardDrinks, ukUnits, usStandardDrinks } = result;
    if (!result.isValid || ![alcoholGrams, globalStandardDrinks, ukUnits, usStandardDrinks].every(Number.isFinite)) {
      return failure('calculation_failed');
    }

    // Validated volume and quantity are positive even when the product underflows.
    const containsAlcohol = draft.abvPercent > 0;
    const displayed = value => ({ value, display: containsAlcohol && value === 0 ? '<0.1' : value.toFixed(1) });
    return {
      version: 1, ok: true, alcoholGrams, containsAlcohol,
      units: {
        mindrink10g: { ...displayed(globalStandardDrinks), gramsPerUnit: GLOBAL_STANDARD_DRINK_GRAMS },
        ukUnit: { ...displayed(ukUnits), mlPureAlcoholPerUnit: 10 },
        usDrink: { ...displayed(usStandardDrinks), gramsPerUnit: US_STANDARD_DRINK_GRAMS },
      },
      rounding: { decimals: 1, stage: 'after_quantity' },
      assumptions: { densityGramsPerMl: ETHANOL_DENSITY_G_PER_ML, identicalServings: true },
      sources: {
        formula: 'https://mindrink.me/methodology.html',
        unitDefinitions: 'https://mindrink.me/alcohol-unit-calculator/#what-are-units',
      },
      limitations: ['estimated_from_volume_and_abv', 'not_blood_alcohol', 'not_health_advice'],
    };
  } catch {
    return failure('calculation_failed');
  }
}
