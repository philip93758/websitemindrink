// Run with a local Chrome supporting WebMCP testing. All site requests stay offline.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const { installGuard, guardContextOptions, DEFAULT_ORIGIN } = require('./qa-network-guard.cjs');
const editions = require('../tests/fixtures/calculator-examples.json');
const cases = require('../tests/fixtures/calculator-agent.json');

const url = DEFAULT_ORIGIN + '/alcohol-unit-calculator/';
const toolName = 'calculate_alcohol_units';
const agentAsset = /\/(alcohol-calculator-agent|agent-contract)\.js/;
const channel = process.env.MINDRINK_BROWSER_CHANNEL || 'chrome';
const sizes = [[320, 568], [360, 740], [390, 844], [430, 932], [1280, 900]];

async function session(browser, [width, height], options = {}) {
  const context = await browser.newContext(guardContextOptions({
    viewport: { width, height }, hasTouch: width < 768, reducedMotion: 'reduce', ...options.browser,
  }));
  const guard = await installGuard(context, options);
  const page = await context.newPage();
  const requests = [], logs = [], errors = [];
  page.on('request', r => requests.push(r.url()));
  page.on('console', m => logs.push(m.text()));
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  return {
    page, guard, requests,
    activity: () => [requests.length, logs.length, errors.length, guard.events.length],
    async close() {
      await context.close();
      assert.deepEqual(errors, []);
      assert.deepEqual(guard.external, []);
      assert.deepEqual(guard.attempts, []);
    },
  };
}

async function edit(page, volume, abv, quantity) {
  for (const [field, value] of Object.entries({ volume, abv, quantity })) {
    await page.locator('#selected-' + field).fill(String(value));
  }
}

const readResults = page => page.evaluate(() =>
  ['grams', 'global', 'uk-units', 'us', 'calories'].map(k => document.getElementById('selected-' + k).textContent));

async function saveAndEdit(page) {
  const add = page.locator('#total-add-row');
  for (let i = 0; i < 2; i++) {
    await edit(page, 500, 5, 1);
    await add.press('Enter');
  }
  assert.equal(await page.locator('.total-row').count(), 2);
  for (const [volume, abv, recovery, units] of [[175, 12, 262.5, '3.2'], [500, 5, 750, '3.8']]) {
    await edit(page, volume, abv, 1.5);
    assert.equal(await page.locator('#selected-calculator-status').textContent(), 'Enter the volume you drank and set Quantity to 1.');
    assert.equal(await page.locator('#selected-quantity').getAttribute('aria-invalid'), 'true');
    assert.deepEqual(await readResults(page), ['', '', '', '', '']);
    assert.ok(await add.isDisabled());
    await edit(page, recovery, abv, 1);
    assert.equal((await readResults(page))[2], units);
    assert.ok(await add.isEnabled());
  }
  await edit(page, 175, 12, 1.5);
  assert.equal(await page.locator('#total-uk-units').textContent(), '5.0');
}

const state = page => page.evaluate(() => ({
  html: document.body.innerHTML, inputs: Array.from(document.querySelectorAll('input,select'), e => e.value),
  focus: document.activeElement.id, scroll: [scrollX, scrollY], url: location.href, history: history.state,
  local: { ...localStorage }, session: { ...sessionStorage }, cookies: document.cookie,
}));

// Observe access during calls, including reads that a before/after comparison would miss.
async function isolated(s, action) {
  const { page, activity } = s;
  await page.waitForTimeout(300);
  const before = await state(page);
  const idle = activity();
  await page.evaluate(() => {
    const accesses = [], restore = [];
    function watch(obj, name) {
      const d = Object.getOwnPropertyDescriptor(obj, name);
      const key = d.get ? 'get' : 'value';
      Object.defineProperty(obj, name, { ...d, [key]: function (...args) {
        accesses.push(name);
        return d[key].apply(this, args);
      } });
      restore.push(() => Object.defineProperty(obj, name, d));
    }
    for (const key of ['localStorage', 'sessionStorage', 'indexedDB']) watch(window, key);
    for (const key of ['cookie', 'getElementById', 'querySelector', 'querySelectorAll']) watch(Document.prototype, key);
    watch(HTMLInputElement.prototype, 'value');
    window.finishWatch = () => {
      restore.forEach(fn => fn());
      return accesses;
    };
  });
  await action();
  assert.deepEqual(await page.evaluate(() => window.finishWatch()), []);
  await page.waitForTimeout(200);
  assert.deepEqual(activity(), idle);
  assert.deepEqual(await state(page), before);
}

