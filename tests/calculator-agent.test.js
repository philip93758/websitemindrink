import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { calculateAlcoholUnits, inputSchema } from '../shared/alcohol/agent-contract.js';
import { calculateDrinkResult } from '../shared/alcohol/formulas.js';

const cases = JSON.parse(readFileSync(new URL('./fixtures/calculator-agent.json', import.meta.url)));
const base = Object.freeze({ volumeMl: 500, abvPercent: 5, quantity: 1 });

test('all outputs match the shared engine and independent display cases for the whole quantity', () => {
  for (const [volumeMl, abvPercent, quantity, grams, ...display] of cases) {
    const input = Object.freeze({ volumeMl, abvPercent, quantity });
    const output = calculateAlcoholUnits(input);
    const engine = calculateDrinkResult(input);
    assert.deepEqual(output, JSON.parse(JSON.stringify(output)));
    assert.equal(output.ok, true);
    assert.equal(output.version, 1);
    assert.equal(output.containsAlcohol, abvPercent > 0);
    assert.equal(output.alcoholGrams, Number(grams));
    assert.equal(output.alcoholGrams, engine.alcoholGrams);
    const units = Object.values(output.units);
    assert.deepEqual(units.map(u => u.value), [engine.globalStandardDrinks, engine.ukUnits, engine.usStandardDrinks]);
    assert.deepEqual(units.map(u => u.display), display, JSON.stringify(input));
  }
});

test('fixed definitions, assumptions and sources accompany results and cannot be changed across calls', async () => {
  const first = calculateAlcoholUnits(base);
  first.units.ukUnit.value = 900;
  first.limitations.length = 0;
  const [a, b, c] = await Promise.all([base, {}, { ...base, quantity: 2 }].map(async x => calculateAlcoholUnits(x)));
  assert.equal(b.ok, false);
  assert.equal(c.units.ukUnit.value, 5);
  assert.deepEqual(a, {
    version: 1, ok: true, alcoholGrams: 19.7, containsAlcohol: true,
    units: {
      mindrink10g: { value: 2, display: '2.0', gramsPerUnit: 10 },
      ukUnit: { value: 2.5, display: '2.5', mlPureAlcoholPerUnit: 10 },
      usDrink: { value: 1.4, display: '1.4', gramsPerUnit: 14 },
    },
    rounding: { decimals: 1, stage: 'after_quantity' },
    assumptions: { densityGramsPerMl: 0.789, identicalServings: true },
    sources: { formula: 'https://mindrink.me/methodology.html', unitDefinitions: 'https://mindrink.me/alcohol-unit-calculator/#what-are-units' },
    limitations: ['estimated_from_volume_and_abv', 'not_blood_alcohol', 'not_health_advice'],
  });
  assert.ok(existsSync('methodology.html'));
  assert.match(readFileSync('alcohol-unit-calculator/index.html', 'utf8'), /id="what-are-units"/);
});

function rejects(input, code, field = null) {
  const expected = { version: 1, ok: false, error: { code, field } };
  assert.deepEqual(calculateAlcoholUnits(input), expected);
  assert.deepEqual(JSON.parse(JSON.stringify(calculateAlcoholUnits(input))), expected);
}

test('schema and calculator reject missing, inherited, extra and non-numeric fields without coercion or echo', () => {
  assert.deepEqual(inputSchema.required, Object.keys(base));
  assert.equal(inputSchema.additionalProperties, false);
  for (const x of [undefined, null, false, 1, '500', [], Object.create(base)]) rejects(x, 'invalid_shape');
  for (const key of ['referenceUnit', 'note', '__proto__', Symbol()]) rejects({ ...base, [key]: 'sentinel' }, 'unexpected_field');
  for (const key of Object.keys(base)) {
    const missing = { ...base };
    delete missing[key];
    rejects(missing, 'missing', key);
    for (const value of ['5', '4,5', '5%', true, null, undefined, {}, [], NaN, Infinity, -Infinity, 5n]) {
      rejects({ ...base, [key]: value }, 'invalid_type', key);
    }
    let accessed = false;
    rejects(Object.defineProperty(missing, key, { get() { accessed = true; } }), 'invalid_type', key);
    assert.equal(accessed, false);
  }
  rejects(new Proxy({}, { ownKeys() { throw Error('sentinel'); } }), 'calculation_failed');
});

test('invalid input cannot be silently clamped or returned as partial results', () => {
  for (const [key, value, code] of [
    ['volumeMl', 0, 'below'], ['volumeMl', -1, 'below'], ['volumeMl', 5001, 'above'],
    ['abvPercent', -1, 'below'], ['abvPercent', 100.1, 'above'],
    ['quantity', 0, 'below'], ['quantity', 1.5, 'whole'], ['quantity', 101, 'above'],
  ]) rejects({ ...base, [key]: value }, code, key);
  rejects({ volumeMl: -1, abvPercent: 101, quantity: 1.5 }, 'below', 'volumeMl');
});
