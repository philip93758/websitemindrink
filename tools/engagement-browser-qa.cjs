// Run after analytics:build. Every request is fulfilled locally or aborted.
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve, sep } = require('node:path');
const { gunzipSync } = require('node:zlib');

const root = resolve(__dirname, '..');
const origin = 'https://mindrink.me';
const eu = 'https://eu.i.posthog.com';
const config = 'export const POSTHOG_CONFIG = {publicToken:"phc_synthetic"}';
const routes = ['/en-gb/alcohol-unit-calculator/'];
const prefixes = ['/', '/de/', '/fr/', '/es/', '/pt/', '/id/', '/it/', '/ja/'];
for (const prefix of prefixes) {
  for (const suffix of ['', 'alcohol-unit-calculator/', 'blog/best-alcohol-tracking-apps.html',
    'blog/why-weekly-drinking-patterns-matter.html', 'blog/what-counts-as-a-drink-alcohol-units.html']) {
    routes.push(prefix + suffix);
  }
}

async function main() {
  const channel = process.env.MINDRINK_BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined);
  const browser = await chromium.launch({ channel });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const events = [];
    const errors = [];
    const headers = { 'access-control-allow-origin': origin, 'access-control-allow-headers': '*' };
    await context.route('**/*', async route => {
      const req = route.request();
      const url = new URL(req.url());

      if (url.origin === eu) {
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        try {
          assert.equal(req.method(), 'POST');
          assert.ok(!url.href.includes('CANARY'));
          const buffer = req.postDataBuffer();
          const raw = (buffer[0] === 31 ? gunzipSync(buffer) : buffer).toString();
          assert.ok(!/CANARY|google\.com|mindrink\.me|user_agent|session_id|referrer|current_url|utm_|volume|abv/i.test(raw));
          const envelope = JSON.parse(raw);
          assert.deepEqual(Object.keys(envelope).sort(), ['api_key', 'batch', 'sent_at']);
          assert.equal(envelope.api_key, 'phc_synthetic');
          assert.equal(envelope.batch.length, 1);
          const [event] = envelope.batch;
          for (const key of Object.keys(event)) assert.ok(['event', 'uuid', 'timestamp', 'properties', 'offset'].includes(key), key);
          for (const key of Object.keys(event.properties)) assert.ok([
            'token', 'distinct_id', '$device_id', '$lib', '$lib_version', '$process_person_profile', '$geoip_disable',
            'page_path', 'locale', 'threshold_seconds', 'arrival_source', 'cta_location', 'store', 'page_family',
            'calculator_type', 'section', 'guide', 'from_page_path', 'to_page_path',
          ].includes(key), key);
          assert.equal(event.properties.$geoip_disable, true);
          if (event.event !== 'site_page_viewed') assert.ok(!('arrival_source' in event.properties));
          if (event.event !== 'page_foreground_reached') assert.ok(!('threshold_seconds' in event.properties));
          events.push(event);
        } catch (error) { errors.push(error.message); }
        return route.fulfill({ body: '{"status":1}', headers });
      }
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/styles.css') return route.fulfill({ path: resolve(root, 'styles.css'), contentType: 'text/css' });
      if (!url.pathname.endsWith('.js') && !req.isNavigationRequest()) return route.abort();
      if (url.pathname === '/scripts/analytics-config.js') return route.fulfill({ body: config, contentType: 'text/javascript' });
      // The pinned SDK drops Playwright traffic. Only the intercepted test instance accepts it.
      if (url.pathname === '/scripts/vendor/posthog.js' && !url.searchParams.has('fixture')) {
        return route.fulfill({ contentType: 'text/javascript', body: `
          import sdk from '/scripts/vendor/posthog.js?fixture';
          const init = sdk.init.bind(sdk);
          sdk.init = (token, options) => init(token, {...options, opt_out_useragent_filter: true});
          export default sdk;
        ` });
      }
      const file = resolve(root, '.' + url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
      if (!file.startsWith(root + sep)) return route.abort();
      return route.fulfill({ body: readFileSync(file), contentType: file.endsWith('.js') ? 'text/javascript' : 'text/html' });
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));

    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 2000));
    const of = name => events.filter(e => e.event === name);
    const views = () => of('site_page_viewed');
    const milestones = () => of('page_foreground_reached').map(e => e.properties.threshold_seconds);
    const ids = new Set();
    async function wait(predicate) {
      for (let i = 0; i < 100 && !predicate() && !errors.length; i++) await page.waitForTimeout(20);
      assert.deepEqual(errors, []);
      assert.ok(predicate(), page.url() + ': ' + events.map(e => e.event));
    }
    const checks = [...routes, ...prefixes.map(prefix => prefix + 'privacy.html')];
    for (const { path, width } of [390, 1280].flatMap(width => checks.map(path => ({ path, width })))) {
      await page.setViewportSize({ width, height: 844 });
      events.length = 0;
      await page.goto(origin + path + '?utm_source=CANARY#CANARY', { referer: 'https://www.google.com/CANARY?q=CANARY' });

      await wait(() => views().length);
      const view = views()[0].properties;
      assert.equal(view.page_path, path);
      assert.ok(view.distinct_id && !ids.has(view.distinct_id));
      ids.add(view.distinct_id);
      const eligible = routes.includes(path);
      if (!eligible) {
        assert.ok(await page.locator('[data-analytics-opt-out] button').isVisible());
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      assert.equal(view.arrival_source, eligible ? 'google' : undefined);
      if (path === '/alcohol-unit-calculator/') {
        const input = page.locator('#selected-volume');
        await input.fill('0');
        await input.blur();
        await page.clock.runFor(3000);
        assert.equal(of('calculation_completed').length, 0);
        for (const value of ['321', '322']) {
          await input.fill(value);
          await input.blur();
        }
        await wait(() => of('calculation_completed').length === 2);
        assert.equal(of('calculator_started').length, 1);
        assert.deepEqual(milestones(), []);
      }
      await page.clock.runFor(path === '/alcohol-unit-calculator/' ? 7000 : 10000);
      if (eligible) await wait(() => milestones().length);
      assert.deepEqual(milestones(), eligible ? [10] : []);
      await page.clock.runFor(21000);
      if (eligible) await wait(() => milestones().length >= 2);
      assert.deepEqual(milestones(), eligible ? [10, 30] : []);
      assert.equal(views().length, 1);
      assert.ok(events.every(e => e.properties.distinct_id === view.distinct_id));
      assert.deepEqual(await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]), []);
      assert.deepEqual(await context.cookies(), []);
      assert.equal(await page.evaluate(async () => {
        const { default: sdk } = await import('/scripts/vendor/posthog.js?fixture');
        return /CANARY|google\.com|utm_source|referrer|search_keyword/.test(
          JSON.stringify([sdk.persistence.props, sdk.sessionPersistence.props]));
      }), false);
    }
    assert.deepEqual(errors, []);
    events.length = 0;
    await page.goto(origin + '/alcohol-unit-calculator/', { referer: 'https://www.google.com/' });
    await wait(() => views().length);
    await page.clock.runFor(6000);
    // The serving guide now opens separately. Use the same-tab weekly guide for the clock test.
    await page.locator('#total-add-row').evaluate(button => button.click());
    await page.locator('[data-calculator-guide="weekly_patterns"]').evaluate(link => link.click());
    await page.waitForURL(origin + '/blog/why-weekly-drinking-patterns-matter.html');
    await wait(() => views().length === 2);
    assert.deepEqual(views().map(e => e.properties.arrival_source), ['google', 'internal']);
    assert.notEqual(views()[0].properties.distinct_id, views()[1].properties.distinct_id);
    await page.clock.runFor(4000);
    assert.deepEqual(milestones(), []);
    await page.clock.runFor(6000);
    await wait(() => milestones().length);
    assert.equal(of('page_foreground_reached')[0].properties.distinct_id, views()[1].properties.distinct_id);
    events.length = 0;
    await page.goto(origin + '/');
    await wait(() => views().length);
    const second = await context.newPage();
    await second.goto(origin + '/privacy.html');
    await second.locator('[data-analytics-opt-out] button').click();
    await page.bringToFront();
    await page.clock.runFor(31000);
    assert.deepEqual(milestones(), []);
    assert.deepEqual(errors, []);
    console.log('Bundled SDK: 41 eligible routes and 8 privacy controls at 390 and 1280, cross-tab veto, quick results, no persistent identity.');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
