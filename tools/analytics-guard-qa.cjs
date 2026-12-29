// Synthetic positive/negative browser tests for the QA network guard (P2.2).
// Proves: measurement works inside a synthetic fixture; protected traffic
// cannot escape (opt-out, DNT, GPC, reload, new tab, exit beacon, deliberate
// forbidden sends, multi-tab); per-locale and UK coverage. No real token, no
// live event, no external egress: every request is intercepted by the guard.
//
// Run: node tools/analytics-guard-qa.cjs
const assert = require('node:assert/strict');
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const { installGuard, guardContextOptions, DEFAULT_ORIGIN } = require('./qa-network-guard.cjs');

const locales = ['en', 'de', 'es', 'fr', 'id', 'it', 'ja', 'pt'];
const prefix = l => (l === 'en' ? '' : l + '/');
const homePath = l => '/' + prefix(l);

const BEACON_FIXTURE = `<!DOCTYPE html><html lang="en"><head><title>guard fixture</title></head><body>
<script>
// Deliberate forbidden sends: analytics host, first-party ingest-like path, external host.
fetch('https://eu.i.posthog.com/e/', { method: 'POST', body: '{}' }).catch(() => {});
const xhr = new XMLHttpRequest(); xhr.open('POST', 'https://eu.i.posthog.com/batch/'); xhr.send('{}');
navigator.sendBeacon('https://eu.i.posthog.com/e/', '{}');
fetch('/e/', { method: 'POST', body: '{}' }).catch(() => {});
fetch('https://example.com/collect', { method: 'POST', body: '{}' }).catch(() => {});
</script></body></html>`;

