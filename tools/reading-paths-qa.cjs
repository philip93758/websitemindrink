// Run from the repository root. Set READING_PATHS_REPORT for capture and comparison modes.
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const report = process.env.READING_PATHS_REPORT;
const before = process.argv.includes('--before');
const locales = ['en', 'de', 'es', 'fr', 'id', 'it', 'ja', 'pt'];
const sizes = [
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [1280, 900],
];
const pages = {
  tracker: 'what-to-look-for-in-alcohol-tracker.html',
  reduce: 'reduce-drinking.html',
  binge: 'binge-drinking.html',
  dry: 'dry-day.html',
  faq: 'faq.html',
  discover: 'discover/',
  privacy: 'private-alcohol-tracking.html',
  units: 'alcohol-units.html',
  calc: 'alcohol-unit-calculator/',
  apps: 'blog/best-alcohol-tracking-apps.html',
  week: 'blog/why-weekly-drinking-patterns-matter.html',
};
const families = ['tracker', 'reduce', 'binge', 'dry', 'faq', 'discover', 'privacy'];
const topics = ['dry', 'units', 'reduce', 'binge', 'week', 'tracker'];
const prefix = (lang) => (lang === 'en' ? '/' : '/' + lang + '/');
const htmlLang = (lang) => (lang === 'pt' ? 'pt-BR' : lang);
const checks = [],
  errors = [],
  issues = [],
  results = [];
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};
let origin;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, origin);
  const rel = decodeURIComponent(url.pathname) + (url.pathname.endsWith('/') ? 'index.html' : '');
  const file = path.resolve(root, '.' + rel);
  const type = mime[path.extname(file)];
  if (
    req.method !== 'GET' ||
    url.origin !== origin ||
    !file.startsWith(root + path.sep) ||
    !type ||
    rel.includes('/.') ||
    !fs.existsSync(file) ||
    !fs.statSync(file).isFile()
  ) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.setHeader('content-type', type);
  fs.createReadStream(file).pipe(res);
});
const waitFrame = (p) =>
  p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const dir = before ? 'before' : 'after';
const write = (name, object) => {
  if (report) fs.writeFileSync(path.join(report, dir, name + '.json'), JSON.stringify(object, null, 2));
};
async function setup(b, lang, w, h, js = true) {
  const c = await b.newContext({
    locale: lang,
    viewport: { width: w, height: h },
    hasTouch: w < 768,
    isMobile: w < 768,
    javaScriptEnabled: js,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  await c.routeWebSocket('**/*', (ws) => {
    errors.push('Unexpected WebSocket');
    ws.close();
  });
  await c.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.origin !== origin || r.request().method() !== 'GET') {
      errors.push('Blocked ' + u.hostname);
      return r.abort();
    }
    return r.continue();
  });
  const p = await c.newPage();
  p.setDefaultTimeout(7500);
  p.on('pageerror', (err) => errors.push([lang, w, p.url(), err.message]));
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push([lang, w, r.status(), r.url()]);
  });
  return { c, p, lang, w, h, js, key: lang + w, base: origin + prefix(lang), loc: (s) => p.locator(s) };
}
async function scan(s, name) {
  const { p, loc, base, key, lang } = s;
  await p.goto(base + pages[name]);
  await p.evaluate(() => document.fonts.ready);
  await waitFrame(p);
  assert.equal(await loc('html').getAttribute('lang'), htmlLang(lang));
  const metrics = await p.evaluate(() => {
    const all = (q) => [...document.querySelectorAll(q)];
    const rect = (n) => {
      const r = n.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map(Math.round);
    };
    const bounds = (q) => all(q).map(rect);
    const links = (q) =>
      all(q).map((a) => [a.getAttribute('href'), a.textContent.trim(), a.getAttribute('aria-label')]);
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      header: bounds('header'),
      discover: bounds('.discover-shortcuts a'),
      first: bounds('.discover-steps li:first-child a'),
      tool: bounds('.faq-calculator'),
      criteria: bounds('.tracker-criteria > div'),
      store: bounds('main .hero-intro a[href^="https"]'),
      stores: links('main .hero-intro a[href^="https"]'),
      opening: bounds('.answer-hero'),
      cta: links('main .answer-cta a'),
      guideText: all('.discover-steps li').map((n) => n.innerText),
      privacy: document.querySelector('main .answer-hero')?.innerText,
      steps: links('.discover-steps a'),
      resources: links('main .knowledge-section a'),
      resourceText: all('.knowledge-section').map((n) => n.innerText),
      oldTool: bounds('main .knowledge-section a[href$="/alcohol-unit-calculator/"]'),
      context: all('.answer-block').map((n) => {
        const copy = n.cloneNode(true);
        copy.querySelectorAll('.answer-table-wrap,.tracker-criteria,.answer-next').forEach((e) => e.remove());
        return copy.textContent.replace(/\s+/g, ' ').trim();
      }),
      answers: all('main details').map((d) => [
        d.querySelector('summary')?.textContent.trim(),
        d.querySelector('p')?.textContent.trim(),
      ]),
      week: links('main a[href$="#example-week"]'),
      meta: all('title,meta,link[rel=canonical],link[rel=alternate],h1').map((el) => el.outerHTML),
    };
  });
  const row = { key, name, ...metrics };
  checks.push(row);
  if (report && families.includes(name)) {
    const focus = {
      tracker: '.answer-block:has(table, .tracker-criteria)',
      reduce: '.answer-block:has(+ #faq)',
      binge: lang === 'en' ? '#examples' : '.answer-block:nth-of-type(2)',
      dry: '.answer-block:has(a[href$="#example-week"])',
    }[name];
    if (focus) await loc(focus).evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await p.screenshot({ path: path.join(report, dir, key + '-' + name + '.png'), animations: 'disabled' });
  }
  return row;
}

