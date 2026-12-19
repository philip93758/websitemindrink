const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const origin = 'https://guides.test';
const sizes = [
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [1280, 900],
];
const locales = ['en', 'de', 'es', 'fr', 'id', 'it', 'ja', 'pt'];
const dir = process.env.GUIDE_REPORT;
const root = path.resolve(__dirname, '..');
const paths = [
  'how-much-alcohol-is-too-much-weekly-consumption',
  'how-alcohol-guidelines-are-created',
  'what-counts-as-a-drink-alcohol-units',
  'am-i-drinking-too-much-without-judgment',
  'should-i-worry-about-my-drinking-if-i-feel-fine',
  'why-weekly-drinking-patterns-matter',
  'occasional-vs-regular-drinking',
  'how-to-track-alcohol-consumption-without-rules',
  'best-alcohol-tracking-apps',
];
const failures = [],
  views = [];
let passed = 0;

async function visit(browser, lang, [width, height]) {
  const prefix = lang === 'en' ? '/' : '/' + lang + '/';
  const urls = paths.map((p) => prefix + 'blog/' + p + '.html');
  const mobile = width < 768;
  const key = lang + width;
  const context = await browser.newContext({
    locale: lang,
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const loc = (s) => page.locator(s);
  const act = (l) => (mobile ? l.tap() : l.click());
  const shot = (name) => (dir ? page.screenshot({ path: path.join(dir, key + '-' + name + '.png') }) : null);
  const follow = async (l, url) => {
    await act(l);
    await page.waitForURL(origin + url);
    await page.waitForLoadState();
  };
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => failures.push([key, e.message]));
  page.on('console', (m) => {
    if (m.type() === 'error') failures.push([key, m.text()]);
  });
  await context.routeWebSocket('**/*', (socket) => socket.close());
  async function serve(route) {
    const url = new URL(route.request().url());
    if (url.origin === origin && url.pathname.endsWith('/mindrink-example-week.png'))
      await new Promise((resolve) => setTimeout(resolve, 250));
    const file = path.resolve(
      root,
      '.' + decodeURIComponent(url.pathname),
      url.pathname.endsWith('/') ? 'index.html' : '',
    );
    if (url.origin !== origin || !file.startsWith(root + path.sep) || !fs.existsSync(file)) {
      failures.push([key, url.pathname]);
      return route.abort();
    }
    return route.fulfill({ path: file });
  }
  await context.route('**/*', serve);
  const menu = loc('.guide-menu');
  const summary = menu.locator('summary');
  const items = menu.locator('a');
  async function checkMenu(step, questions) {
    assert.equal(await menu.count(), 1);
    assert.equal(await items.first().isVisible(), false);
    assert.ok((await summary.innerText()).endsWith(step + ' / 9'));
    await summary.focus();
    await page.keyboard.press('Tab');
    assert.equal(await menu.evaluate((e) => e.contains(document.activeElement)), false);
    await page.keyboard.press('Shift+Tab');
    assert.ok(
      await summary.evaluate(
        (e) => e === document.activeElement && getComputedStyle(e).outlineStyle !== 'none',
      ),
    );
    if (mobile) await act(summary);
    else await summary.press('Space');
    assert.equal(await menu.locator('a:visible').count(), 9);
    assert.deepEqual(await items.evaluateAll((as) => as.map((a) => a.pathname)), urls);
    assert.deepEqual(await items.allTextContents(), questions);
    assert.deepEqual(
      await menu.locator('[aria-current=page]').evaluateAll((as) => as.map((a) => a.pathname)),
      [urls[step - 1]],
    );
    assert.ok(
      await items.evaluateAll((as) =>
        as.every((a) => a.clientWidth >= a.scrollWidth - 1 && a.offsetHeight >= 44),
      ),
    );
    if (dir && step === 3) await shot('menu');
    await items.last().scrollIntoViewIfNeeded();
    assert.ok(await items.last().evaluate((a) => a.getBoundingClientRect().bottom <= innerHeight + 1));
    await items.last().press('Escape');
    assert.ok(await summary.evaluate((e) => !e.parentNode.open && document.activeElement === e));
    await summary.press('Enter');
    await page.mouse.click(4, Math.floor(height / 2));
    assert.equal(await menu.evaluate((e) => e.open), false);
  }

  async function landing(step, metrics) {
    const target = step === 6 ? '#example-week' : '#app-options';
    const bottom = step === 6 ? '.diary-example figcaption' : '#app-options + p';
    await follow(loc('.guide-jump'), urls[step - 1] + target);
    await page.waitForFunction(
      (t) => document.querySelector(t).getBoundingClientRect().top < innerHeight / 2,
      target,
    );
    const check = async () => {
      const y = await loc(target).evaluate(
        (e) =>
          e.getBoundingClientRect().top - document.querySelector('header').getBoundingClientRect().bottom,
      );
      metrics.bottom = await loc(bottom).evaluate((e) => e.getBoundingClientRect().bottom);
      assert.ok(y >= -1 && metrics.bottom <= height, JSON.stringify({ y, bottom: metrics.bottom }));
    };
    assert.ok(await loc(target).evaluate((el) => el === document.activeElement));
    await check();
    const img = loc('.diary-example img');
    if (step === 6) {
      const first = await img.boundingBox();
      await page.waitForFunction(() => document.querySelector('.diary-example img').naturalWidth > 0);
      await img.evaluate((e) => e.decode());
      assert.ok(Math.abs((await img.boundingBox()).height - first.height) < 1);
      await check();
    }
    await shot('target' + step);
    if (step === 6) {
      assert.ok(await img.evaluate((e) => e.alt.length > 0));
      const days = await loc('.diary-days dd').allTextContents();
      assert.equal(days.length, 7);
      assert.ok(days[2] === days[5] && days[2] !== days[0]);
      assert.ok(await loc('figcaption').evaluate((e) => e.parentNode.firstElementChild === e));
    } else {
      assert.match(await loc(bottom).innerText(), /Mindrink/);
      assert.deepEqual(
        await loc('.tracker-comparison dt').evaluateAll((ds) =>
          ds.map((d) => d.firstChild.textContent.trim()),
        ),
        ['DrinkControl', 'Reframe', 'Try Dry', 'Mindrink'],
      );
    }
    await page.goto('about:blank');
    await page.goto(origin + urls[step - 1] + target);
    await page.waitForFunction(
      (t) => document.querySelector(t).getBoundingClientRect().top < innerHeight / 2,
      target,
    );
    await check();
    await page.reload();
    await page.waitForFunction(
      (t) => document.querySelector(t).getBoundingClientRect().top < innerHeight / 2,
      target,
    );
    await check();
  }

  async function servings() {
    const method = loc('.guide-method summary');
    const data = await loc('.guide-servings dd').allTextContents();
    assert.deepEqual(
      data.map((s) => s.match(/\d+[.,]\d/)[0].replace(',', '.')),
      lang === 'ja'
        ? ['2.0', '2.1', '2.0', '1.9']
        : lang === 'it'
          ? ['1.9', '1.4', '0.7', '1.5']
          : ['2.2', '1.7', '0.8', '1.8'],
    );
    assert.ok(
      data.every((s) =>
        lang === 'it' ? s.includes('UA') : lang === 'ja' ? s.includes('ドリンク') : /uni|Einheit/i.test(s),
      ),
    );
    const details = loc('.guide-method');
    assert.equal(await details.evaluate((d) => d.open), false);
    if (mobile) await act(method);
    else await method.press('Enter');
    assert.match(await details.innerText(), /0[.,]789/);
    assert.equal(await details.locator('h3:visible').count(), 4);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await method.evaluate((e) => e.scrollIntoView());
    await shot('expanded');
    await method.press('Space');
    assert.equal(await details.evaluate((d) => d.open), false);
    for (const dest of ['alcohol-unit-calculator/', 'alcohol-units.html']) {
      await follow(loc('.guide-links a[href="' + prefix + dest + '"]'), prefix + dest);
      if (dest.endsWith('/')) {
        await page.fill('#selected-volume', '500');
        await page.fill('#selected-abv', '5');
        await page.fill('#selected-quantity', '1');
        assert.equal((await loc('#selected-grams').innerText()).replace(',', '.'), '19.7');
      }
      await page.goBack();
      await page.waitForURL(origin + urls[2]);
    }
  }

  async function jump(from, to) {
    await page.evaluate(() => scrollTo(0, 0));
    if (await menu.evaluate((d) => !d.open)) await act(summary);
    await follow(items.nth(to - 1), urls[to - 1]);
    assert.ok(await loc('h1').isVisible());
    assert.equal(await menu.locator('[aria-current]').getAttribute('href'), urls[to - 1]);
    assert.ok((await summary.innerText()).endsWith(to + ' / 9'));
    await page.goBack();
    await page.waitForURL(origin + urls[from - 1]);
    await page.goForward();
    await page.waitForURL(origin + urls[to - 1]);
  }
  async function incoming(step) {
    const container = step === 9 ? loc('.tracker-comparison + details.app-sources') : loc('main');
    if (step === 9) {
      assert.equal(await container.evaluate((panel) => panel.open), false);
      await act(container.locator('summary'));
    }
    await follow(container.locator('a[href$="#example-week"]').first(), urls[5] + '#example-week');
    await page.waitForFunction(
      () => document.querySelector('#example-week').getBoundingClientRect().top < innerHeight / 2,
    );
    assert.ok(
      await loc('#example-week').evaluate(
        (e) =>
          e.getBoundingClientRect().top >=
          document.querySelector('header').getBoundingClientRect().bottom - 1,
      ),
    );
    await page.goBack();
  }
  let step = 0;
  try {
    await page.goto(origin + prefix + 'discover/');
    const list = loc('.discover-steps a');
    assert.deepEqual(await list.evaluateAll((links) => links.map((a) => a.pathname)), urls);
    const questions = await list.locator('.discover-step-title').allTextContents();
    for (const [i, url] of urls.entries()) {
      step = i + 1;
      await follow(i ? loc('main a[href="' + url + '"]:visible').last() : list.first(), url);
      await page.evaluate(async () => {
        await document.fonts.ready;
        window.scrollTo(0, 0);
      });
      const metrics = await page.evaluate(
        (next) => {
          const q = (s) => document.querySelector(s);
          const y = (el) => el?.getBoundingClientRect().top;
          const h = q('h1'),
            h2 = q('main h2');
          return {
            lang: document.documentElement.lang,
            title: document.title,
            h1: h.innerText,
            h2: h2.innerText,
            count: document.querySelectorAll('h1').length,
            header: q('header').getBoundingClientRect().bottom,
            top: y(h),
            start: y(h2),
            height: document.body.scrollHeight,
            overflow: document.documentElement.scrollWidth - innerWidth,
            next: y([...document.querySelectorAll('main a')].filter((a) => a.pathname === next).pop()),
            serving: y(q('.guide-servings div, main .feature h3')),
            calc: y(q('main a[href$="/alcohol-unit-calculator/"]')),
            last: q('.guide-servings div:last-child')?.getBoundingClientRect().bottom,
            meta: [
              ...document.querySelectorAll(
                'link[rel=canonical],link[hreflang],meta[name=description],script[type="application/ld+json"]',
              ),
            ].map((e) => e.outerHTML),
            links: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')),
          };
        },
        urls[i + 1],
      );
      Object.assign(metrics, { key, step });
      views.push(metrics);
      if (dir) await shot(step);
      assert.ok(
        metrics.lang.startsWith(lang) && metrics.title && metrics.h1 && metrics.h2 && metrics.count === 1,
      );
      if (step === 3 && (metrics.serving >= height || (width >= 360 && metrics.last > height)))
        failures.push([key, step, 'servings', metrics.last]);
      if (metrics.overflow > 0 || metrics.top < metrics.header)
        failures.push([key, step, 'geometry', metrics.overflow, metrics.top]);
      assert.notEqual(metrics.h1, metrics.h2);
      await checkMenu(step, questions);
      if (step === 3) await servings();
      if (step === 6 || step === 9) {
        await landing(step, metrics);
        await page.goto(origin + url);
      }
      if (step === 8 || step === 9) await incoming(step);
    }
    await jump(9, 3);
    await jump(3, 6);
    await page.goto(origin + prefix);
    await incoming();
    if (width === 320) {
      const offline = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width, height },
        serviceWorkers: 'block',
      });
      try {
        await offline.route('**/*', serve);
        const tab = await offline.newPage();
        await tab.goto(origin + urls[4]);
        await tab.locator('.guide-menu summary').press('Enter');
        await tab.locator('.guide-menu a').nth(2).click();
        await tab.waitForURL(origin + urls[2]);
        await tab.locator('.guide-method summary').press('Space');
        assert.equal(await tab.locator('.guide-method h3:visible').count(), 4);
      } finally {
        await offline.close();
      }
    }
    passed++;
  } catch (e) {
    failures.push([key, step, e.stack.slice(0, 480)]);
    await shot('failure' + step);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    const jobs = locales.flatMap((lang) => sizes.map((size) => [lang, size]));
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (jobs.length) await visit(browser, ...jobs.shift());
      }),
    );
    const result = { version: browser.version(), origin, passed, views, failures };
    if (dir) fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(result));
    console.log(result.version, passed, views.length, failures.length, failures.slice(0, 4));
    if (failures.length) process.exitCode = 1;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
