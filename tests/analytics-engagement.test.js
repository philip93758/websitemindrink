import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classifyArrival, engagementLocale } from '../scripts/analytics-engagement.js';
import { createAnalyticsController, normalizePagePath, sanitizePosthogEvent } from '../scripts/analytics-core.js';

const milestone = 'page_foreground_reached';
const config = { publicToken: 'phc_synthetic' };

function fixture(options = {}) {
  let now = 0;
  let timer;
  let reads = 0;
  let focused = true;
  const events = [];
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible', hasFocus: () => focused });
  Object.defineProperty(doc, 'referrer', { get() { reads++; return 'https://WWW.Google.com/CANARY?q=CANARY'; } });
  const browser = Object.assign(new EventTarget(), {
    document: doc, performance: { now: () => now },
    setTimeout(fn, delay) {
      assert.equal(timer, undefined);
      timer = { fn, at: now + delay };
      return timer;
    },
    clearTimeout(id) { if (id === timer) timer = undefined; },
  });
  const sdk = {
    init(token, settings) { this.filter = settings.before_send; },
    capture(event, properties) { events.push(this.filter({ event, properties })); },
  };
  const controller = createAnalyticsController({
    browser, getContext: () => ({ pathname: '/en-gb/alcohol-unit-calculator/', locale: 'en' }),
    loadConfig: async () => config, loadPosthog: async () => sdk, ...options,
  });
  controller.sitePageViewed();
  controller.sitePageViewed();
  return {
    controller, events, doc, browser,
    reads: () => reads,
    pending: () => !!timer,
    marks: () => events.filter(e => e.event === milestone).map(e => e.properties.threshold_seconds),
    tick(ms) {
      now += ms;
      if (timer && now >= timer.at) timer.fn();
    },
    signal(type) {
      if (type === 'focus' || type === 'blur') focused = type === 'focus';
      const target = ['focus', 'blur', 'pageshow', 'pagehide'].includes(type) ? browser : doc;
      target.dispatchEvent(new Event(type));
    },
  };
}

test('exact canonical routes and directory aliases only; no lookalikes or truncation', () => {
  const paths = new Set();
  for (const locale of ['en', 'fr', 'es', 'de', 'pt', 'it', 'id', 'ja']) {
    const prefix = locale === 'en' ? '/' : '/' + locale + '/';
    for (const suffix of ['', 'alcohol-unit-calculator/', 'blog/best-alcohol-tracking-apps.html',
      'blog/why-weekly-drinking-patterns-matter.html', 'blog/what-counts-as-a-drink-alcohol-units.html',
      ...(locale === 'en' ? ['en-gb/alcohol-unit-calculator/'] : [])]) {
      const path = prefix + suffix;
      assert.equal(engagementLocale(path), locale);
      if (path.endsWith('/')) assert.equal(normalizePagePath(path + 'index.html'), path);
      paths.add(path);
    }
    const html = readFileSync('.' + prefix + 'privacy.html', 'utf8');
    const section = html.slice(html.indexOf('PostHog'), html.indexOf('data-analytics-opt-out'));
    for (const word of ['Google', '10', '30', 'Do Not Track', 'Global Privacy Control']) assert.ok(section.includes(word), locale);
    assert.ok(html.includes('90'));
  }
  assert.equal(paths.size, 41);
  for (const path of ['//', '/en/', '/en-gb/', '/help/', '/privacy.html', '/preview/', '/blog/', '/\\',
    '/de//', '/DE/', '/fr/../', '/en-gb/alcohol-unit-calculator/foo', '/' + 'x'.repeat(250)]) {
    assert.equal(engagementLocale(normalizePagePath(path)), null);
  }
});

test('referrer classification rejects ambiguous authorities and never returns input', () => {
  for (const [source, cases] of Object.entries({
    google: ['https://WWW.GOOGLE.com/a?CANARY#CANARY', 'https://www.google.co.uk/'],
    other_search: ['https://www.bing.com/', 'http://duckduckgo.com'],
    internal: ['https://mindrink.me/', 'https://WWW.mindrink.me:443/path'],
    other_external: ['https://www.google.com.example.org/', 'https://x.mindrink.me/', 'https://example.org/'],
    unknown: ['', undefined, 'garbage', 'https:google.com', 'https://@www.google.com',
      'https://x:y@mindrink.me/', 'file:///path', 'https://www.google.com:444/', 'https://bad..com/', 'https://www.google.com\\evil'],
  })) for (const value of cases) assert.equal(classifyArrival(value), source);
});