const expected = require('../tests/fixtures/reading-paths.json');
const { servings } = require('../tests/fixtures/servings.cjs');
const comparison = require('../tests/fixtures/app-comparison.json');
const baselinePath = report && path.join(report, 'before', 'metrics.json');
const baseline =
  !before && baselinePath && fs.existsSync(baselinePath)
    ? JSON.parse(fs.readFileSync(baselinePath, 'utf8'))
    : [];
const norm = (t) => t.replace(/\s+/g, ' ').trim();
const textOf = async (l) => norm(await l.textContent());
const targeted = { tracker: 'apps', reduce: 'week', dry: 'week', binge: 'units' };
const anchor = {
  apps: '#app-options',
  week: '#example-week',
  units: '#drink-examples',
  discover: '#discover-answers-title',
};
const pagePath = (lang, name, hash = '') => prefix(lang) + pages[name] + hash;
const focused = (l) => l.evaluate((n) => n === document.activeElement);
async function visible(l) {
  return l.evaluate((n) => {
    const b = n.getBoundingClientRect();
    return (
      b.height > 0 &&
      b.top >= document.querySelector('header').getBoundingClientRect().bottom - 1 &&
      b.bottom <= innerHeight + 1
    );
  });
}
async function hit(s, l, key = 'Enter') {
  await l.evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' }));
  if (s.w < 768) await l.tap();
  else await l.press(key);
}
async function checkPage(s, name, hash = '') {
  const { p, lang, base } = s;
  await p.waitForURL(base + pages[name] + hash);
  const status = await p.evaluate(() => [
    document.documentElement.lang,
    new URL(document.querySelector('link[rel=canonical]').href).pathname,
    document.querySelectorAll('h1').length,
    document.documentElement.scrollWidth - innerWidth,
  ]);
  assert.deepEqual(status, [htmlLang(lang), pagePath(lang, name), 1, 0], name + ' destination');
}
async function destination(s, name, hash, record = {}) {
  const { loc, p, lang } = s;
  await checkPage(s, name, hash);
  if (hash) {
    const target = loc(hash);
    if (s.js) await waitFrame(p);
    else await (await target.elementHandle()).waitForElementState('stable');
    assert.equal(await target.count(), 1);
    assert.ok(await visible(target), name + ' heading off screen');
    assert.ok(await focused(target), name + ' heading focus');
    record.landing = await target.boundingBox();
  }
  if (name === 'apps') {
    const disclosure = loc('#app-options + p');
    assert.equal(await disclosure.textContent(), comparison[lang].disclosure);
    assert.ok(await visible(disclosure), 'publisher disclosure cropped');
    record.disclosure = await disclosure.boundingBox();
    assert.equal(await loc('.tracker-comparison > div').count(), 4);
  } else if (name === 'week') {
    const days = await loc('.diary-days dd').allTextContents();
    assert.equal(days.length, 7);
    assert.deepEqual(days, [days[0], days[1], days[2], days[0], days[4], days[2], days[0]]);
    assert.notEqual(days[0], days[2]);
    assert.match(days[1], /2/);
    assert.match(days[4], /4/);
    assert.ok(await loc('.diary-example figcaption').isVisible());
  } else if (name === 'units') {
    const row = loc('.serving-table tbody tr').first();
    assert.equal(await loc('.serving-table tbody tr').count(), lang === 'en' ? 6 : 5);
    if (hash) {
      assert.ok(await visible(row), 'serving row cropped');
      record.row = await row.boundingBox();
      assert.ok(
        await loc(hash).evaluate(
          (n) => n.parentElement.querySelector('.serving-table') === document.querySelector('main table'),
        ),
      );
    }
  } else if (name === 'calc') {
    await loc('#selected-drink-type option').first().waitFor({ state: 'attached' });
    for (const [id, value] of [
      ['drink-type', 'beer'],
      ['volume', '500'],
      ['abv', '5'],
      ['quantity', '1'],
    ])
      assert.equal(await loc('#selected-' + id).inputValue(), value);
    assert.ok(await loc('.serving-return').isHidden());
    if (lang === 'en')
      assert.equal(
        await loc('.calculator-version a').getAttribute('href'),
        '/en-gb/alcohol-unit-calculator/',
      );
    if (lang === 'it') {
      const units = await loc('.selected-results').innerText();
      assert.match(units, /Mindrink.*10 g/i);
      assert.match(units, /12 g/i);
    }
  } else if (name === 'discover') {
    await p.keyboard.press('Tab');
    const first = loc('.knowledge-links a').first();
    assert.ok(
      (await focused(first)) && (await visible(first)),
      'first short answer is not reachable with Tab',
    );
  } else if (name === 'faq') {
    assert.equal(await loc('main details').count(), 6);
    assert.equal(await loc('.faq-card:visible').count(), 7);
  } else if (name === 'privacy') {
    assert.equal(await loc('main .hero-intro a[href^="https"]').count(), 2);
  } else if (name === 'tracker') {
    assert.equal(await loc('.tracker-criteria dt').count(), 6);
  } else {
    assert.ok(await loc('.answer-first').isVisible());
  }
}
async function journey(s, from, to, locator, hash, extra = false) {
  const { loc, p, base, key, w } = s;
  const source = base + pages[from],
    end = base + pages[to] + hash;
  await p.goto(source);
  const a = loc(locator);
  const r = { key, from, to, hash, extra };
  assert.equal(await a.count(), 1, locator);
  const privacy = to === 'privacy';
  if (privacy) {
    const summary = loc('main summary').nth(1);
    await summary.press('Space');
    await p.keyboard.press('Tab');
    assert.ok(await focused(a));
    assert.ok(await visible(a), 'privacy answer link hidden');
  }
  assert.equal(await a.evaluate((n) => n.href), end);
  if (!privacy) await a.evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await waitFrame(p);
  const [pos, start] = await p.evaluate(() => [scrollY, performance.timeOrigin]);
  if (w < 768) await a.tap();
  else await a.press('Enter');
  await destination(s, to, hash, r);
  if (from === to) assert.equal(await p.evaluate(() => performance.timeOrigin), start);
  if (report && w === 390 && hash)
    await p.screenshot({ path: path.join(report, dir, key + '-to-' + to + '.png') });
  await p.goBack();
  await p.waitForURL(source);
  await waitFrame(p);
  r.back = await a.evaluate(
    (n, y) => ({
      delta: Math.round(scrollY - y),
      focused: n === document.activeElement,
      disclosure: n.closest('details')?.open,
      active: document.activeElement.tagName,
      top: Math.round(n.getBoundingClientRect().top),
    }),
    pos,
  );
  // A browser may reload the source document instead of restoring a cached open details element.
  assert.ok(Math.abs(r.back.delta) <= 2, 'Back scroll drift: ' + JSON.stringify(r));
  if (privacy && !r.back.disclosure) {
    const summary = loc('main summary').nth(1);
    assert.ok(await visible(summary), 'privacy summary off-screen after reload');
    await summary.press('Enter');
    await p.keyboard.press('Tab');
    assert.ok((await focused(a)) && (await visible(a)), 'privacy link unreachable after Back');
  }
  if (!privacy || r.back.disclosure)
    assert.ok(await visible(a), 'back source off screen: ' + JSON.stringify(r));
  if (hash && w === 390 && from !== 'dry' && from !== 'faq') {
    await p.goForward();
    await checkPage(s, to, hash);
    await waitFrame(p);
    assert.ok(await visible(loc(hash)), to + ' forward scroll');
    r.forward = true;
  }
  results.push(r);
}
async function journeys(s) {
  for (const [from, to] of Object.entries(targeted)) await journey(s, from, to, '.answer-next', anchor[to]);
  await journey(s, 'faq', 'calc', '.faq-calculator', '');
  await journey(s, 'faq', 'privacy', 'main details a[href$="/private-alcohol-tracking.html"]', '');
  for (const [i, name] of ['discover', 'calc', 'faq'].entries())
    await journey(
      s,
      'discover',
      name,
      '.discover-shortcuts a:nth-child(' + (i + 1) + ')',
      i === 0 ? anchor.discover : '',
    );
  await journey(s, 'privacy', 'tracker', '.answer-cta a[href$="tracker.html"]', '');
  for (const [i, name] of topics.entries())
    await journey(
      s,
      'faq',
      name,
      '.faq-card:not(.faq-calculator)[href="' +
        pagePath(s.lang, name, name === 'week' ? anchor.week : '') +
        '"]',
      name === 'week' ? anchor.week : '',
      i !== 3 && i !== 4,
    );
}

