const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const origin = 'http://127.0.0.1:4175',
  guide = 'blog/best-alcohol-tracking-apps.html';
const langs = ['en', 'de', 'es', 'fr', 'id', 'it', 'ja', 'pt'],
  sizes = [
    [320, 568],
    [360, 740],
    [390, 844],
    [430, 932],
    [1280, 900],
  ];
const root = path.resolve(__dirname, '..'),
  out = process.env.APP_GUIDE_REPORT;
const failures = [],
  results = [];
if (out) fs.mkdirSync(out, { recursive: true });
async function setup(b, lang, width, height, javaScriptEnabled = true, reducedMotion = 'reduce') {
  const c = await b.newContext({
    locale: lang,
    viewport: { width, height },
    isMobile: width < 768,
    hasTouch: width < 768,
    javaScriptEnabled,
    reducedMotion,
    serviceWorkers: 'block',
  });
  await c.routeWebSocket('**/*', (ws) => {
    failures.push('unexpected socket');
    ws.close();
  });
  await c.route('**/*', (r) => {
    const u = new URL(r.request().url()),
      f = path.resolve(
        root,
        '.' + decodeURIComponent(u.pathname),
        u.pathname.endsWith('/') ? 'index.html' : '',
      );
    if (
      u.origin !== origin ||
      !f.startsWith(root + path.sep) ||
      r.request().method() !== 'GET' ||
      !fs.existsSync(f)
    ) {
      failures.push([lang, width, u.pathname]);
      return r.abort();
    }
    return r.fulfill({ path: f });
  });
  c.setDefaultTimeout(4500);
  c.on('weberror', (e) => failures.push([lang, width, e.error().message]));
  return c;
}

