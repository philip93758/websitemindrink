// Reusable test-only network guard for browser QA (WEB-20261228-CONTRAST-QA P2.2).
//
// Install immediately after browser.newContext() and BEFORE the first navigation.
// The guard fails closed: every request is intercepted at context level, so the
// protection also covers popups, child tabs, redirects, reloads and exit beacons
// (sendBeacon/fetch/XHR use the same request pipeline). Service workers are
// blocked at context creation (see guardContextOptions) so they cannot bypass
// the guard, and WebSockets are closed.
//
// Modes:
//   'disabled'  - analytics-config.js is served with an empty token, so the
//                 production controller stays inert and never loads the SDK.
//   'synthetic' - analytics-config.js gets a test token and the SDK module is
//                 replaced with an in-memory stub that records events through
//                 window.__events and the __recordAnalytics binding. No real
//                 project token is ever used and no event leaves the browser.
//
// Every blocked request is recorded in guard.attempts (analytics-bound) and
// guard.external (any other non-local request). Normal journeys must see zero
// attempts; dedicated negative controls assert that deliberate sends are
// caught and aborted without egress.
const { readFileSync } = require('node:fs');
const { resolve, join, extname, sep } = require('node:path');

const DEFAULT_ROOT = resolve(__dirname, '..');
const DEFAULT_ORIGIN = 'https://mindrink.me'; // Intercepted locally, never forwarded.
const ANALYTICS_HOSTS = ['eu.i.posthog.com', 'us.i.posthog.com', 'app.posthog.com', 'posthog.com'];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.avif': 'image/avif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
};

// In-memory SDK stub: runs the real before_send sanitizer when present and
// records events locally. Mirrors the established calculator-qa-context pattern.
const SDK_STUB = `let config; const memoryId = crypto.randomUUID();
export default { init(token, options) { config = options || {}; }, capture(event, properties) {
  const before = config.before_send || (e => e);
  const safe = before({ event, properties: { ...properties, distinct_id: memoryId,
    $current_url: location.href, $referrer: 'private-test', volume: 999, result: 123 } });
  if (safe) { window.__events.push(safe); void window.__recordAnalytics(safe); }
} };`;

function isAnalyticsHost(hostname) {
  return ANALYTICS_HOSTS.some(h => hostname === h || hostname.endsWith('.' + h));
}

function guardContextOptions(options = {}) {
  return { ...options, serviceWorkers: 'block' };
}

async function installGuard(context, options = {}) {
  const root = options.root || DEFAULT_ROOT;
  const origin = options.origin || DEFAULT_ORIGIN;
  const mode = options.mode || 'disabled';
  if (!['disabled', 'synthetic'].includes(mode)) throw new Error('unknown guard mode: ' + mode);
  const guard = { mode, attempts: [], external: [], assets: [], events: [], pages: [] };

  context.on('page', page => guard.pages.push(page));
  await context.routeWebSocket('**/*', socket => {
    guard.attempts.push({ url: socket.url(), kind: 'websocket', action: 'closed' });
    socket.close();
  });
  if (mode === 'synthetic') {
    await context.exposeBinding('__recordAnalytics', (_, event) => guard.events.push(event));
  }
  await context.addInitScript(mode => {
    window.__events = [];
    if (mode && mode.privacy === 'gpc') Object.defineProperty(navigator, 'globalPrivacyControl', { value: true });
    if (mode && mode.privacy === 'dnt') Object.defineProperty(navigator, 'doNotTrack', { value: '1' });
    if (mode && mode.privacy === 'optout' && location.protocol === 'https:') {
      localStorage.setItem('mindrink_analytics_opt_out', 'true');
    }
  }, { privacy: options.privacy || null });

  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();

    // Analytics-bound traffic: record and abort unless a local fixture serves it.
    if (isAnalyticsHost(url.hostname)) {
      guard.attempts.push({ url: url.href, method, kind: request.resourceType(), action: 'aborted' });
      return route.abort();
    }
    // First-party ingest-like paths do not exist in production; if one appears,
    // fail closed rather than letting a proxy route carry events.
    if (url.origin === origin && /^\/(e|engage|batch|ingest|decide)\//.test(url.pathname)) {
      guard.attempts.push({ url: url.href, method, kind: request.resourceType(), action: 'aborted-first-party' });
      return route.abort();
    }
    if (url.origin !== origin || (method !== 'GET' && method !== 'HEAD')) {
      guard.external.push({ url: url.href, method });
      return route.abort();
    }
    if (url.pathname === '/scripts/analytics-config.js') {
      guard.assets.push('config');
      const token = mode === 'synthetic' ? 'phc_test' : '';
      return route.fulfill({
        body: 'export const POSTHOG_CONFIG = Object.freeze({ publicToken: ' + JSON.stringify(token) + ', apiHost: "https://eu.i.posthog.com" });',
        contentType: 'text/javascript',
      });
    }
    if (url.pathname.startsWith('/scripts/vendor/posthog')) {
      guard.assets.push('sdk');
      // Always serve the in-memory stub: even a misconfigured token cannot load
      // the real SDK inside a guarded context.
      return route.fulfill({ body: SDK_STUB, contentType: 'text/javascript' });
    }
    // In-memory fixtures for isolated negative controls (never read from disk).
    if (options.fixtures && Object.prototype.hasOwnProperty.call(options.fixtures, url.pathname)) {
      return route.fulfill({ body: options.fixtures[url.pathname], contentType: 'text/html; charset=utf-8' });
    }
    let file = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (file !== root && !file.startsWith(root + sep)) {
      guard.external.push({ url: url.href, method, reason: 'path-escape' });
      return route.abort();
    }
    if (url.pathname.endsWith('/')) file = join(file, 'index.html');
    try {
      return await route.fulfill({ body: readFileSync(file), contentType: TYPES[extname(file)] || 'application/octet-stream' });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  return guard;
}

module.exports = { installGuard, guardContextOptions, isAnalyticsHost, ANALYTICS_HOSTS, DEFAULT_ORIGIN };