function compareBaseline(row) {
  const b = baseline.find((x) => x.key === row.key && x.name === row.name);
  if (!baseline.length) return;
  assert.ok(b);
  for (const field of ['meta', 'steps', 'guideText', 'cta', 'store', 'stores', 'opening', 'privacy'])
    assert.deepEqual(row[field], b[field], row.name + ' ' + field);
  if (row.name === 'reduce' || row.name === 'faq') {
    const lang = row.key.slice(0, 2);
    const copy = expected[lang];
    const label = row.name === 'reduce' ? copy.labels.reduce : copy.topics[4].join(' ');
    assert.equal(row.week.length, 1);
    assert.equal(row.week[0][0], pagePath(lang, 'week', anchor.week));
    assert.equal(norm(row.week[0][1]), norm(label));
  } else assert.deepEqual(row.week, b.week);
  if (row.name === 'privacy') {
    assert.deepEqual(row, b, 'private page must be unchanged');
  }
  if (row.name === 'faq') {
    const order = b.answers.length === 12 ? [0, 9, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 5];
    assert.deepEqual(
      row.answers,
      order.map((i) => b.answers[i]),
    );
  } else {
    assert.deepEqual(row.answers, b.answers);
    assert.deepEqual(row.resources, b.resources);
    assert.deepEqual(row.resourceText, b.resourceText);
  }
  const clean = (t) => (row.name === 'dry' ? t.replace(b.week[0][1], '').trim() : t);
  assert.deepEqual(row.context.map(clean), b.context.map(clean), row.name + ' context');
}
async function reflow(s) {
  const bad = await s.p.evaluate(() => {
    const items = document.querySelectorAll(
      'html,.answer-next,.tracker-criteria *,.discover-shortcuts,.discover-shortcuts a,.faq-questions,.faq-questions summary,.faq-card,.faq-card > *',
    );
    return [...items]
      .filter(
        (n) =>
          n.clientWidth &&
          (n.scrollWidth > n.clientWidth + 1 ||
            (n.scrollHeight > n.clientHeight + 1 && n !== document.documentElement)),
      )
      .map((n) => n.tagName + '.' + n.className);
  });
  assert.deepEqual(bad, [], s.p.url() + ' overflow');
}
async function checkFaq(s) {
  const { loc, p, w, lang } = s;
  const { questions, topics: cards, labels } = expected[lang];
  const rendered = await p.evaluate(() => {
    const text = (n) => n.textContent.replace(/\s+/g, ' ').trim();
    const pairs = [...document.querySelectorAll('main details')].map((d) => [
      text(d.querySelector('summary')),
      [...d.querySelectorAll('p')].map(text).join(' '),
    ]);
    const schemas = [...document.querySelectorAll('script[type="application/ld+json"]')]
      .map((n) => JSON.parse(n.textContent))
      .filter((x) => x['@type'] === 'FAQPage');
    return { pairs, schemas: schemas.map((x) => x.mainEntity.map((q) => [q.name, q.acceptedAnswer.text])) };
  });
  assert.deepEqual(rendered.schemas, [rendered.pairs]);
  assert.deepEqual(
    rendered.pairs.map((x) => x[0]),
    questions.map(norm),
  );
  assert.deepEqual(await loc('.faq-content h2').allTextContents(), [labels.appHeading, labels.topicHeading]);
  const all = await loc('.faq-card:visible').evaluateAll((as) =>
    as.map((n) => [n.querySelector('strong').textContent, n.querySelector('span').textContent]),
  );
  assert.deepEqual(all, [[labels.calculator, labels.description], ...cards]);
  const link = loc('main a[href$="/private-alcohol-tracking.html"]');
  assert.equal(await textOf(link), norm(labels.privacy));
  for (let i = 0; i < 6; i++) {
    const summary = loc('main summary').nth(i);
    for (const method of ['pointer', 'keyboard']) {
      if (method === 'pointer') {
        if (w < 768) await hit(s, summary);
        else await summary.click();
      } else await summary.press('Enter');
      assert.equal(await loc('main details[open]').count(), 1);
      assert.ok(await loc('main details').nth(i).locator('p').first().isVisible());
      if (method === 'keyboard') {
        if (i === 1) {
          await p.keyboard.press('Tab');
          assert.ok(await focused(link));
          await p.keyboard.press('Shift+Tab');
          assert.ok(await focused(summary));
        }
        await summary.press('Space');
      } else if (w < 768) await hit(s, summary);
      else await summary.click();
      assert.equal(await loc('main details[open]').count(), 0);
    }
  }
}
async function layout(s, name) {
  const { lang, loc, p, w, h } = s;
  const row = await scan(s, name);
  if (before) return;
  await checkPage(s, name);
  compareBaseline(row);
  await reflow(s);
  const { criteria, labels } = expected[lang];
  const heights = await loc(
    '.answer-next,.discover-shortcuts a,main .faq-card,.faq-questions summary',
  ).evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().height));
  assert.ok(heights.every((x) => x >= 44));
  if (name === 'tracker') {
    assert.deepEqual(
      await loc('.tracker-criteria > div').evaluateAll((nodes) =>
        nodes.map((n) => [n.querySelector('dt').textContent, n.querySelector('dd').textContent]),
      ),
      criteria,
    );
    assert.equal(await loc('.tracker-criteria + .answer-next').count(), 1);
    assert.ok(
      await loc('.tracker-criteria').evaluate((n, stack) => {
        return [...n.children].every((row) => {
          const [a, b] = [...row.children].map((c) => c.getBoundingClientRect());
          return stack ? a.bottom <= b.top : a.right <= b.left;
        });
      }, w < 621),
    );
  }
  if (targeted[name]) {
    const a = loc('.answer-block .answer-next');
    const hash = anchor[targeted[name]];
    assert.equal(await loc('main a[href$="' + hash + '"]').count(), 1);
    assert.equal(await textOf(a), norm(labels[name === 'tracker' ? 'compare' : name]));
    assert.equal(
      await a.evaluate((n) =>
        [...document.querySelectorAll('main .answer-block')].indexOf(n.closest('.answer-block')),
      ),
      { tracker: 1, dry: 2, binge: lang === 'en' ? 2 : 1, reduce: 3 }[name],
    );
  }
  if (name === 'faq') {
    assert.ok(await visible(loc('.faq-calculator')), 'calculator below the fold');
    await checkFaq(s);
  }
  if (name === 'discover') {
    assert.deepEqual(await loc('.discover-shortcuts a').allTextContents(), [
      labels.answers,
      labels.calculate,
      labels.faq,
    ]);
    assert.equal(row.steps.length, 9);
    assert.equal(row.resources.length, 6);
    assert.ok(
      row.discover.every(([, y, , height]) => y >= row.header[0][3] && y + height <= h),
      'shortcuts off screen',
    );
    assert.ok(row.first[0][1] < h - 32, 'first guide off screen');
    assert.deepEqual(await loc('.discover-try-card').evaluateAll((links) => links.map((a) => a.pathname)), [
      ...(lang === 'de' ? ['/de/hilfe/'] : []),
      pagePath(lang, 'calc'),
      pagePath(lang, 'faq'),
    ]);
  }
  if (name === 'privacy') {
    assert.equal(row.stores.length, 2);
    assert.equal(await loc('main a[href*="apps.apple.com"], main a[href*="play.google.com"]').count(), 2);
  }
}