test('forged properties cannot cross event boundaries', () => {
  const filter = (event, extra) => sanitizePosthogEvent({ event, $set: { raw: 'CANARY' }, properties: {
    locale: 'en', page_path: '/', arrival_source: 'google', threshold_seconds: 10, result: 99,
    calculator_type: 'CANARY', to_page_path: 'https://CANARY', ...extra,
  } });
  assert.deepEqual(filter(milestone).properties, { locale: 'en', page_path: '/', threshold_seconds: 10 });
  for (const threshold_seconds of [0, 9.9, '10', 31, Infinity]) assert.equal(filter(milestone, { threshold_seconds }), null);
  for (const page_path of ['/privacy.html', '/de/', '/?x', '/index.html', '/preview/']) assert.equal(filter(milestone, { page_path }), null);
  for (const extra of [{ arrival_source: 'CANARY' }, { page_path: '/help/' }]) {
    const safe = filter('site_page_viewed', extra);
    assert.ok(!JSON.stringify(safe).includes('CANARY'));
    assert.equal(safe.properties.arrival_source, undefined);
    assert.equal(safe.properties.threshold_seconds, undefined);
  }
  assert.deepEqual(filter('calculator_started').properties, { locale: 'en', page_path: '/' });
});

test('one view, 9.9/10/30 seconds, delayed timers, cache restore and new document', async () => {
  const f = fixture();
  await f.controller.ready();
  assert.equal(f.reads(), 1);
  assert.equal(f.events.length, 1);
  assert.equal(f.events[0].properties.arrival_source, 'google');
  f.tick(9900);
  assert.deepEqual(f.marks(), []);
  f.tick(100);
  assert.deepEqual(f.marks(), [10]);
  f.signal('pagehide');
  f.signal('freeze');
  f.signal('pageshow');
  f.tick(60000);
  assert.deepEqual(f.marks(), [10]);
  f.signal('resume');
  f.tick(20000);
  f.signal('pageshow');
  f.tick(50000);
  assert.deepEqual(f.marks(), [10, 30]);
  assert.equal(f.pending(), false);
  assert.ok(!JSON.stringify(f.events).includes('CANARY'));
  const fresh = fixture();
  await fresh.controller.ready();
  fresh.tick(34000);
  assert.deepEqual(fresh.marks(), [10, 30]);
});

test('hidden, prerender and overlapping focus events never add background time', async () => {
  const f = fixture();
  f.doc.prerendering = true;
  await f.controller.ready();
  f.tick(60000);
  f.doc.prerendering = false;
  f.signal('prerenderingchange');
  f.tick(6000);
  f.doc.visibilityState = 'hidden';
  f.signal('visibilitychange');
  f.signal('blur');
  f.signal('blur');
  f.tick(60000);
  f.signal('focus');
  f.doc.visibilityState = 'visible';
  f.signal('visibilitychange');
  f.signal('focus');
  f.tick(3999);
  assert.deepEqual(f.marks(), []);
  f.tick(1);
  assert.deepEqual(f.marks(), [10]);
});

test('veto, unavailable config and failed SDK do not read referrals or start observation', async () => {
  for (const options of [{ privacySignal: true }, { storage: { getItem: () => 'true' } },
    { loadConfig: async () => ({ publicToken: '   ' }) }, { loadPosthog: async () => { throw Error('offline'); } }]) {
    const f = fixture(options);
    await f.controller.ready();
    f.tick(40000);
    assert.equal(f.reads(), 0);
    assert.equal(f.pending(), false);
    assert.deepEqual(f.events, []);
  }
});

test('late SDK cannot replay a disabled queue; disabled time never counts', async () => {
  for (const veto of [true, false]) {
    let resolve;
    const pending = new Promise(done => { resolve = done; });
    const f = fixture({ loadConfig: () => pending });
    f.tick(45000);
    if (veto) await f.controller.setOptOut(true);
    resolve(config);
    await f.controller.ready();
    assert.equal(f.reads(), veto ? 0 : 1);
    f.tick(9999);
    assert.deepEqual(f.marks(), []);
    f.tick(1);
    assert.deepEqual(f.marks(), veto ? [] : [10]);
  }
});

test('opt-out between thresholds, on hidden resume and with inaccessible storage', async () => {
  for (const mode of ['storage', 'signal', 'local']) {
    let blocked = false;
    const f = fixture({
      privacySignal: () => mode === 'signal' && blocked,
      storage: { getItem() {
        if (mode === 'local') throw Error('unavailable');
        return mode === 'storage' && blocked ? 'true' : null;
      } },
    });
    await f.controller.ready();
    f.tick(10000);
    f.signal('blur');
    blocked = true;
    if (mode === 'local') await f.controller.setOptOut(true);
    f.signal('focus');
    f.tick(60000);
    f.controller.calculationCompleted();
    assert.deepEqual(f.marks(), [10]);
    assert.equal(f.events.length, 2);
    assert.equal(f.pending(), false);
  }
});
