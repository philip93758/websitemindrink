// Local browser regression checks. Every request is fulfilled from this repository
// or an in-memory analytics stub; no production events or server are used.
const { readFileSync } = require('node:fs');
const { resolve, join, extname, sep } = require('node:path');
const root = resolve(__dirname, '..');
const origin = 'https://mindrink.me'; // Intercepted locally, never forwarded.
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
};
// Reserve the Portuguese draft canary in generated fixture IDs only. Never
// filter captured events: a real 501 in the payload must still fail the test.
const sdk = `let config; const memoryId = crypto.randomUUID().replaceAll('501', '50a');
export default { init(token, options) { config = options; }, capture(event, properties) {
 const safe = config.before_send({ event, properties: { ...properties, distinct_id: memoryId,
   $current_url: location.href, $referrer: 'private-test', volume: 999, result: 123 } });
 if (safe) { window.__events.push(safe); void window.__recordAnalytics(safe); }
} };`;

function calculatorSetup(browser, errors, external, missing) {
  async function setup(viewport, privacy, reducedMotion, options = {}) {
    const context = await browser.newContext({
      viewport,
      serviceWorkers: 'block',
      reducedMotion,
      ...options,
    });
    await context.routeWebSocket('**/*', (socket) => socket.close());
    const captured = [],
      assets = [];
    await context.exposeBinding('__recordAnalytics', (_, event) => captured.push(event));
    await context.addInitScript((mode) => {
      window.__events = [];
      if (mode === 'gpc') Object.defineProperty(navigator, 'globalPrivacyControl', { value: true });
      if (mode === 'dnt') Object.defineProperty(navigator, 'doNotTrack', { value: '1' });
      // A noopener tab starts with an opaque blank document before the site loads.
      if (mode === 'optout' && location.protocol === 'https:') {
        localStorage.setItem('mindrink_analytics_opt_out', 'true');
      }
    }, privacy);
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || route.request().method() !== 'GET') {
        external.push(url.origin);
        return route.abort();
      }
      if (url.pathname === '/scripts/analytics-config.js') {
        assets.push('config');
        return route.fulfill({
          body: 'export const POSTHOG_CONFIG = { publicToken: "phc_test", apiHost: "https://eu.i.posthog.com" };',
          contentType: 'text/javascript',
        });
      }
      if (url.pathname === '/scripts/vendor/posthog.js') {
        assets.push('sdk');
        return route.fulfill({ body: sdk, contentType: 'text/javascript' });
      }
      let path = resolve(root, '.' + decodeURIComponent(url.pathname));
      if (url.pathname.endsWith('/')) path = join(path, 'index.html');
      if (!path.startsWith(root + sep)) return route.abort();
      try {
        return await route.fulfill({
          body: readFileSync(path),
          contentType: types[extname(path)] || 'application/octet-stream',
        });
      } catch {
        missing.push(url.pathname);
        return route.fulfill({ status: 404, body: '' });
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => errors.push(e.message));
    return { context, page, captured, assets };
  }
  return setup;
}
module.exports = { calculatorSetup, origin };
