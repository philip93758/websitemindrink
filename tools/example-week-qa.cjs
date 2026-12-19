const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const langs = ['en', 'de', 'es', 'fr', 'id', 'it', 'ja', 'pt'],
  guide = 'blog/why-weekly-drinking-patterns-matter.html',
  prefix = (l) => (l === 'en' ? '/' : '/' + l + '/'),
  image = '/assets/blog/mindrink-example-week.png';
const sizes = [
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [1280, 900],
];
// Offline guide journeys. Use --baseline on the original pages to measure the old layout.
// Set WEEK_REPORT to an external directory to keep screenshots and per-viewport results.
const pw = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const before = process.argv.includes('--baseline'),
  dir = process.env.WEEK_REPORT && path.resolve(process.env.WEEK_REPORT, before ? 'before' : 'after');
if (dir) fs.mkdirSync(dir, { recursive: true });
const origin = 'http://127.0.0.1:4186',
  sources = [
    '',
    'dry-day.html',
    'blog/how-to-track-alcohol-consumption-without-rules.html',
    'blog/best-alcohol-tracking-apps.html',
    guide,
  ];
const results = [];
async function stable(p) {
  await p.evaluate(() => document.fonts.ready);
  const target = await p.locator('#example-week').elementHandle();
  await target.waitForElementState('stable');
}
async function measure(p) {
  await stable(p);
  return p.evaluate(() => {
    const q = (s) => document.querySelector(s),
      box = (e) => e.getBoundingClientRect(),
      rows = Array.from(document.querySelectorAll('.diary-days > div'), box);
    const h = box(q('#example-week')),
      header = box(q('.header')).bottom,
      img = box(q('.diary-example img')),
      list = box(q('.diary-example-layout>div'));
    const [dt, dd] = [q('.diary-days dt'), q('.diary-days dd')].map(box);
    return {
      header,
      gap: h.top - header,
      visible: h.top >= header - 1 && h.bottom <= innerHeight,
      focus: document.activeElement.id || document.activeElement.tagName,
      rows: rows.filter((r) => r.top >= header && r.bottom <= innerHeight).length,
      extra: [2, 5, 6].map((i) => Math.max(0, Math.ceil(rows[i].bottom - innerHeight))),
      overflow: document.documentElement.scrollWidth - innerWidth,
      nested: [...document.querySelectorAll('.diary-example, .diary-example *')]
        .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.tagName),
      stack: dd.top >= dt.bottom - 1,
      list: [list.left, list.top, list.width, list.bottom],
      img: [img.left, img.top, img.width, img.height, img.bottom],
      height: innerHeight,
      y: scrollY,
    };
  });
}
function verify(m, w, large = false) {
  assert.ok(m.visible, 'heading hidden ' + m.gap);
  if (before) return;
  assert.ok(m.overflow <= 1 && !m.nested.length, 'overflow ' + m.overflow + ' ' + m.nested);
  const [x, t, width, height, bottom] = m.img,
    [left, top, listWidth, end] = m.list;
  assert.ok(
    x >= -1 && x + width <= w + 1 && Math.abs(((width - 2) * 1426) / 824 - (height - 2)) <= 2,
    'image geometry',
  );
  if (w <= 640) assert.ok(t >= end - 1 && width <= 368 * (large ? 2 : 1) + 1, 'phone order');
  else assert.ok(x >= left + listWidth - 1 && Math.abs(top - t) < 1, 'columns');
  if (listWidth <= (large ? 480 : 240)) assert.ok(m.stack, 'date wrapping');
  if (!large && [390, 430, 1280].includes(w)) assert.equal(m.rows, 7);
  if (w === 1280 && !large) assert.ok(bottom <= m.height + 1);
}
async function visit(browser, { l, w, h, js, large = false, extra = false }) {
  const row = { l, w, h, js, large, extra, journeys: [], errors: [], external: [] };
  results.push(row);
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    hasTouch: w < 600,
    javaScriptEnabled: js,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  p.setDefaultNavigationTimeout(9000);
  const base = origin + prefix(l),
    url = base + guide,
    hash = url + '#example-week';
  const file = l + '-' + w + (js ? '' : '-off') + (large ? '-large' : '');
  const shot = async (tag = '') => {
    if (dir) await p.screenshot({ path: path.join(dir, file + tag + '.png') });
  };
  let release,
    hold = false,
    requests = 0;
  const gate = new Promise((r) => (release = r));
  await ctx.route('**/*', async (r) => {
    const u = new URL(r.request().url()),
      f = path.resolve('.' + decodeURIComponent(u.pathname));
    if (u.origin !== origin) {
      row.external.push(u.origin);
      return r.abort();
    }
    if ((f !== process.cwd() && !f.startsWith(process.cwd() + path.sep)) || !fs.existsSync(f)) {
      row.errors.push(u.pathname);
      return r.abort();
    }
    if (u.pathname === image) {
      requests++;
      if (hold) await gate;
    }
    return r.fulfill({ path: fs.statSync(f).isDirectory() ? path.join(f, 'index.html') : f });
  });
  p.on('pageerror', (e) => row.errors.push(e.message));
  p.on('console', (e) => {
    if (e.type() === 'error') row.errors.push(e.text().slice(0, 160));
  });
  const loc = (s) => p.locator(s);
  async function activate(el) {
    if (w < 600) return el.tap();
    for (let n = 0; n < 100; n++) {
      if (await el.evaluate((e) => document.activeElement === e)) return p.keyboard.press('Enter');
      await p.keyboard.press('Tab');
    }
    throw Error('unreachable by Tab');
  }
  try {
    await p.goto(hash);
    if (large) await p.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    row.arrival = await measure(p);
    await shot();
    verify(row.arrival, w, large);
    if (extra) {
      assert.deepEqual(row.errors, []);
      assert.deepEqual(row.external, []);
      return;
    }
    await p.keyboard.press('Tab');
    row.directTab = await p.evaluate(() => [
      document.activeElement.tagName,
      !!(
        document.querySelector('#example-week').compareDocumentPosition(document.activeElement) &
        Node.DOCUMENT_POSITION_FOLLOWING
      ),
    ]);
    const img = loc('.diary-example img');
    const markup = await p.evaluate(() => {
      const q = (s) => document.querySelector(s),
        count = (s) => document.querySelectorAll(s).length;
      return {
        heading: count('section[aria-labelledby="example-week"] h3#example-week[tabindex="-1"]'),
        caption: count('.diary-example figure>figcaption:first-child'),
        title: count('.diary-example-layout>div>h4:first-child'),
        list: count('.diary-days'),
        pairs: count('.diary-days>div>dt:first-child + dd:last-child'),
        images: count('.diary-example img'),
        first: q('.diary-example-layout').firstElementChild.tagName,
        controls: count('.diary-example :is(button,details,svg)'),
        tabs: count('.guide-menu a'),
      };
    });
    assert.deepEqual(markup, {
      heading: 1,
      caption: 1,
      title: 1,
      list: 1,
      pairs: 7,
      images: 1,
      first: before ? 'IMG' : 'DIV',
      controls: 0,
      tabs: 9,
    });
    await img.scrollIntoViewIfNeeded();
    if (js)
      await p.waitForFunction(() => document.querySelector('.diary-example img').naturalWidth === 824);
    await img.evaluate((e) => e.decode());
    assert.ok(
      await img.evaluate(
        (e) =>
          e.naturalWidth === 824 &&
          e.naturalHeight === 1426 &&
          e.loading === 'lazy' &&
          e.decoding === 'async' &&
          e.alt.length > 0 &&
          e.getAttribute('width') === '824' &&
          e.getAttribute('height') === '1426',
      ),
    );
    assert.equal(await img.getAttribute('src'), image);
    assert.equal(requests, 1);
    if (js && w === 390) await shot('-image');
    await p.goto(url);
    await stable(p);
    assert.equal(await p.evaluate(() => scrollY), 0);
    await p.goto(hash);
    await stable(p);
    await p.reload();
    row.reload = await measure(p);
    verify(row.reload, w);
    for (const source of sources) {
      const j = { source };
      row.journeys.push(j);
      await p.goto(base + source);
      const a = loc('a[href$="#example-week"]');
      assert.equal(await a.count(), 1);
      if (await a.evaluate((e) => !!e.closest('details:not([open])')))
        await activate(loc('details.app-sources summary'));
      j.link = await a.textContent();
      const from = p.url();
      await activate(a);
      await p.waitForURL(hash);
      j.arrival = await measure(p);
      verify(j.arrival, w);
      assert.equal(j.arrival.focus, 'example-week');

      await p.goBack();
      await p.waitForURL(from);
      await (await a.elementHandle()).waitForElementState('stable');
      j.back = await a.evaluate((e) => [
        scrollY,
        e.getBoundingClientRect().top,
        !!e.closest('details:not([open])'),
      ]);
      await p.goForward();
      await p.waitForURL(hash);
      j.forward = await measure(p);
      assert.ok(j.forward.visible, 'Forward target hidden');
      if (source === guide) {
        await p.goBack();
        await p.waitForURL(from);
        await p.reload();
        await activate(a);
        await p.waitForURL(hash);
        await stable(p);
        await p.keyboard.press('Tab');
        j.next = await p.evaluate(() => [
          document.activeElement.tagName,
          !!(
            document.querySelector('#example-week').compareDocumentPosition(document.activeElement) &
            Node.DOCUMENT_POSITION_FOLLOWING
          ),
        ]);
        assert.ok(j.next[1], 'Tab order');
      }
      j.ok = true;
    }
    await p.goto('about:blank');
    hold = true;
    requests = 0;
    let timedOut = false;
    const safety = setTimeout(() => {
      timedOut = true;
      release();
    }, 12000);
    safety.unref();
    await p.goto(hash, { waitUntil: 'domcontentloaded' });
    // With scripts disabled Chromium loads lazy images eagerly. Waiting for fonts.ready here would deadlock the delayed response.
    while (
      !timedOut &&
      !(await p.evaluate(
        () =>
          getComputedStyle(document.querySelector('.diary-example-layout')).display === 'grid' &&
          getComputedStyle(document.querySelector('.header')).position === 'sticky',
      ))
    )
      continue;
    assert.ok(!timedOut, 'stylesheet not ready');
    const initial = await p.evaluate(() => {
      const q = (s) => document.querySelector(s).getBoundingClientRect();
      return {
        gap: q('#example-week').top - q('.header').bottom,
        list: [0, 0, 0, q('.diary-example-layout>div').bottom],
        img: [0, 0, 0, q('.diary-example img').height],
        y: scrollY,
      };
    });
    clearTimeout(safety);
    if (js && w === 390) await shot('-delayed');
    release();
    await img.scrollIntoViewIfNeeded();
    await img.evaluate((e) => e.decode());
    const final = await measure(p);
    row.delta = [
      final.gap + final.y - initial.gap - initial.y,
      final.list[3] + final.y - initial.list[3] - initial.y,
      final.img[3] - initial.img[3],
    ];
    assert.ok(
      row.delta.every((n) => Math.abs(n) <= 1),
      'layout shift ' + row.delta,
    );
    assert.equal(requests, 1);
    assert.deepEqual(row.errors, []);
    assert.deepEqual(row.external, []);
  } catch (e) {
    row.failure = e.stack.slice(0, 450);
    console.log(file, row.failure.slice(0, 130));
  } finally {
    release();
    await ctx.close();
    if (dir) fs.writeFileSync(path.join(dir, file + '.json'), JSON.stringify(row));
  }
}
(async () => {
  const browser = await pw.chromium.launch();
  console.log(browser.version(), require('os').release(), pw.chromium.name());
  const jobs = langs
    .flatMap((l) => [
      ...sizes.flatMap(([w, h]) => [true, false].map((js) => ({ l, w, h, js }))),
      ...[320, 390, 640, 641, 768].flatMap((w) =>
        (w < 600 ? [true] : [false, true]).map((large) => ({
          l,
          w,
          h: w === 320 ? 568 : w === 390 ? 844 : 900,
          large,
          extra: true,
          js: true,
        })),
      ),
    ])
    .filter(
      (j) =>
        !process.env.WEEK_FILTER ||
        new RegExp(process.env.WEEK_FILTER).test(j.l + '-' + j.w + '-' + j.js + '-' + !!j.large),
    );
  try {
    await Promise.all(
      Array.from({ length: 5 }, async () => {
        while (jobs.length) await visit(browser, jobs.shift());
      }),
    );
  } finally {
    await browser.close();
  }
  const failed = results.filter((r) => r.failure);
  console.log({
    cases: results.length,
    journeys: results.flatMap((r) => r.journeys).filter((j) => j.ok).length,
    failed: failed.length,
  });
  if (failed.length) process.exitCode = 1;
})();
