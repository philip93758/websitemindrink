// Local browser regression checks. Every request is fulfilled from this repository
// or an in-memory analytics stub; no production events or server are used.
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const mobileChecks = require('./calculator-mobile-qa.cjs');
const checkJourneys = require('./drink-journeys-browser-qa.cjs');
const { readFileSync, mkdirSync } = require('node:fs');
const { resolve, join, extname, sep } = require('node:path');
const root = resolve(__dirname, '..');
const origin = 'https://mindrink.me'; // Intercepted locally, never forwarded.
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg' };
const editions = ['en', 'en-gb', 'de', 'fr', 'es', 'pt', 'id', 'it', 'ja'];
const fieldWords = {
  en: [/volume/i, /alcohol strength/i, /drinks?/i],
  de: [/Getränkemenge/i, /Alkoholgehalt/i, /Getränke?/i],
  fr: [/volume/i, /degré d’alcool/i, /boissons?/i],
  es: [/volumen/i, /graduación alcohólica/i, /bebidas?/i],
  pt: [/volume/i, /teor alcoólico/i, /bebidas?/i],
  id: [/volume minuman/i, /kadar alkohol/i, /minuman/i],
  it: [/volume/i, /grado alcolico/i, /bevande|bevanda/i],
  ja: [/容量/u, /アルコール度数/u, /数量/u],
};
const sdk = `let config; const memoryId = crypto.randomUUID();
export default { init(token, options) { config = options; }, capture(event, properties) {
 const safe = config.before_send({ event, properties: { ...properties, distinct_id: memoryId,
   $current_url: location.href, $referrer: 'private-test', volume: 999, result: 123 } });
 if (safe) { window.__events.push(safe); void window.__recordAnalytics(safe); }
} };`;