async function nativeChecks(browser, mode, privacy) {
  const s = await session(browser, privacy ? sizes[4] : sizes[0], { mode, privacy });
  const { page } = s;
  await page.goto(url);
  await page.waitForFunction(async () => (await document.modelContext.getTools()).some(t => t.name === 'calculate_alcohol_units'));
  for (const [volume, abv, qty, ...expected] of cases) {
    await edit(page, volume, abv, qty);
    assert.deepEqual((await readResults(page)).slice(0, 4), expected);
  }
  // Even an underflowing positive serving counts in a list of zero-ABV drinks.
  await edit(page, 500, 0, 1);
  await page.locator('#total-add-row').press('Enter');
  await edit(page, 1e-300, 1e-300, 1);
  await page.locator('#total-add-row').press('Enter');
  assert.match(await page.locator('.drink-list-units').last().textContent(), /^<0\.1/);
  assert.ok(await page.locator('#equivalent-container').isHidden());
  for (const id of ['total-global', 'total-uk-units', 'total-us', 'total-equivalent-beer']) {
    assert.equal(await page.locator('#' + id).textContent(), '<0.1');
  }
  await page.locator('.total-remove').last().press('Enter');
  assert.equal(await page.locator('#total-global').textContent(), '0.0');
  await page.locator('.total-remove').press('Enter');
  assert.ok(await page.locator('#equivalent-container').isVisible());
  assert.equal(await page.locator('#equivalent-beer').innerText(), '<0.1');
  await saveAndEdit(page);
  await isolated(s, async () => {
    const outputs = await page.evaluate(async ({ cases, toolName }) => {
      const context = document.modelContext;
      const tools = (await context.getTools()).filter(t => t.name === toolName);
      if (tools.length !== 1) throw Error('Expected one calculator tool');
      const inputs = cases.map(([volumeMl, abvPercent, quantity]) => ({ volumeMl, abvPercent, quantity }));
      inputs.splice(1, 0, { volumeMl: 287, quantity: 3 }, { ...inputs[0], quantity: 1.5 });
      const results = [];
      for (const input of inputs) {
        const response = await context.executeTool(tools[0], input);
        results.push(typeof response === 'string' ? JSON.parse(response) : response);
      }
      return results;
    }, { cases, toolName });
    assert.deepEqual(outputs.splice(1, 2), [
      { version: 1, ok: false, error: { code: 'missing', field: 'abvPercent' } },
      { version: 1, ok: false, error: { code: 'whole', field: 'quantity' } },
    ]);
    cases.forEach(([, abv, , ...expected], i) => {
      const out = outputs[i];
      assert.equal(out.containsAlcohol, abv > 0);
      assert.deepEqual([out.alcoholGrams.toFixed(1), ...Object.values(out.units).map(u => u.display)], expected);
    });
  });
  assert.equal(s.guard.events.length > 0, mode === 'synthetic' && !privacy);
  console.log('Native parity, errors and isolation passed', mode, privacy || '', cases.length);
  await s.close();
}

async function delayedAdapter(browser) {
  const s = await session(browser, sizes[0], { browser: { isMobile: true } });
  const { page } = s;
  // An immediate abort unblocks ordered modules. Hold the request until the
  // editor and navigation have actually been used, then serve the real file.
  let release, pending = false;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/alcohol-calculator-agent.js*', async route => {
    pending = true;
    await gate;
    await route.fallback();
  });
  try {
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction(() => document.getElementById('selected-uk-units')?.textContent === '2.5');
    await page.waitForLoadState('domcontentloaded');
    assert.ok(pending, 'Expected a pending WebMCP adapter request');
    const menu = page.locator('.menu-toggle');
    assert.equal(await menu.getAttribute('aria-controls'), 'main-nav');
    await menu.tap();
    assert.equal(await menu.getAttribute('aria-expanded'), 'true');
    await page.locator('header .nav a').first().waitFor({ state: 'visible' });
    await page.keyboard.press('Escape');
    assert.equal(await menu.getAttribute('aria-expanded'), 'false');
    assert.ok(await menu.evaluate(button => button === document.activeElement));
    await page.keyboard.press('Enter');
    assert.equal(await menu.getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Escape');
    await edit(page, 175, 12, 1);
    assert.equal((await readResults(page))[2], '2.1');
  } finally {
    release();
  }
  await page.waitForLoadState('load');
  assert.equal((await readResults(page))[2], '2.1');
  await s.close();
}

async function fallback(browser, size, mode) {
  const s = await session(browser, size, { mode: 'synthetic' });
  const { page } = s;
  if (mode === 'blocked') await page.route('**/alcohol-calculator-agent.js*', r => r.abort());
  await page.addInitScript(mode => {
    window.registrations = [];
    const registry = {
      registerTool(tool, { signal }) {
        window.registrations.push({ tool, signal });
        if (mode === 'throw') throw Error('registration failed');
        if (mode === 'reject') return Promise.reject(Error('registration rejected'));
      },
    };
    Object.defineProperty(document, 'modelContext', {
      value: mode === 'absent' ? undefined : mode === 'partial' ? {} : registry,
    });
  }, mode);
  await page.goto(url);
  await saveAndEdit(page);
  const supported = !['absent', 'partial', 'blocked'].includes(mode);
  assert.equal(await page.evaluate(() => registrations.length), Number(supported));
  if (mode === 'success') {
    await isolated(s, async () => {
      const result = await page.evaluate(async () => {
        const { tool } = registrations[0];
        const cancel = new AbortController();
        cancel.abort();
        const draft = { volumeMl: 287, abvPercent: 6.3, quantity: 3 };
        const calls = await Promise.allSettled([
          tool.execute(draft), tool.execute(draft, { signal: cancel.signal }),
          tool.execute({ ...draft, quantity: 0 }), tool.execute({ ...draft, abvPercent: 0 }),
        ]);
        return [calls[0].value.alcoholGrams, calls[1].reason.name, calls[2].value.error.code, calls[3].value.containsAlcohol];
      });
      assert.deepEqual(result, [42.8, 'AbortError', 'below', false]);
    });
    const before = await state(page);
    await page.evaluate(async () => {
      const src = document.querySelector('script[src*="alcohol-calculator-agent.js"]').src;
      await import(src);
      const transition = type => dispatchEvent(new PageTransitionEvent(type, { persisted: true }));
      transition('pagehide');
      transition('pageshow');
      transition('pageshow');
    });
    await page.waitForFunction(() => registrations.length >= 2);
    assert.deepEqual(await page.evaluate(() => registrations.map(r => r.signal.aborted)), [true, false]);
    assert.deepEqual(await state(page), before);
  }
  await page.locator('#selected-quantity').fill('1');
  assert.equal((await readResults(page))[2], '2.1');
  await s.close();
}

