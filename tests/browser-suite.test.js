import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import test from 'node:test';
import { run, suites } from '../tools/browser-suite.cjs';

const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).scripts;

test('npm and direct browser runs use the same release list without duplicate parent suites', () => {
  assert.equal(scripts['test:browser'], 'node tools/browser-suite.cjs');
  assert.equal(new Set(suites).size, suites.length);
  const required = ['release-browser', 'calculator-guides-browser', 'app-discovery-browser',
    'calculator-paste', 'guide-navigation', 'serving-examples', 'drink-comparisons'];
  for (const name of required) assert.ok(suites.includes(name), name);
  for (const name of ['homepage:reflow', 'calculator-mobile', 'drink-journeys', 'calculator-results',
    'engagement', 'localized-content', 'more-serving-sizes', 'portuguese-calculator', 'serving-guide']) {
    assert.ok(suites.some(suite => scripts['test:' + name] === 'node tools/' + suite + '-qa.cjs'), name);
  }
});

test('a failed suite cannot be hidden by later successes', () => {
  const files = [];
  assert.throws(() => run((node, [file]) => {
    assert.equal(node, process.execPath);
    assert.ok(existsSync(file));
    files.push(basename(file));
    return { status: files.length === 2 ? 1 : 0 };
  }), /Failed browser suites: calculator-guides-browser/);
  assert.deepEqual(files, suites.map(name => name + '-qa.cjs'));
});