(async () => {
  const channel = process.env.MINDRINK_BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined);
  const browser = await chromium.launch({ headless: true, ...(channel ? { channel } : {}) });
  const failures = [], errors = [], external = [], missing = [];
  let passed = 0;
  async function check(name, fn) {
    try { await fn(); passed++; }
    catch (e) { failures.push({ name, error: e.message }); }
  }
  async function setup(viewport, privacy, reducedMotion, options = {}) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block', reducedMotion, ...options });
    await context.routeWebSocket('**/*', socket => socket.close());
    const captured = [], assets = [];
    await context.exposeBinding('__recordAnalytics', (_, event) => captured.push(event));
    await context.addInitScript(mode => {
      window.__events = [];
      if (mode === 'gpc') Object.defineProperty(navigator, 'globalPrivacyControl', { value: true });
      if (mode === 'dnt') Object.defineProperty(navigator, 'doNotTrack', { value: '1' });
      if (mode === 'optout') localStorage.setItem('mindrink_analytics_opt_out', 'true');
    }, privacy);
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || route.request().method() !== 'GET') { external.push(url.origin); return route.abort(); }
      if (url.pathname === '/scripts/analytics-config.js') {
        assets.push('config');
        return route.fulfill({ body: 'export const POSTHOG_CONFIG = { publicToken: "phc_test", apiHost: "https://eu.i.posthog.com" };', contentType: 'text/javascript' });
      }
      if (url.pathname === '/scripts/vendor/posthog.js') {
        assets.push('sdk');
        return route.fulfill({ body: sdk, contentType: 'text/javascript' });
      }
      let path = resolve(root, '.' + decodeURIComponent(url.pathname));
      if (url.pathname.endsWith('/')) path = join(path, 'index.html');
      if (!path.startsWith(root + sep)) return route.abort();
      try { return await route.fulfill({ body: readFileSync(path), contentType: types[extname(path)] || 'application/octet-stream' }); }
      catch { missing.push(url.pathname); return route.fulfill({ status: 404, body: '' }); }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => errors.push(e.message));
    return { context, page, captured, assets };
  }
  try {
    await checkJourneys({ check, setup, editions, origin, fieldWords });
    await mobileChecks({ check, setup, editions, origin });
    for (const edition of editions) for (const width of [390, 1280]) {
      await check(`${edition}/${width}: result links, exposure, click delivery and locale navigation`, async () => {
        const { context, page, captured } = await setup({ width, height: 844 });
        try {
          const locale = edition.split('-')[0];
          const prefix = locale === 'en' ? '/' : `/${locale}/`;
          const path = (edition === 'en-gb' ? '/en-gb/' : prefix) + 'alcohol-unit-calculator/';
          await page.goto(origin + path);
          await page.waitForFunction(() => window.__events.some(e => e.event === 'site_page_viewed'));
          assert.equal(captured.filter(e => e.event === 'site_page_viewed').length, 1, 'duplicate analytics controller');
          const units = page.locator('[data-calculator-guide="drink_units"]');
          const weekly = page.locator('[data-calculator-guide="weekly_patterns"]');
          assert.ok(await weekly.isHidden());
          await units.scrollIntoViewIfNeeded();
          await page.waitForFunction(() => window.__events.some(e => e.event === 'calculator_guide_viewed' && e.properties.guide === 'drink_units'));
          assert.equal(captured.filter(e => e.event === 'calculator_guide_viewed' && e.properties.guide === 'weekly_patterns').length, 0);
          await page.locator('#total-add-row').click();
          await weekly.scrollIntoViewIfNeeded();
          await page.waitForFunction(() => window.__events.some(e => e.event === 'calculator_guide_viewed' && e.properties.guide === 'weekly_patterns'));
          for (const name of ['calculator_started', 'calculation_completed', 'calculator_total_added', 'calculator_guide_viewed']) {
            assert.ok(captured.some(e => e.event === name && e.properties.page_path === path && e.properties.locale === locale), name);
          }
          await units.scrollIntoViewIfNeeded();
          await weekly.scrollIntoViewIfNeeded();
          assert.equal(captured.filter(e => e.event === 'calculator_guide_viewed').length, 2, 'exposure must deduplicate');
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
          for (const e of captured) {
            for (const key of ['$current_url', '$referrer', 'volume', 'result', '$session_id']) assert.equal(e.properties[key], undefined);
          }
          if (process.env.MINDRINK_QA_SCREENSHOT_DIR && ['en', 'de', 'it', 'ja'].includes(locale)) {
            mkdirSync(process.env.MINDRINK_QA_SCREENSHOT_DIR, { recursive: true });
            await units.scrollIntoViewIfNeeded();
            await page.screenshot({ path: join(process.env.MINDRINK_QA_SCREENSHOT_DIR, `guide-${edition}-${width}.png`) });
          }
          const calculatorId = captured.find(e => e.event === 'site_page_viewed').properties.distinct_id;
          await units.click();
          assert.equal(new URL(page.url()).pathname, prefix + 'blog/what-counts-as-a-drink-alcohol-units.html');
          assert.equal(await page.locator('html').getAttribute('lang'), locale);
          assert.ok(captured.some(e => e.event === 'internal_navigation_clicked' && e.properties.from_page_path === path && e.properties.to_page_path === prefix + 'blog/what-counts-as-a-drink-alcohol-units.html'));
          await page.waitForFunction(() => window.__events.some(e => e.event === 'site_page_viewed'));
          const articleId = await page.evaluate(() => window.__events.find(e => e.event === 'site_page_viewed').properties.distinct_id);
          assert.notEqual(articleId, calculatorId, 'identifiers must reset between pages');
          const actions = () => captured.filter(e =>
            ['internal_navigation_clicked', 'app_store_clicked'].includes(e.event)).length;
          const beforeToggle = actions();
          for (const selector of ['.guide-menu summary', '.guide-method summary']) {
            await page.locator(selector).click();
            await page.locator(selector).click();
          }
          assert.equal(actions(), beforeToggle);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
          await page.locator(`main a[href="${prefix}alcohol-units.html"]`).first().click();
          assert.equal(new URL(page.url()).pathname, prefix + 'alcohol-units.html');
          await page.locator(`main a[href="${prefix}blog/what-counts-as-a-drink-alcohol-units.html"]`).click();
          assert.equal(new URL(page.url()).pathname, prefix + 'blog/what-counts-as-a-drink-alcohol-units.html');
          await page.goto(origin + path);
          await page.locator('#total-add-row').click();
          await page.locator('[data-calculator-guide="weekly_patterns"]').click();
          assert.equal(new URL(page.url()).pathname, prefix + 'blog/why-weekly-drinking-patterns-matter.html');
          const beforeJump = actions();
          await page.locator('.guide-jump').click();
          assert.equal(new URL(page.url()).hash, '#example-week');
          assert.equal(actions(), beforeJump);
          await page.locator('.guide-menu summary').click();
          await page.locator('.guide-menu a').last().click();
          assert.equal(new URL(page.url()).pathname, prefix + 'blog/best-alcohol-tracking-apps.html');
          assert.equal(actions(), beforeJump + 1);
          await page.locator('.guide-jump').click();
          assert.equal(new URL(page.url()).hash, '#app-options');
          assert.equal(actions(), beforeJump + 1);
        } finally { await context.close(); }
      });
    }
    for (const locale of editions.filter(l => l !== 'en-gb')) {
      const prefix = locale === 'en' ? '/' : '/' + locale + '/';
      for (const mode of ['normal', 'optout', 'gpc', 'dnt']) {
        const guide = 'blog/what-counts-as-a-drink-alcohol-units.html';
        for (const [source, selector] of [
          ['alcohol-units.html', '.serving-table tbody tr:nth-child(3) a'],
          [guide, '#compare-' + locale + '-0'],
          [guide, '#compare-' + locale + '-1'],
        ]) await check(locale + ': serving arrival privacy ' + selector + ' ' + mode, async () => {
          const { context, page, captured, assets } = await setup({width:390,height:844}, mode, 'reduce');
          try {
            await page.goto(origin + prefix + source);
            const storage = () => page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie]));
            const before = await storage();
            await page.locator(selector).click();
            await page.waitForSelector('#selected-drink-type option', {state:'attached'});
            if (mode === 'normal') {
              await page.waitForFunction(() => window.__events.some(e => e.event === 'site_page_viewed'));
              assert.ok(captured.some(e => e.event === 'internal_navigation_clicked' &&
                e.properties.from_page_path === prefix + source &&
                e.properties.to_page_path === prefix + 'alcohol-unit-calculator/'));
            }
            const count = event => captured.filter(e => e.event === event).length;
            const actions = ['calculator_started','calculation_completed','calculator_total_added'];
            assert.deepEqual(actions.map(count), [0,0,0]);
            await page.locator('#selected-volume').fill('213');
            await page.locator('#total-add-row').click();
            if (source === guide) {
              await page.locator('.serving-return').click();
              await page.waitForURL(origin + prefix + guide + selector);
            }
            if (mode === 'normal') {
              if (source === guide) {
                assert.ok(captured.some(e => e.event === 'internal_navigation_clicked' &&
                  e.properties.to_page_path === prefix + guide));
                assert.ok(!captured.some(e => e.event.includes('store')));
              } else {
                await page.waitForFunction(() => window.__events.some(e => e.event === 'calculator_total_added'));
              }
              assert.deepEqual(actions.map(count), [1,1,1]);
              for (const {properties} of captured) {
                for (const key of ['volume','abv','quantity','result','total','drinkType','$current_url','$referrer'])
                  assert.equal(properties[key], undefined);
                assert.doesNotMatch(JSON.stringify(properties), /#|%23|example-|compare-|wine-glass|shochu|sparkling_wine|[?]|"213"|:213[,}]/i);
              }
            } else {
              assert.deepEqual(captured, []);
              assert.deepEqual(assets, []);
            }
            assert.equal(await storage(), before);
            assert.deepEqual(await context.cookies(), []);
          } finally { await context.close(); }
        });
      }
    }
    const international = '/alcohol-unit-calculator/';
    const uk = '/en-gb/alcohol-unit-calculator/';
    for (const edition of editions) {
      await check(`${edition}/320: localized field errors, zero volume and valid zero ABV`, async () => {
        const { context, page } = await setup({ width: 320, height: 844 });
        const field = name => page.locator('#selected-' + name);
        const add = page.locator('#total-add-row');
        const rows = page.locator('#total-rows .total-row');
        const totalValues = page.locator('#total-totals .result-value');
        const status = page.locator('#selected-calculator-status');
        const addedEvents = () => page.evaluate(() => window.__events.filter(e => e.event === 'calculator_total_added').length);
        const lang = edition.split('-')[0];
        const path = edition === 'en' ? international : `/${edition}${international}`;
        try {
          await page.goto(origin + path);
          await add.click();
          const totalsBefore = await totalValues.allTextContents();
          const rowBefore = await rows.first().innerText();
          assert.equal(await addedEvents(), 1);
          assert.equal(await status.getAttribute('role'), 'status');
          assert.equal(await status.getAttribute('aria-atomic'), 'true');
          if (edition === 'ja') assert.equal(await rows.first().locator('.drink-list-detail').innerText(), '500 ml・5% × 1');
          if (edition === 'en-gb') assert.equal(await page.locator('#total-uk-units').textContent(), '2.6');

          async function checkError(name, value, word) {
            const input = field(name);
            await input.fill(value);
            const message = page.locator(`#selected-${name}-error`);
            assert.ok(await add.isDisabled());
            assert.equal(await input.getAttribute('aria-invalid'), 'true');
            assert.equal(await input.getAttribute('aria-describedby'), `selected-${name}-error`);
            assert.ok(await message.isVisible());
            const text = await message.innerText();
            assert.match(text, word);
            assert.equal(await status.textContent(), text);
            assert.equal(await field('grams').textContent(), '');
            assert.equal(await rows.count(), 1);
            assert.deepEqual(await totalValues.allTextContents(), totalsBefore);
            return text;
          }

          const names = ['volume', 'abv', 'quantity'];
          for (const [index, name] of names.entries()) {
            const input = field(name);
            const original = await input.inputValue();
            const max = ['5000', '100', '100'][index];
            const word = fieldWords[lang][index];
            const missing = await checkError(name, '', word);
            const below = await checkError(name, '-1', word);
            const above = await checkError(name, String(Number(max) + 1), word);
            assert.equal(new Set([missing, below, above]).size, 3);
            assert.equal(above.replace(/\D/g, ''), max);
            await input.fill(max);
            assert.ok(await add.isEnabled(), 'upper boundary must be valid');
            assert.equal(await input.getAttribute('aria-invalid'), null);
            assert.equal(await input.getAttribute('aria-describedby'), null);
            assert.equal(await status.textContent(), '');
            if (name === 'quantity') {
              const whole = await checkError(name, '1.5', word);
              assert.notEqual(whole, below);
              await checkError(name, '0', word);
            }
            await input.fill(original);
          }

          await checkError('volume', '0', fieldWords[lang][0]);
          await field('drink-type').focus();
          await page.keyboard.press('Tab');
          assert.ok(await field('volume').evaluate(input => input === document.activeElement));
          // A disabled button also must not add a row if its handler is dispatched directly.
          await add.dispatchEvent('click');
          assert.equal(await rows.count(), 1);
          assert.equal(await rows.first().innerText(), rowBefore);
          assert.equal(await addedEvents(), 1);

          await field('volume').fill('0.5');
          assert.ok(await add.isEnabled(), 'positive fractional volume must be valid');
          assert.ok(await field('volume').evaluate(input => input.validity.valid));
          await field('volume').fill('250');
          await field('abv').fill('0');
          assert.ok(await add.isEnabled(), 'zero ABV must be valid');
          assert.equal(Number((await field('grams').textContent()).replace(',', '.')), 0);
          await add.click();
          assert.equal(await rows.count(), 2);
          assert.deepEqual(await totalValues.allTextContents(), totalsBefore);
          if (edition === 'ja') assert.equal(await rows.last().locator('.drink-list-detail').innerText(), '250 ml・0% × 1');
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        } finally { await context.close(); }
      });
    }

    for (const [prefix, source] of [
      ['/', 'dry-day.html'],
      ['/', 'blog/how-to-track-alcohol-consumption-without-rules.html'],
      ['/fr/', 'dry-day.html'],
    ]) for (const width of [320, 1280]) for (const motion of ['reduce', 'no-preference']) {
      await check(`${prefix}${source}/${width}: example week with motion ${motion}`, async () => {
        const { context, page } = await setup({ width, height: 844 }, undefined, motion);
        try {
          await context.addInitScript(() => {
            if (!location.pathname.endsWith('/why-weekly-drinking-patterns-matter.html')) return;
            window.__exampleScrollFrames = [];
            function sample() {
              window.__exampleScrollFrames.push(scrollY);
              if (window.__exampleScrollFrames.length < 32) requestAnimationFrame(sample);
            }
            document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(sample), { once: true });
          });
          await page.goto(origin + prefix + source);
          const link = page.locator('a[href$="#example-week"]').first();
          await link.focus();
          await page.keyboard.press('Enter');
          await page.waitForURL(origin + prefix + 'blog/why-weekly-drinking-patterns-matter.html#example-week');
          await page.waitForFunction(() => window.__exampleScrollFrames?.length === 32);
          // Smooth jumps can take longer than 32 frames. Keep the original motion
          // sample but check the final position after the heading enters view.
          if (motion === 'no-preference') {
            await page.waitForFunction(() => document.querySelector('#example-week')
              .getBoundingClientRect().bottom < innerHeight, null, { timeout: 3000 });
          }
          const { samples, end, behavior, reduced, headingTop, headingBottom, headerBottom, viewportHeight } = await page.evaluate(() => ({
            samples: window.__exampleScrollFrames,
            end: scrollY,
            behavior: getComputedStyle(document.documentElement).scrollBehavior,
            reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
            headingTop: document.querySelector('#example-week').getBoundingClientRect().top,
            headingBottom: document.querySelector('#example-week').getBoundingClientRect().bottom,
            headerBottom: document.querySelector('header').getBoundingClientRect().bottom,
            viewportHeight: innerHeight,
          }));
          assert.ok(end > 100);
          assert.ok(headingTop >= headerBottom && headingBottom < viewportHeight,
            `Heading ${headingTop}–${headingBottom}px; header ends at ${headerBottom}px; viewport ${viewportHeight}px`);
          assert.equal(reduced, motion === 'reduce');
          assert.equal(behavior, reduced ? 'auto' : 'smooth');
          const intermediate = samples.filter(y => y > 2 && y < end - 2);
          if (reduced) assert.equal(intermediate.length, 0, `scroll positions: ${samples}`);
          else assert.ok(intermediate.length > 1, `scroll positions: ${samples}`);
        } finally { await context.close(); }
      });
    }

    for (const width of [320, 1280]) {
      await check(`English editions/${width}: keyboard switching, reset and UK servings`, async () => {
        const { context, page, captured } = await setup({ width, height: 844 });
        const field = name => page.locator('#selected-' + name);
        const switchLink = page.locator('.calculator-version a');
        const note = page.locator('#calculator-version-note');
        async function checkNotice() {
          assert.ok(await note.isVisible());
          assert.equal(await switchLink.getAttribute('aria-describedby'), 'calculator-version-note');
        }
        try {
          for (const path of [international, uk]) {
            assert.equal((await page.goto(origin + path)).status(), 200);
            assert.equal((await page.reload()).status(), 200);
            await field('drink-type').locator('option').first().waitFor({ state: 'attached' });
            await checkNotice();
            assert.equal(await field('volume').inputValue(), path === uk ? '568' : '500');
            assert.equal(await field('abv').inputValue(), path === uk ? '4.5' : '5');
            assert.equal(await page.locator('.calculator-version [aria-current]').textContent(),
              (path === uk ? 'United Kingdom' : 'International') + ' (current)');
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            const box = await switchLink.boundingBox();
            assert.ok(box.width > 0 && box.x >= 0 && box.x + box.width <= width);
            for (let tab = 0; tab < 20 && !await switchLink.evaluate(a => a === document.activeElement); tab++) {
              await page.keyboard.press('Tab');
            }
            assert.ok(await switchLink.evaluate(a => a.matches(':focus-visible') && parseFloat(getComputedStyle(a).outlineWidth) >= 2));
            await page.keyboard.press('Tab');
            assert.ok(await field('drink-type').evaluate(s => s === document.activeElement));
            if (path === uk) {
              assert.equal(await field('uk-units').textContent(), '2.6');
              await page.getByRole('button', { name: 'Add to total', exact: true }).click();
              await checkNotice();
              await page.locator('#total-add-row').click();
              assert.equal(await page.locator('#total-uk-units').textContent(), '5.1');
              await page.locator('.total-remove').first().click();
              assert.equal(await page.locator('#total-uk-units').textContent(), '2.6');
              for (const [type, units] of [['wine','2.1'], ['spirits','1.0'], ['beer','2.6']]) {
                await field('drink-type').selectOption(type);
                assert.equal(await field('uk-units').textContent(), units);
              }
              await field('quantity').fill('2');
              assert.equal(await field('uk-units').textContent(), '5.1');
              await field('quantity').fill('1.5');
              assert.ok(await page.locator('#total-add-row').isDisabled());
            } else {
              await field('volume').fill('350');
              await checkNotice();
              await page.locator('#total-add-row').click();
            }
            assert.equal(await switchLink.getAttribute('aria-describedby'), 'calculator-version-note');
            await switchLink.focus();
            await page.keyboard.press('Enter');
            await page.waitForURL(origin + (path === uk ? international : uk));
            await checkNotice();
            assert.ok(await page.locator('#total-totals').isHidden());
            assert.equal(await field('volume').inputValue(), path === uk ? '500' : '568');
            assert.ok(captured.some(e => e.event === 'internal_navigation_clicked' && e.properties.from_page_path === path
              && e.properties.to_page_path === (path === uk ? international : uk)));
            await page.goBack();
            assert.equal(page.url(), origin + path);
          }
        } finally { await context.close(); }
      });
    }
    for (const path of [international, uk]) for (const mode of ['gpc', 'dnt', 'optout']) {
      await check(`${path}/${mode}: calculator guide exposure respects browser privacy`, async () => {
        const { context, page, captured, assets } = await setup({ width: 390, height: 844 }, mode);
        try {
          await page.goto(origin + path);
          await page.locator('#total-add-row').click();
          await page.locator('[data-calculator-guide="drink_units"]').scrollIntoViewIfNeeded();
          await page.locator('[data-calculator-guide="weekly_patterns"]').scrollIntoViewIfNeeded();
          assert.deepEqual(captured, []);
          assert.deepEqual(assets, []);
        } finally { await context.close(); }
      });
    }
  } finally { await browser.close(); }
  console.log(JSON.stringify({ passed, failures, errors, external, missing }, null, 2));
  if (failures.length || errors.length || external.length || missing.length) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