const snap = (p, key) => (out ? p.screenshot({ path: path.join(out, key + '.png') }) : null);
async function settle(p) {
  // Poll via Playwright: requestAnimationFrame callbacks are disabled without page scripts.
  const deadline = Date.now() + 4500;
  let last, stableSince;
  while (Date.now() < deadline) {
    const [ready, y, height] = await p.evaluate(() => [
      document.fonts.status === 'loaded',
      scrollY,
      document.body.offsetHeight,
    ]);
    const position = y + ':' + height;
    if (!ready || last !== position) stableSince = Date.now();
    else if (Date.now() - stableSince >= 70) return;
    last = position;
  }
  throw Error('Layout did not settle');
}
async function measure(p, key) {
  await settle(p);
  await snap(p, key + '-top');
  await p.locator('main a[href="#app-options"]').click();
  await settle(p);
  await snap(p, key);
  return p.evaluate(() => {
    const h = document.querySelector('#app-options'),
      list = document.querySelector('.tracker-comparison'),
      end = document.querySelector('.app-sources') || list;
    const rect = (e) => e.getBoundingClientRect(),
      header = rect(document.querySelector('header')).bottom;
    const count = (sel) =>
      [...list.querySelectorAll(sel)].filter(
        (e) => rect(e).top >= header && rect(e).bottom <= innerHeight + 1,
      ).length;
    return {
      key: document.documentElement.lang + innerWidth,
      header,
      y: rect(h).top,
      focus: h === document.activeElement,
      rows: count(':scope > div'),
      names: count('dt'),
      list: Math.round(rect(list).height),
      total: Math.round(rect(end).bottom - rect(h).top),
      overflow: document.documentElement.scrollWidth - innerWidth,
      disclosure: h.nextElementSibling.textContent,
    };
  });
}
const copy = require('../tests/fixtures/app-comparison.json');
const slugs = ['drinkcontrol', 'reframe', 'try-dry', 'mindrink'];
const week = 'blog/why-weekly-drinking-patterns-matter.html#example-week';
const sources = '.tracker-comparison + details.app-sources';
const overview = '#app-options';
async function landed(p, id) {
  await p.waitForURL((u) => u.hash === id);
  await settle(p);
  const target = p.locator(id);
  assert.equal(await target.count(), 1);
  assert.ok(
    await target.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return (
        document.activeElement === e &&
        r.top >= document.querySelector('header').getBoundingClientRect().bottom - 1 &&
        r.bottom <= innerHeight + 1
      );
    }),
    id + ' focus or clearance',
  );
}
async function checkOverflow(p) {
  const bad = await p.evaluate(() =>
    [...document.querySelectorAll('html,.tracker-comparison *, .app-sources, .app-sources *, .review-back')]
      .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
      .map((e) => e.tagName + e.className),
  );
  assert.deepEqual(bad, []);
}
async function checkOverview(p, f) {
  await landed(p, overview);
  assert.equal(await p.locator('#app-options + p').textContent(), f.disclosure);
  assert.equal(await p.locator('#app-options + p + .app-platforms').textContent(), f.platform);
  assert.ok(
    await p.locator('#app-options + p').evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight),
  );
  assert.equal(await p.locator('.guide-menu[open], .language-dropdown[open]').count(), 0);
  assert.equal(await p.locator('.tracker-comparison>div').count(), 4);
  assert.equal(await p.locator('.guide-menu a').count(), 9);
  assert.equal(await p.locator('.language-option').count(), 8);
  assert.equal(await p.locator('[data-app-comparison-section]').getAttribute('id'), 'review-mindrink');
  assert.equal(await p.locator('.cta a.btn').count(), 2);
  assert.equal(await p.locator('main a[href$="/import-drinkcontrol-to-mindrink.html"]').count(), 1);
  for (const [i, [name, cost, summary]] of f.rows.entries()) {
    const row = p.locator('.tracker-comparison>div').nth(i);
    assert.equal(await row.locator('dt a').textContent(), name);
    assert.equal(await row.locator('dt span').textContent(), cost);
    assert.equal(await row.locator('dd').textContent(), summary);
  }
  await checkOverflow(p);
}
async function keyboard(p, link) {
  for (let i = 0; i < 20; i++) {
    if (await link.evaluate((e) => document.activeElement === e)) {
      assert.ok(await link.evaluate((e) => parseFloat(getComputedStyle(e).outlineWidth) >= 2));
      return p.keyboard.press('Enter');
    }
    await p.keyboard.press('Tab');
  }
  throw Error('Tab did not reach ' + (await link.textContent()));
}
async function trip(p, f, i, touch, key) {
  const slug = slugs[i],
    choice = '#choice-' + slug,
    review = '#review-' + slug;
  const a = p.locator(choice),
    back = p.locator(review).locator('xpath=ancestor::section[1]').locator('.review-back');
  assert.equal(await a.getAttribute('href'), review);
  if (touch) await a.tap();
  else await keyboard(p, a);
  await landed(p, review);
  assert.equal(await p.locator(review).textContent(), i + 1 + '. ' + f.rows[i][0]);
  assert.equal(await back.getAttribute('aria-label'), f.back + ' · ' + f.rows[i][0]);
  assert.equal(await back.getAttribute('href'), choice);
  if (key && i === 1) await snap(p, key + '-review');
  if (touch) await back.tap();
  else await keyboard(p, back);
  await landed(p, choice);
  assert.ok(await a.evaluate((link) => {
    const name = link.getBoundingClientRect();
    const description = link.closest('dt').nextElementSibling.getBoundingClientRect();
    return name.right <= description.left || name.bottom <= description.top;
  }), 'The return target must not overlap the summary');
  if (key && i === 1) await snap(p, key + '-return');
}
async function panel(p, f, touch, key) {
  const box = p.locator(sources),
    sum = box.locator('summary');
  assert.equal(await box.count(), 1);
  assert.equal(await sum.textContent(), f.panel);
  assert.ok((await sum.ariaSnapshot()).includes(f.panel));
  assert.equal(await box.evaluate((e) => e.open), false);
  const toggle = async (open, k) => {
    if (touch) await sum.tap();
    else await sum.press(k);
    assert.equal(await box.evaluate((e) => e.open), open);
  };
  await toggle(true, 'Enter');
  await toggle(false, 'Space');
  await toggle(true, 'Space');
  await checkOverflow(p);
  assert.deepEqual(
    await box.locator('dl>div').evaluateAll((ds) => ds.map((d) => d.querySelectorAll('a').length)),
    [3, 2, 3, 3],
  );
  assert.deepEqual(
    await box.locator('a').evaluateAll((as) => as.map((a) => [a.getAttribute('href'), a.textContent])),
    f.sources,
  );
  const sizes = await p
    .locator('.tracker-comparison a,.review-back,.app-sources a,.app-sources summary')
    .evaluateAll((as) =>
      as.map((a) => {
        const r = a.getBoundingClientRect();
        return [r.width, r.height, r.top, r.bottom];
      }),
    );
  assert.equal(sizes.length, 20);
  assert.ok(
    sizes.every(([w, h, t], i) => w >= 44 && h >= 44 && (!i || t >= sizes[i - 1][3] - 1)),
    JSON.stringify(sizes),
  );
  if (key) {
    await sum.evaluate((e) => e.scrollIntoView());
    await snap(p, key + '-sources');
  }
  return [0, 1].map((i) => Math.min(...sizes.map((s) => s[i])));
}
async function onward(p, prefix) {
  const a = p.locator(sources + ' a[href$="#example-week"]');
  await p.evaluate(() => {
    window.__guideDocument = true;
  });
  await a.scrollIntoViewIfNeeded();
  const start = await p.evaluate(() => [location.href, scrollY]);
  await a.click();
  await p.waitForURL(origin + prefix + week);
  await settle(p);
  assert.ok(
    await p
      .locator('.diary-example #example-week')
      .evaluate(
        (e) =>
          e.getBoundingClientRect().top >=
          document.querySelector('header').getBoundingClientRect().bottom - 1,
      ),
  );
  assert.equal(await p.locator('.diary-example .diary-days dt').count(), 7);
  await p.goBack();
  await p.waitForURL(start[0]);
  await settle(p);
  const state = await p.evaluate(() => ({
    url: location.pathname + location.hash,
    scroll: scrollY,
    focus: document.activeElement.tagName,
    open: document.querySelector('.app-sources').open,
    cached: !!window.__guideDocument,
  }));
  if (!state.open) await p.locator(sources + ' summary').click();
  assert.ok(await a.isVisible());
  assert.ok(state.url.startsWith(prefix + guide));
  return { ...state, previous: start[1] };
}
const openings = require('../tests/fixtures/comparison-opening.json');
async function opening(p, response, lang, r) {
  assert.equal(response.status(), 200);
  await settle(p);
  const raw = await response.text();
  const [heading, title, description, intro] = openings[lang];
  const expected = [heading, title, description, intro, title, description, title, description];
  const meta = await p.evaluate((raw) => {
    function read(doc) {
      const one = (selector) => {
        const nodes = doc.querySelectorAll(selector);
        if (nodes.length !== 1) throw Error(selector + ': ' + nodes.length);
        return nodes[0];
      };
      const article = [...doc.querySelectorAll('script[type="application/ld+json"]')]
        .map(e => JSON.parse(e.textContent)).find(x => x['@type'] === 'BlogPosting');
      one('h1 + p + .guide-jump[href="#app-options"]');
      return {
        lang: doc.documentElement.lang,
        fields: ['h1','title','meta[name="description"]','h1 + p','meta[property="og:title"]',
          'meta[property="og:description"]','meta[name="twitter:title"]','meta[name="twitter:description"]']
          .map(s => one(s).content ?? one(s).textContent.trim()),
        headline: article.headline, summary: article.description,
        canonical: one('link[rel="canonical"]').getAttribute('href'),
        locales: [...doc.querySelectorAll('link[hreflang]')].map(e => e.hreflang).sort(),
      };
    }
    return [read(new DOMParser().parseFromString(raw, 'text/html')), read(document)];
  }, raw);
  assert.deepEqual(meta[0], meta[1]);
  const m = meta[0];
  assert.deepEqual(m.fields, expected);
  assert.equal(m.lang, lang === 'pt' ? 'pt-BR' : lang);
  assert.equal(m.headline, heading);
  if (lang === 'de') assert.equal(m.summary, description);
  assert.equal(m.canonical, r.url.replace(origin, 'https://mindrink.me'));
  assert.deepEqual(m.locales, [...langs.map(locale => locale === 'pt' ? 'pt-BR' : locale), 'x-default'].sort());
  r.metadata = true;
  r.hero = await p.evaluate(() => {
    const header = document.querySelector('header').getBoundingClientRect().bottom;
    return ['h1', 'h1 + p', '.guide-jump'].map(s => {
      const e = document.querySelector(s), b = e.getBoundingClientRect();
      return { top:b.top, bottom:b.bottom, clearance:b.top-header,
        fits:b.top >= header-1 && b.bottom <= innerHeight+1 && b.left >= 0 && b.right <= innerWidth &&
          e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)) };
    });
  });
  await snap(p, r.key + '-' + r.js + '-opening');
  if (!r.hero.every(x => x.fits)) failures.push([r.key,r.js,'opening fit',r.hero]);
  await p.evaluate(() => document.documentElement.style.setProperty('font-size','200%','important'));
  await settle(p);
  r.zoom = await p.evaluate(() => [...document.querySelectorAll('html,header *,main *')]
    .filter(e => e.clientWidth && e.scrollWidth > e.clientWidth+1 && e.getBoundingClientRect().height > 2)
    .map(e => e.tagName + '.' + e.className));
  if (r.zoom.length) failures.push([r.key,r.js,'200% overflow',r.zoom]);
  await p.evaluate(() => document.documentElement.style.removeProperty('font-size'));
  await settle(p);
}
async function run(b, lang, [width, height], js) {
  const prefix = lang === 'en' ? '/' : '/' + lang + '/',
    url = origin + prefix + guide,
    key = lang + width,
    phone = width < 768,
    f = copy[lang];
  const c = await setup(b, lang, width, height, js),
    p = await c.newPage(),
    r = { key, url, js, trips: [] };
  results.push(r);
  const shot = js && width === 390 ? key : null;
  let stage = 'overview';
  try {
    await opening(p, await p.goto(url), lang, r);
    await keyboard(p, p.locator('.guide-jump'));
    await checkOverview(p, f);
    await p.goto('about:blank');
    await p.goto(url);
    if (js) r.layout = await measure(p, key);
    else if (phone) await p.locator('.guide-jump').tap();
    else await p.locator('.guide-jump').click();
    await checkOverview(p, f);
    if (js) assert.ok(r.layout.rows >= (width === 320 ? 1 : width === 360 ? 3 : 4));
    r.overview = true;
    for (let i = 0; i < 4; i++) {
      stage = slugs[i];
      await trip(p, f, i, phone && js, shot);
      r.trips.push(stage);
    }
    stage = 'history';
    await p.goto(url + overview);
    await landed(p, overview);
    await p.locator('#choice-drinkcontrol').click();
    await landed(p, '#review-drinkcontrol');
    await p.goBack();
    await p.waitForURL(url + overview);
    await settle(p);
    assert.ok(
      await p
        .locator('#app-options')
        .evaluate(
          (e) => e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().bottom <= innerHeight,
        ),
    );
    await p.goForward();
    await p.waitForURL(url + '#review-drinkcontrol');
    await settle(p);
    assert.ok(
      await p
        .locator('#review-drinkcontrol')
        .evaluate(
          (e) => e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().bottom <= innerHeight,
        ),
    );
    r.history = true;
    stage = 'sources';
    r.minimum = await panel(p, f, phone && js, shot);
    {
      stage = 'week';
      if (js) r.week = await onward(p, prefix);
      stage = 'direct';
      await p.goto('about:blank');
      await p.goto(url + overview);
      await checkOverview(p, f);
      r.direct = true;
      await p.reload();
      await settle(p);
      assert.ok(await p.locator('#app-options + p').evaluate(e =>
        e.getBoundingClientRect().top >= document.querySelector('header').getBoundingClientRect().bottom &&
        e.getBoundingClientRect().bottom <= innerHeight));
      stage = 'tracker';
      const tracker = prefix + 'what-to-look-for-in-alcohol-tracker.html';
      if (width === 390) {
        await p.goto(origin + prefix + 'discover/');
        await p.locator('main a[href="' + tracker + '"]').click();
        await p.waitForURL(origin + tracker);
        r.discover = true;
      } else await p.goto(origin + tracker);
      const entry = p.locator('main a[href="' + prefix + guide + overview + '"]');
      assert.equal(await entry.count(), 1);
      await entry.first().click();
      await checkOverview(p, f);
      r.tracker = true;
      await snap(p, key + '-' + js + '-tracker');
      await trip(p, f, 0, phone);
      if (width === 390) {
        await trip(p, f, 1, true);
        await trip(p, f, 3, true);
        r.full = true;
      }
    }
  } catch (e) {
    failures.push([key, js, stage, e.stack.slice(0, 480)]);
    await snap(p, key + '-' + js + '-failure');
  } finally {
    await c.close();
  }
}
async function controls(b, lang) {
  const reloadFocus = [];
  const prefix = lang === 'en' ? '/' : '/' + lang + '/',
    url = origin + prefix + guide;
  const c = await setup(b, lang, 390, 844),
    p = await c.newPage();
  try {
    for (const id of [overview, ...slugs.flatMap((s) => ['#choice-' + s, '#review-' + s])]) {
      await p.goto('about:blank');
      await p.goto(url + id);
      await landed(p, id);
      await p.reload();
      await settle(p);
      // Reload can restore the scroll position without re-focusing the anchor.
      const state = await p.locator(id).evaluate((e) => {
        const r = e.getBoundingClientRect();
        return {
          visible:
            r.top >= document.querySelector('header').getBoundingClientRect().bottom - 1 &&
            r.bottom <= innerHeight + 1,
          focused: e === document.activeElement,
        };
      });
      assert.ok(state.visible, id + ' not visible on reload');
      if (state.focused) reloadFocus.push(id);
      assert.equal(await p.locator('.app-sources[open]').count(), 0);
    }
    for (const suffix of ['', '#unknown']) {
      await p.goto('about:blank');
      await p.goto(url + suffix);
      await settle(p);
      assert.equal(await p.evaluate(() => scrollY), 0);
      assert.equal(await p.locator('.app-sources[open], .tracker-comparison :target').count(), 0);
    }
    await p.locator('.guide-jump').press('Enter');
    await landed(p, overview);
    await trip(p, copy[lang], 0, false);
    await p.keyboard.press('Tab');
    assert.ok(await p.locator('#choice-reframe:focus').count());
    await p.locator(sources + ' summary').press('Tab');
    assert.equal(await p.locator('.app-sources a:focus').count(), 0);
    await p.addStyleTag({ content: 'html {font-size:200% !important}' });
    await p.locator(sources + ' summary').press('Space');
    await checkOverflow(p);
    await p.locator('#choice-try-dry').press('Enter');
    await landed(p, '#review-try-dry');
    await p.locator('a[href="#choice-try-dry"]').press('Enter');
    await landed(p, '#choice-try-dry');
    assert.ok(
      await p.locator('#choice-try-dry').evaluate((a) => parseFloat(getComputedStyle(a).outlineWidth) >= 2),
    );
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    await p.goto(url);
    await p.locator('.guide-jump').tap();
    await landed(p, overview);
    await trip(p, copy[lang], 3, true);
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.locator('.guide-menu summary').click();
    await p.locator('.guide-menu a').nth(5).click();
    await p.waitForURL(origin + prefix + week.split('#')[0]);
    await p.goto(url);
    await p.locator('.menu-toggle').click();
    await p.locator('.language-toggle').click();
    const next = lang === 'en' ? '/fr/' : '/';
    await p.locator('.language-option[href="' + next + guide + '"]').click();
    await p.waitForURL(origin + next + guide);
    return { reloadFocus };
  } catch (e) {
    failures.push([lang, 'controls', e.stack.slice(0, 480)]);
    await snap(p, lang + '-control-failure');
    return false;
  } finally {
    await c.close();
  }
}
(async () => {
  const b = await chromium.launch();
  try {
    const jobs = langs.flatMap((l) => sizes.flatMap((s) => [true, false].map((js) => [l, s, js])));
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (jobs.length) await run(b, ...jobs.shift());
      }),
    );
    const extra = {};
    for (const lang of langs) extra[lang] = await controls(b, lang);
    const report = { version: b.version(), results, extra, failures };
    if (out) fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(report, null, 2));
    console.log({
      layouts: results.length,
      trips: results.reduce((a, r) => a + r.trips.length, 0),
      trackerLinks: results.filter((r) => r.tracker).length,
      failures: failures.length,
      samples: failures.slice(0, 2),
    });
    if (failures.length) process.exitCode = 1;
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