// Exercise the deep links independently of the preceding trips and any cached UI.
async function additional(s) {
  const { p, loc, base, lang } = s;
  for (const [name, hash] of Object.entries(anchor)) {
    await p.goto('about:blank');
    await p.goto(base + pages[name] + hash);
    await destination(s, name, hash);
  }
  const discover = base + pages.discover,
    tracker = base + pages.tracker;
  await p.goto(discover);
  await hit(s, loc('.discover-shortcuts a').first());
  await destination(s, 'discover', anchor.discover);
  await hit(s, loc('main .knowledge-link[href$="tracker.html"]'));
  await destination(s, 'tracker', '');
  await hit(s, loc('.answer-next'));
  await destination(s, 'apps', anchor.apps);
  for (const url of [tracker, discover + anchor.discover, discover]) {
    await p.goBack();
    await p.waitForURL(url);
  }
  await p.goto(base + pages.binge);
  await hit(s, loc('.answer-next'));
  await destination(s, 'units', anchor.units);
  const example = servings(lang)[0];
  const first = loc('.serving-table a').first();
  await hit(s, first);
  await checkPage(s, 'calc', example.hash);
  assert.equal(await loc('#selected-volume').inputValue(), String(example.ml));
  assert.equal(await loc('#selected-abv').inputValue(), String(example.abv));
  assert.ok(await loc('#selected-volume').isEditable());
  await hit(s, loc('.serving-return'));
  await checkPage(s, 'units', example.hash);
  assert.ok((await focused(first)) && (await visible(first)));
}
async function fallback(b, lang) {
  const s = await setup(b, lang, 320, 568, false);
  const { p, loc, base } = s;
  try {
    await p.goto(base + pages.faq);
    const summary = loc('main summary').nth(1);
    await summary.press('Enter');
    await p.keyboard.press('Tab');
    assert.ok(await focused(loc('main details a[href$="/private-alcohol-tracking.html"]')));
    await p.keyboard.press('Enter');
    await checkPage(s, 'privacy');
    await p.goto(base + pages.discover);
    await loc('.discover-shortcuts a').first().press('Enter');
    await destination(s, 'discover', anchor.discover);
    for (const [from, to] of Object.entries(targeted)) {
      await p.goto(base + pages[from]);
      await loc('.answer-next').press('Enter');
      await destination(s, to, anchor[to]);
    }
  } finally {
    await s.c.close();
  }
}