async function otherEditions(browser) {
  const s = await session(browser, sizes[0]);
  const { page } = s;
  for (const [locale, edition] of Object.entries(editions)) {
    if (locale === 'en') continue;
    await page.goto(DEFAULT_ORIGIN + '/' + edition.path.replace('index.html', ''));
    assert.equal(await page.evaluate(async () => (await document.modelContext.getTools()).length), 0);
    // Italy shows 12 g units in the slot used elsewhere for UK units.
    const unit = locale === 'it' ? '#selected-italian' : '#selected-uk-units';
    assert.ok(await page.textContent(unit));
    if (locale === 'en-gb') {
      assert.equal(await page.inputValue('#selected-volume'), '568');
      assert.equal(await page.inputValue('#selected-abv'), '4.5');
      assert.equal((await readResults(page))[2], '2.6');
      await page.locator('#selected-quantity').fill('1.5');
      assert.match(await page.textContent('#selected-calculator-status'), /half of 500 mL/);
    }
    assert.equal(await page.locator('[data-partial-message],.more-servings > p:first-of-type:text("Pint sizes")').count(), 0);
  }
  assert.deepEqual(s.requests.filter(r => agentAsset.test(r)), []);
  await s.close();
}

async function layout(browser, size, js, zoom) {
  const s = await session(browser, size, { browser: { javaScriptEnabled: js } });
  const { page } = s;
  await page.goto(url);
  if (zoom) await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  if (js) {
    assert.equal(await page.inputValue('#selected-volume'), '500');
    assert.equal(await page.inputValue('#selected-abv'), '5');
    const picker = page.locator('#selected-drink-type');
    const y = await picker.evaluate(el => el.getBoundingClientRect().top + scrollY);
    await picker.selectOption('wine');
    const shift = await picker.evaluate(el => el.getBoundingClientRect().top + scrollY) - y;
    console.log('First edit shift (px)', size[0], zoom ? '200%' : '100%', shift);
    if (!zoom) assert.ok(Math.abs(shift) <= 1, 'First edit shift ' + shift);
    assert.equal((await readResults(page))[2], '2.1');
  }
  const note = page.getByText('Pint sizes and beer strengths vary.', { exact: false });
  assert.equal(await note.count(), 1);
  assert.ok(await note.isHidden());
  const summary = page.locator('.more-servings summary');
  if (size[0] < 768) await summary.tap();
  else await summary.press('Enter');
  await note.waitFor({ state: 'visible' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok((await page.locator('body').textContent()).includes('we show <0.1. A true zero is shown as 0.0.'));
  await s.close();
}

async function main() {
  const browser = await chromium.launch({ channel });
  try {
    await delayedAdapter(browser);
    console.log('Mobile navigation and calculator work while the WebMCP adapter is pending');
    const s = await session(browser, sizes[0]);
    await s.page.goto(url);
    console.log('Default profile', browser.version(), await s.page.evaluate(() => typeof document.modelContext?.registerTool));
    await saveAndEdit(s.page);
    await s.close();
    for (const size of sizes) {
      for (const js of [true, false]) for (const zoom of [true, false]) await layout(browser, size, js, zoom);
    }
    console.log('20 reader layouts checked, including enlarged text');
    for (const size of [sizes[0], sizes[4]]) {
      for (const mode of ['absent', 'partial', 'blocked', 'throw', 'reject', 'success']) await fallback(browser, size, mode);
    }
    console.log('12 registration, lifecycle and fallback scenarios passed');
  } finally {
    await browser.close();
  }

  const args = ['--enable-features=WebMCPTesting', '--enable-blink-features=WebMCP'];
  const native = await chromium.launch({ channel, args });
  try {
    console.log('Native test profile', native.version(), args);
    await nativeChecks(native, 'synthetic');
    await nativeChecks(native, 'synthetic', 'optout');
    await nativeChecks(native, 'disabled');
    await otherEditions(native);
    console.log('Eight other editions passed without adapter requests or tools');
  } finally {
    await native.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