async function main() {
  const channel = process.env.MINDRINK_BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined);
  let browser;
  try { browser = await chromium.launch({ headless: true, ...(channel ? { channel } : {}) }); }
  catch { browser = await chromium.launch({ headless: true }); }
  let passed = 0;
  const ok = (label, condition) => { assert.ok(condition, label); passed++; console.log('ok - ' + label); };
  ok('service worker blocking cannot be overridden', guardContextOptions({ serviceWorkers: 'allow' }).serviceWorkers === 'block');

  async function newGuardedPage(options = {}) {
    const context = await browser.newContext(guardContextOptions({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }));
    const guard = await installGuard(context, options);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    return { context, guard, page };
  }

  // 1. Positive: a normal synthetic visit still emits the expected events.
  {
    const { context, guard, page } = await newGuardedPage({ mode: 'synthetic' });
    await page.goto(DEFAULT_ORIGIN + '/');
    await page.waitForTimeout(400);
    const names = guard.events.map(e => e.event);
    ok('positive: synthetic visit emits site_page_viewed', names.includes('site_page_viewed'));
    ok('positive: config and SDK stub loaded from local fixtures', guard.assets.includes('config') && guard.assets.includes('sdk'));
    ok('positive: zero analytics attempts and zero external requests', guard.attempts.length === 0 && guard.external.length === 0);
    const view = guard.events.find(e => e.event === 'site_page_viewed');
    ok('positive: event properties stay aggregate (locale+page_path only)', view && view.properties.locale === 'en' && view.properties.page_path === '/');
    await context.close();
  }

  // 2. Negative: disabled mode never loads the SDK and sends nothing.
  {
    const { context, guard, page } = await newGuardedPage({ mode: 'disabled' });
    await page.goto(DEFAULT_ORIGIN + '/');
    await page.waitForTimeout(400);
    ok('disabled: no events captured', guard.events.length === 0);
    ok('disabled: config requested but SDK never loaded (empty token stays inert)', guard.assets.includes('config') && !guard.assets.includes('sdk'));
    ok('disabled: zero attempts and zero external', guard.attempts.length === 0 && guard.external.length === 0);
    await context.close();
  }

  // 3-5. Opt-out, DNT, GPC suppress measurement entirely (per locale + UK below).
  for (const privacy of ['optout', 'dnt', 'gpc']) {
    const { context, guard, page } = await newGuardedPage({ mode: 'synthetic', privacy });
    await page.goto(DEFAULT_ORIGIN + '/');
    await page.waitForTimeout(400);
    ok(privacy + ': zero events captured', guard.events.length === 0);
    ok(privacy + ': analytics configuration never requested', !guard.assets.includes('config') && !guard.assets.includes('sdk'));
    ok(privacy + ': zero attempts and zero external', guard.attempts.length === 0 && guard.external.length === 0);
    await context.close();
  }

  // 6. Reload stays guarded and does not duplicate or leak.
  {
    const { context, guard, page } = await newGuardedPage({ mode: 'synthetic' });
    await page.goto(DEFAULT_ORIGIN + '/about.html');
    await page.waitForTimeout(300);
    const before = guard.events.length;
    await page.reload();
    await page.waitForTimeout(400);
    ok('reload: events captured for both loads', guard.events.length > before);
    ok('reload: zero attempts and zero external after reload', guard.attempts.length === 0 && guard.external.length === 0);
    await context.close();
  }

  // 7. New tab: popups inherit the context-level guard; external popups abort.
  {
    const { context, guard, page } = await newGuardedPage({ mode: 'synthetic' });
    await page.goto(DEFAULT_ORIGIN + '/');
    await page.waitForTimeout(300);
    const [popup] = await Promise.all([
      context.waitForEvent('page'),
      page.evaluate(() => { window.open('/about.html', '_blank'); }),
    ]);
    await popup.waitForLoadState('load').catch(() => {});
    await page.waitForTimeout(300);
    ok('new tab: popup opened inside the guarded context', guard.pages.length >= 2);
    ok('new tab: zero attempts and zero external from popup', guard.attempts.length === 0 && guard.external.length === 0);
    await page.evaluate(() => { window.open('https://eu.i.posthog.com/', '_blank'); });
    await page.waitForTimeout(400);
    ok('new tab: external analytics popup aborted and recorded', guard.attempts.some(a => a.url.includes('posthog.com')));
    await context.close();
  }

  // 8. Exit beacon: sendBeacon/fetch on the way out are aborted, never sent.
  {
    const { context, guard, page } = await newGuardedPage({ mode: 'synthetic' });
    await page.goto(DEFAULT_ORIGIN + '/');
    await page.evaluate(() => {
      window.addEventListener('pagehide', () => {
        navigator.sendBeacon('/batch/', '{}');
        fetch('/e/', { method: 'POST', body: '{}', keepalive: true }).catch(() => {});
      }, { once: true });
    });
    ok('exit: no attempts before navigation', guard.attempts.length === 0);
    await page.goto(DEFAULT_ORIGIN + '/about.html');
    const caught = (path, kind) => guard.attempts.some(a =>
      a.url === DEFAULT_ORIGIN + path && a.method === 'POST' && a.kind === kind && a.action === 'aborted-first-party');
    ok('exit: pagehide beacon and keepalive fetch both aborted', caught('/batch/', 'ping') && caught('/e/', 'fetch'));
    ok('exit: no unexpected requests', guard.attempts.length === 2 && guard.external.length === 0);
    await context.close();
  }

  // 9. Forbidden-send control: an isolated fixture deliberately fires every
  //    transport at analytics and external hosts; the guard must catch all.
  {
    const { context, guard, page } = await newGuardedPage({
      mode: 'disabled',
      fixtures: { '/__guard-fixture__/beacon.html': BEACON_FIXTURE },
    });
    await page.goto(DEFAULT_ORIGIN + '/__guard-fixture__/beacon.html');
    await page.waitForTimeout(600);
    const posthog = guard.attempts.filter(a => a.url.includes('posthog.com'));
    ok('control: fetch, XHR and beacon to the analytics host all caught', posthog.length >= 3);
    ok('control: first-party ingest-like path caught', guard.attempts.some(a => a.action === 'aborted-first-party'));
    ok('control: external host caught', guard.external.some(e => e.url.includes('example.com')));
    ok('control: every attempt aborted, nothing fulfilled', guard.attempts.every(a => a.action.startsWith('aborted')));
    await context.close();
  }

  // 10. Multi-tab: two pages in one context are both guarded.
  {
    const { context, guard, page } = await newGuardedPage({ mode: 'synthetic' });
    const second = await context.newPage();
    await Promise.all([page.goto(DEFAULT_ORIGIN + '/'), second.goto(DEFAULT_ORIGIN + '/about.html')]);
    await page.waitForTimeout(400);
    ok('multi-tab: both pages emitted synthetic events locally', guard.events.length >= 2);
    ok('multi-tab: zero attempts and zero external', guard.attempts.length === 0 && guard.external.length === 0);
    await context.close();
  }

  // 11. Per-locale + UK: positive synthetic visit and opt-out suppression.
  for (const locale of [...locales, 'en-gb']) {
    const path = locale === 'en-gb' ? '/en-gb/alcohol-unit-calculator/' : homePath(locale);
    const expectedLocale = locale === 'en-gb' ? 'en' : locale;
    {
      const { context, guard, page } = await newGuardedPage({ mode: 'synthetic' });
      await page.goto(DEFAULT_ORIGIN + path);
      await page.waitForTimeout(400);
      const view = guard.events.find(e => e.event === 'site_page_viewed');
      ok('locale ' + locale + ': synthetic page view captured with locale ' + expectedLocale, !!view && view.properties.locale === expectedLocale);
      ok('locale ' + locale + ': zero attempts/external', guard.attempts.length === 0 && guard.external.length === 0);
      await context.close();
    }
    for (const privacy of ['optout', 'dnt', 'gpc']) {
      const { context, guard, page } = await newGuardedPage({ mode: 'synthetic', privacy });
      await page.goto(DEFAULT_ORIGIN + path);
      await page.waitForTimeout(300);
      ok('locale ' + locale + ': ' + privacy + ' suppresses analytics before config or SDK load',
        guard.assets.length === 0 && guard.events.length === 0 && guard.attempts.length === 0 && guard.external.length === 0);
      await context.close();
    }
  }

  await browser.close();
  console.log('PASS: ' + passed + ' analytics guard assertions');
}

main().catch(e => { console.error('FAIL: ' + e.message); process.exit(1); });