async function matrix(s) {
  for (const name of families) await layout(s, name);
  if (before) return;
  await journeys(s);
  if (s.w === 390) {
    await additional(s);
    await fallback(s.p.context().browser(), s.lang);
  }
}
async function main() {
  if (report && (!path.isAbsolute(report) || path.resolve(report).startsWith(root)))
    throw Error('Use an absolute external report directory');
  if (before && !report) throw Error('Provide READING_PATHS_REPORT to retain the baseline');
  if (report) fs.mkdirSync(path.join(report, dir), { recursive: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  const b = await chromium.launch({
    channel: process.env.MINDRINK_BROWSER_CHANNEL,
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
  });
  console.log('Chromium', b.version(), dir);
  try {
    const jobs = locales.flatMap((lang) => sizes.map(([w, h]) => [lang, w, h]));
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (jobs.length) {
          const args = jobs.shift(),
            s = await setup(b, ...args);
          try {
            await matrix(s);
          } catch (e) {
            issues.push([s.key, e.stack.slice(0, 480)]);
            if (issues.length <= 4) console.error(issues.at(-1));
          } finally {
            await s.c.close();
          }
        }
      }),
    );
  } finally {
    await b.close();
    server.close();
  }
  write('metrics', checks);
  write('results', { engine: b.version(), sizes, results, issues, errors });
  console.log({
    primary: results.filter((x) => !x.extra).length,
    extra: results.filter((x) => x.extra).length,
    layouts: checks.length,
    issues: issues.length,
    errors: errors.length,
    firstError: errors[0],
  });
  if (
    issues.length ||
    errors.length ||
    checks.length !== 280 ||
    (!before &&
      (results.filter((x) => !x.extra).length !== 480 || results.filter((x) => x.extra).length !== 160))
  )
    process.exitCode = 1;
}
main().catch((e) => {
  console.error(e);
  server.close();
  process.exitCode = 1;
});
