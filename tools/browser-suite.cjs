// Both npm and direct Node invocations use this same list and entry point.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const suites = [
  'release-browser', // includes homepage reflow
  'calculator-guides-browser', // includes calculator mobile and drink journeys
  'app-discovery-browser',
  'calculator-paste',
  'guide-navigation',
  'serving-examples',
  'drink-comparisons',
  'calculator-results',
  'engagement-browser',
  'localized-content',
  'more-serving-sizes',
  'portuguese-calculator-editions',
  'serving-guide',
];

function run(spawn = spawnSync) {
  const failed = [];
  for (const name of suites) {
    const file = path.join(__dirname, name + '-qa.cjs');
    console.log('Checking ' + name + '...');
    const result = spawn(process.execPath, [file], {
      cwd: path.dirname(__dirname),
      stdio: 'inherit',
    });
    if (result.error) throw result.error;
    if (result.signal) throw new Error(name + ' stopped by ' + result.signal);
    if (result.status !== 0) failed.push(name);
  }
  if (failed.length) throw new Error('Failed browser suites: ' + failed.join(', '));
  console.log('Browser suites passed: ' + suites.length);
}

if (require.main === module) run();
module.exports = { run, suites };
