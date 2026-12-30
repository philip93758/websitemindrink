// Optional authoring QA. Supply an installed Playwright module and browser;
// No dependency installation, server or production traffic. Optional local
// screenshots use MINDRINK_QA_SCREENSHOT_DIR for authoring review.
const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, rmdirSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { resolve, join, extname, sep } = require('node:path');
const { checkHomepageReflow } = require('./homepage-reflow-qa.cjs');
const root = resolve(__dirname, '..');
const origin = 'http://127.0.0.1:4175';
const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
const locales = ['en','de','es','fr','id','it','ja','pt'];
const htmlLang = locale => locale === 'pt' ? 'pt-BR' : locale;
const historyArticles = [
  'who-invented-alcohol.html', 'mesopotamia-beer-written-records.html',
  'egypt-drinking-with-the-gods.html', 'greece-wine-and-the-human-mind.html',
  'japan-and-the-shared-cup.html', 'americas-before-columbus.html',
];
const calculatorMenuLabels = {
  en:'Toggle menu', de:'Menü öffnen', es:'Abrir menú', fr:'Afficher le menu',
  id:'Buka menu', it:'Apri menu', ja:'メニューを開く', pt:'Abrir menu',
};

async function serveFiles(context, missing) {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    let path = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (path !== root && !path.startsWith(root + sep)) return route.abort();
    if (url.pathname.endsWith('/')) path = join(path, 'index.html');
    try {
      const body = readFileSync(path);
      // Delayed figure responses exercise cold loading, not only warm layout.
      if (url.pathname.startsWith('/assets/science/')) await new Promise(r => setTimeout(r, 350));
      await route.fulfill({body, contentType:types[extname(path)] || 'application/octet-stream'});
    } catch { missing.push(url.pathname); await route.fulfill({status:404,body:''}); }
  });
}

async function checkCalculatorGuides(page, locale) {
  const calculator = page.url();
  const path = '/' + locale + '/blog/';
  const serving = path + 'what-counts-as-a-drink-alcohol-units.html';
  const [article] = await Promise.all([
    page.waitForEvent('popup', { timeout: 8000 }),
    page.locator('main a[href="' + serving + '"]').click(),
  ]);
  try {
    await article.waitForLoadState();
    assert.equal(article.url(), origin + serving);
    assert.equal(await article.locator('html').getAttribute('lang'), htmlLang(locale));
    assert.equal(await article.evaluate(() => window.opener), null);
    assert.equal(page.url(), calculator);
  } finally {
    await article.close();
    await page.bringToFront();
  }
  await page.goto(calculator);
  await page.locator('#total-add-row').click();
  const weekly = path + 'why-weekly-drinking-patterns-matter.html#example-week';
  const popup = page.waitForEvent('popup');
  await page.locator('main a[href="' + weekly + '"]').click();
  const guide = await popup;
  await guide.waitForLoadState();
  assert.equal(guide.url(), origin + weekly);
  assert.equal(await guide.locator('html').getAttribute('lang'), htmlLang(locale));
  await guide.close();
  assert.equal(await page.locator('.total-row').count(), 1);
  await page.goto(calculator);
}

async function checkNativeHomepageZoom() {
  // Native tab zoom needs a disposable profile and a permission-free extension.
  const extension = mkdtempSync(join(tmpdir(), 'homepage-zoom-qa-'));
  const manifest = join(extension, 'manifest.json');
  const workerFile = join(extension, 'worker.js');
  let context;
  try {
    writeFileSync(manifest, JSON.stringify({
      name: 'Homepage Zoom QA', version: '1.0', manifest_version: 3,
      background: { service_worker: 'worker.js' },
    }));
    writeFileSync(workerFile, 'chrome.runtime.onInstalled.addListener(() => {});');
    context = await chromium.launchPersistentContext('', {
      channel: 'chromium', headless: true, serviceWorkers: 'block', acceptDownloads: false,
      args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
    });
    const missing = [];
    await serveFiles(context, missing);
    await context.routeWebSocket('**/*', socket => socket.close());
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 8000 });
    const page = context.pages()[0] || await context.newPage();
    const results = [];
    for (const locale of locales) {
      for (const width of [240, 320]) {
        await page.setViewportSize({ width: width * 2, height: 900 });
        await page.goto(origin + (locale === 'en' ? '/' : '/' + locale + '/'));
        const zoom = await worker.evaluate(async () => {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          await chrome.tabs.setZoom(tab.id, 2);
          return chrome.tabs.getZoom(tab.id);
        });
        assert.equal(zoom, 2, 'Chromium must report 200% native tab zoom');
        await page.waitForFunction(expected => innerWidth === expected, width);
        await checkHomepageReflow(page, width);
        results.push({ locale, zoom, width });
      }
    }
    assert.deepEqual(missing, []);
    console.log(JSON.stringify({ passed: results.length, results }, null, 2));
  } finally {
    try {
      await context?.close();
    } finally {
      rmSync(manifest, { force: true });
      rmSync(workerFile, { force: true });
      rmdirSync(extension);
    }
  }
}

(async () => {
  if (process.argv.includes('--native-zoom')) return checkNativeHomepageZoom();
  const channel = process.env.MINDRINK_BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined);
  const browser = await chromium.launch({ headless:true, ...(channel ? {channel} : {}) });
  const failures = [], errors = [], missing = [];
  let passed = 0;
  async function check(name, fn) {
    try { await fn(); passed++; }
    catch (error) { failures.push({name,error:error.message}); console.log(`Browser check failed: ${name}: ${error.message}`); }
  }
  try {
    const context = await browser.newContext({ viewport:{width:390,height:844}, serviceWorkers:'block' });
    await serveFiles(context, missing);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => errors.push(e.message));
    const editions = [...locales, 'en-gb'].map(locale => ({locale, empty: false}));
    for (const {locale, empty} of [...editions, {locale: 'en', empty: true}]) {
      await check(`${locale}: calculator works when first-party analytics is ${empty ? 'empty' : 'blocked'}`, async () => {
        const prefix = locale === 'en' ? '/' : `/${locale}/`;
        const pattern = '**/scripts/analytics.js*';
        let blocked = false;
        await page.route(pattern, route => {
          blocked = true;
          return empty ? route.fulfill({ contentType: 'text/javascript', body: '' }) : route.abort('blockedbyclient');
        });
        try {
          const hash = locale === 'en' ? '#example-en-wine-glass' : '';
          await page.goto(origin + prefix + 'alcohol-unit-calculator/' + hash);
          assert.ok(blocked);
          assert.ok(await page.locator('#selected-drink-type option').count() > 0);
          if (hash) {
            assert.equal(await page.locator('#selected-volume').inputValue(), '175');
            assert.ok(await page.locator('.serving-return').isVisible());
          }
          await page.locator('#selected-volume').fill('240');
          await page.locator('#selected-abv').fill('12.5');
          await page.locator('#total-add-row').click();
          assert.equal(await page.locator('.total-row').count(), 1);
          assert.equal((await page.locator('#total-grams').innerText()).replace(',', '.'), '23.7');
        } finally {
          await page.unroute(pattern);
        }
      });
    }
    for (const path of ['alcohol-units.html', 'alcohol-unit-calculator/', 'science/', 'science/japan-and-the-shared-cup.html']) {
      for (const [width, height] of [[320, 568], [667, 375]]) {
        await check(`${path} ${width}x${height}: keyboard and last language`, async () => {
          await page.setViewportSize({width, height});
          await page.goto(origin + '/' + path);
          const toggle = page.locator('.menu-toggle');
          await toggle.press('Enter');
          await page.keyboard.press('Tab');
          assert.ok(await page.locator('.nav a').first().evaluate(el => el === document.activeElement));
          await page.locator('.language-toggle').click();
          await page.keyboard.press('Escape');
          assert.ok(await toggle.evaluate(el => el === document.activeElement));
          assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
          assert.equal(await page.locator('.language-dropdown').evaluate(el => el.open), false);
          await toggle.click();
          await page.locator('.language-toggle').click();
          const last = page.locator('.language-option').last();
          const target = await last.evaluate(el => el.href);
          await last.click();
          await page.waitForURL(target);
        });
      }
    }
    for (const locale of locales) {
      const prefix = locale === 'en' ? '/' : `/${locale}/`;
      for (const path of ['alcohol-unit-calculator/', 'about.html', 'blog/', 'science/', 'discover/']) {
      for (const width of [390, 1280]) await check(`${locale}/${path}${width}: keyboard navigation and menu accessibility`, async () => {
        await page.setViewportSize({width,height:844});
        await page.goto(origin + prefix + path);
        const menu = page.locator('.menu-toggle');
        const nav = page.locator('header .nav');
        assert.equal(await menu.count(), 1);
        assert.equal(await menu.getAttribute('aria-label'), calculatorMenuLabels[locale]);
        assert.equal(await menu.getAttribute('aria-expanded'), 'false');
        if (width < 768) {
          assert.ok(await menu.isVisible());
          assert.equal(await page.getByRole('button', {name:calculatorMenuLabels[locale], exact:true}).count(), 1);
          assert.ok(!(await nav.isVisible()));
          for (let i = 0; i < 12 && !(await menu.evaluate(el => el === document.activeElement)); i++) {
            await page.keyboard.press('Tab');
          }
          assert.ok(await menu.evaluate(el => el === document.activeElement), 'menu toggle must be reachable by Tab');
          await page.keyboard.press('Enter');
          assert.equal(await menu.getAttribute('aria-expanded'), 'true');
          await nav.waitFor({state:'visible'});
          await page.keyboard.press('Space');
          assert.equal(await menu.getAttribute('aria-expanded'), 'false');
          await nav.waitFor({state:'hidden'});
          await page.keyboard.press('Space');
          assert.equal(await menu.getAttribute('aria-expanded'), 'true');
          await nav.waitFor({state:'visible'});
          await page.keyboard.press('Tab');
          assert.ok(await nav.locator('a').first().evaluate(el => el === document.activeElement), 'Tab must enter the open menu');
          await page.keyboard.press('Shift+Tab');
          assert.ok(await menu.evaluate(el => el === document.activeElement));
          await page.keyboard.press('Tab');
          await page.keyboard.press('Escape');
          assert.equal(await menu.getAttribute('aria-expanded'), 'false');
          assert.ok(await menu.evaluate(el => el === document.activeElement), 'Escape must restore focus');
          await nav.waitFor({state:'hidden'});
        } else {
          assert.ok(!(await menu.isVisible()));
          assert.ok(await nav.isVisible());
          let focusedNav = false;
          for (let i = 0; i < 12 && !focusedNav; i++) {
            await page.keyboard.press('Tab');
            focusedNav = await page.evaluate(() => !!document.activeElement.closest('header .nav'));
          }
          assert.ok(focusedNav, 'desktop navigation must be reachable by Tab');
        }
      });
      }
      await check(`${locale}: real decimal typing, editing, limits and presets`, async () => {
        await page.goto(origin + prefix + 'alcohol-unit-calculator/');
        await page.waitForFunction(() => document.querySelector('#selected-global').textContent.replace(',', '.') === '2.0');
        if (locale === 'it') assert.equal(await page.locator('#selected-italian').textContent(), '1,6');
        else assert.equal(await page.locator('#selected-uk-units').textContent(), ['en','ja'].includes(locale) ? '2.5' : '2,5');
        const abv = page.locator('#selected-abv');
        for (const value of ['4.5','0.5','12.5']) {
          await abv.fill(''); await abv.pressSequentially(value);
          assert.equal(await abv.inputValue(), value);
          const resultId = locale === 'it' ? '#selected-italian' : '#selected-uk-units';
          const expected = locale === 'it'
            ? (Math.round((500 * Number(value) / 100 * 0.789 / 12) * 10) / 10).toFixed(1)
            : (500 * Number(value) / 1000).toFixed(1);
          assert.equal((await page.locator(resultId).textContent()).replace(',', '.'), expected);
        }
        await abv.press('Backspace'); await abv.pressSequentially('6');
        assert.equal(await abv.inputValue(), '12.6');
        await abv.fill('101'); assert.ok(await page.locator('#total-add-row').isDisabled());
        await page.locator('#selected-drink-type').selectOption('wine');
        assert.equal(await abv.inputValue(), '12');
        await page.locator('#selected-quantity').fill('1.5');
        assert.ok(await page.locator('#total-add-row').isDisabled());
      });
      await check(`${locale}: reference conversion and unrounded totals retain other outputs`, async () => {
        await page.goto(origin + prefix + 'alcohol-unit-calculator/');
        await page.waitForFunction(() => document.querySelector('#selected-global').textContent !== '');
        const number = async id => Number((await page.locator(`#${id}`).textContent()).replace(',', '.'));
        await page.locator('#total-add-row').click();
        await page.locator('#total-add-row').click();
        assert.equal(await number('total-global'), 3.9);
        if (locale === 'it') assert.equal(await number('total-italian'), 3.3);
        else assert.equal(await number('total-uk-units'), 5);
        assert.equal(await number('total-us'), 2.8);
        assert.equal(await number('total-calories'), 276);
        assert.equal(await number('total-equivalent-beer'), 2);
        await page.locator('.total-remove').first().click();
        assert.equal(await number('total-global'), 2);
        if (locale === 'it') assert.equal(await number('total-italian'), 1.6);
        await page.locator('.total-remove').click();
        assert.ok(await page.locator('#total-totals').isHidden());
        assert.equal(await page.locator('#total-rows .total-row').count(), 0);
        assert.equal(await page.locator('#saved-amount').textContent(), '');
        assert.ok(await page.locator('#edit-drink').isHidden());
        assert.ok(await page.locator('#total-add-row').isEnabled());
      });
      for (const slug of historyArticles) {
        for (const width of [320,390,768,1280]) await check(`${locale}/${slug}/${width}: cold citation and image stability`, async () => {
          await page.setViewportSize({width,height:844});
          await page.goto(origin + prefix + 'science/' + slug);
          const before = await page.locator('figure img').evaluateAll(images => images.map(im => ({w:im.clientWidth,h:im.clientHeight})));
          await page.locator('a.citation[href="#ref-1"]').first().click();
          await page.waitForFunction(() => {
            const y = document.getElementById('ref-1').getBoundingClientRect().top;
            return y >= document.querySelector('.header').getBoundingClientRect().bottom && y < innerHeight - 40;
          });
          await page.locator('figure img').evaluateAll(images => Promise.all(images.map(async im => {im.loading='eager';await im.decode();})));
          const after = await page.locator('figure img').evaluateAll(images => images.map(im => ({w:im.clientWidth,h:im.clientHeight,ratio:im.naturalWidth/im.naturalHeight})));
          after.forEach((im,i) => {
            assert.ok(Math.abs(im.w-before[i].w)<=2 && Math.abs(im.h-before[i].h)<=2, 'image space shifted after decode');
            assert.ok(Math.abs(im.w/im.h-im.ratio)<0.025, 'distorted image');
            if(width<=480) assert.ok(im.h<=361, 'mobile image too tall');
          });
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1));
        });
      }
      await check(`${locale}: methodology phone reflow`, async () => {
        await page.setViewportSize({width:375,height:844});
        await page.goto(origin+prefix+'methodology.html');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth));
      });
      await check(`${locale}: homepage logo retains language`, async () => {
        await page.goto(origin+prefix); await page.locator('.logo-section a').click();
        assert.equal(new URL(page.url()).pathname, prefix);
        assert.equal(await page.locator('html').getAttribute('lang'), htmlLang(locale));
      });
      for (const width of [240, 320]) await check(`${locale}: homepage text and store badges fit at ${width} CSS px`, async () => {
        await page.setViewportSize({ width, height: 450 });
        await page.goto(origin + prefix);
        await checkHomepageReflow(page, width);
      });
      for (const width of [320,390,768,1280]) await check(`${locale}/science/${width}: overview reflow, hierarchy and localized journeys`, async () => {
        await page.setViewportSize({width,height:844});
        await page.goto(origin+prefix+'science/');
        const intro = page.locator('.science-history-intro');
        const paragraphs = intro.locator(':scope > p:not(.science-card-label)');
        assert.equal(await paragraphs.count(), 2);
        assert.equal(await intro.locator('.science-history-question').count(), 1);
        assert.equal(await page.locator('.science-episode-card').count(), 11);
        assert.equal(await page.locator('.science-episode-card[data-status="forthcoming"]').count(), 11 - historyArticles.length);
        assert.equal(await page.locator('.science-episode-card[data-status="forthcoming"] a').count(), 0);
        assert.equal(await page.locator('.science-episode-card .science-card-link').count(), historyArticles.length);
        assert.equal(await page.locator('h1').count(), 1);
        const layout = await page.evaluate(() => {
          const intro = document.querySelector('.science-history-intro');
          const paragraphs = intro.querySelectorAll(':scope > p:not(.science-card-label)');
          return {
            methodologyBottom:document.querySelector('.science-methodology-panel').getBoundingClientRect().bottom,
            introTop:intro.getBoundingClientRect().top,
            introBottom:intro.getBoundingClientRect().bottom,
            firstEpisodeTop:document.querySelector('.science-episode-card').getBoundingClientRect().top,
            paragraphGap:paragraphs[1].getBoundingClientRect().top-paragraphs[0].getBoundingClientRect().bottom,
            overflow:document.documentElement.scrollWidth>innerWidth+1,
          };
        });
        assert.ok(!layout.overflow, 'hub overflows horizontally');
        assert.ok(layout.introTop>layout.methodologyBottom+32, 'methodology and history need clear separation');
        assert.ok(layout.firstEpisodeTop>=layout.introBottom+24, 'episode cards overlap the foreword');
        assert.ok(layout.paragraphGap>=15, 'foreword paragraphs need visible spacing');
        if (width===390) {
          const options = await page.locator('.language-option').evaluateAll(links => links.map(link => link.getAttribute('href')));
          assert.deepEqual(new Set(options), new Set(locales.map(language => (language === 'en' ? '/' : `/${language}/`) + 'science/')));
          await page.locator('.menu-toggle').click();
          await page.locator('.language-toggle').click();
          const target = locale === 'fr' ? '/' : '/fr/';
          await page.locator(`.language-option[href="${target}science/"]`).click();
          assert.equal(new URL(page.url()).pathname, target+'science/');
          await page.goto(origin+prefix+'science/');
          await page.locator('.science-primary-link').click();
          assert.equal(new URL(page.url()).pathname, prefix+'methodology.html');
          await page.goto(origin+prefix+'science/');
          for (const [index, slug] of historyArticles.entries()) {
            await page.locator('.science-card-link').nth(index).click();
            assert.equal(new URL(page.url()).pathname, prefix+'science/'+slug);
            await page.goto(origin+prefix+'science/');
          }
          await page.locator('.science-card-link').first().click();
          assert.equal(new URL(page.url()).pathname, prefix+'science/who-invented-alcohol.html');
          await page.locator('a[rel="next"]').click();
          assert.equal(new URL(page.url()).pathname, prefix+'science/mesopotamia-beer-written-records.html');
          await page.locator('a[rel="next"]').click();
          assert.equal(new URL(page.url()).pathname, prefix+'science/egypt-drinking-with-the-gods.html');
          assert.equal(await page.locator('html').getAttribute('lang'), htmlLang(locale));
          await page.locator('a[rel="prev"]').click();
          assert.equal(new URL(page.url()).pathname, prefix+'science/mesopotamia-beer-written-records.html');
          await page.locator(`.history-series-navigation a[href="${prefix}science/"]`).click();
          assert.equal(new URL(page.url()).pathname, prefix+'science/');
        }
        if (process.env.MINDRINK_QA_SCREENSHOT_DIR && [390,1280].includes(width) && ['en','ja'].includes(locale)) {
          await page.screenshot({path:join(process.env.MINDRINK_QA_SCREENSHOT_DIR, `${locale}-science-${width}.png`),fullPage:true});
        }
      });
      for (const width of [390,1280]) await check(`${locale}/egypt/${width}: hierarchy, language switching and middle-episode navigation`, async () => {
        await page.setViewportSize({width,height:844});
        await page.goto(origin+prefix+'science/egypt-drinking-with-the-gods.html');
        assert.equal(await page.locator('h1').count(), 1);
        assert.equal(await page.locator('.history-copy h2').count(), 5);
        assert.equal(await page.locator('.history-copy h3').count(), 9);
        assert.equal(await page.locator('.history-references li').count(), 16);
        assert.equal(await page.locator('figure').count(), 5);
        if (locale === 'fr') {
          const intro = page.locator('main p').filter({ hasText: /dans le culte\s\?/ });
          const lines = await intro.evaluate(async p => {
            await document.fonts.ready;
            const text = p.lastChild;
            const range = document.createRange();
            range.setStart(text, text.data.lastIndexOf('culte'));
            range.setEnd(text, text.length);
            return range.getClientRects().length;
          });
          assert.equal(lines, 1, 'French question mark must stay with the preceding word');
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth+1));
        if (width < 768) await page.locator('.menu-toggle').click();
        await page.locator('.language-toggle').click();
        const target = locale === 'fr' ? '/' : '/fr/';
        await page.locator(`.language-option[href="${target}science/egypt-drinking-with-the-gods.html"]`).click();
        assert.equal(new URL(page.url()).pathname, target+'science/egypt-drinking-with-the-gods.html');
        await page.goto(origin+prefix+'science/mesopotamia-beer-written-records.html');
        assert.equal(await page.locator('.history-series-navigation a').count(), 3);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth+1));
        if (process.env.MINDRINK_QA_SCREENSHOT_DIR) {
          await page.goto(origin+prefix+'science/egypt-drinking-with-the-gods.html');
          await page.locator('figure img').evaluateAll(images => Promise.all(images.map(async im => {im.loading='eager';await im.decode();})));
          await page.screenshot({path:join(process.env.MINDRINK_QA_SCREENSHOT_DIR, `${locale}-egypt-${width}.png`),fullPage:true});
          await page.screenshot({path:join(process.env.MINDRINK_QA_SCREENSHOT_DIR, `${locale}-egypt-hero-${width}.png`)});
          await page.locator('#unsettling-effects-title').scrollIntoViewIfNeeded();
          await page.screenshot({path:join(process.env.MINDRINK_QA_SCREENSHOT_DIR, `${locale}-egypt-body-${width}.png`)});
        }
      });
      console.log(`Completed ${locale} browser checks; ${passed} passed so far, ${failures.length} findings.`);
    }
    for (const width of [375,1280]) {
      await check(`it/${width}: labels, quantities, decimal precision and article journey`, async () => {
        await page.setViewportSize({width,height:844});
        await page.goto(origin+'/it/alcohol-unit-calculator/');
        await page.waitForFunction(() => document.querySelector('#selected-global').textContent === '2,0');
        assert.equal(await page.locator('#selected-italian').textContent(), '1,6');
        assert.equal(await page.locator('.result-label').filter({hasText:'Unità Mindrink (10 g)'}).count(), 2);
        assert.equal(await page.locator('.result-label').filter({hasText:'Unità alcoliche italiane (12 g)'}).count(), 2);
        assert.equal(await page.locator('#selected-uk-units, #total-uk-units').count(), 0);
        assert.equal(await page.locator('.result-label').filter({hasText:'Calorie dell’alcol'}).count(), 2);
        const number = async id => Number((await page.locator(`#${id}`).textContent()).replace(',', '.'));
        await page.locator('#selected-quantity').fill('2');
        assert.equal(await number('selected-global'), 3.9);
        assert.equal(await number('selected-italian'), 3.3);
        await page.locator('#total-add-row').click();
        assert.equal(await number('total-global'), 3.9);
        assert.equal(await number('total-italian'), 3.3);
        assert.match(await page.locator('.drink-list-units').textContent(), /3,9 Unità Mindrink \(10 g\) · 3,3 UA italiane \(12 g\)/);
        await page.locator('#selected-drink-type').selectOption('wine');
        assert.equal(await number('selected-global'), 3.3); // quantity remains 2
        assert.equal(await number('selected-italian'), 2.8);
        await page.locator('#selected-quantity').fill('1');
        assert.equal(await number('selected-global'), 1.7);
        assert.equal(await number('selected-italian'), 1.4);
        await page.locator('#selected-drink-type').selectOption('spirits');
        assert.equal(await number('selected-global'), 0.8);
        assert.equal(await number('selected-italian'), 0.7);
        await page.locator('#selected-drink-type').selectOption('beer');
        await page.locator('#selected-abv').fill('');
        await page.locator('#selected-abv').pressSequentially('5.01');
        assert.equal(await number('selected-global'), 2);
        assert.equal(await number('selected-italian'), 1.6);
        assert.equal(await number('selected-grams'), 19.8);
        await page.locator('#selected-quantity').fill('0');
        assert.ok(await page.locator('#total-add-row').isDisabled());
        await page.locator('#selected-quantity').fill('1');
        await page.locator('#selected-volume').fill('');
        assert.equal(await page.locator('#selected-global').textContent(), '');
        assert.equal(await page.locator('#selected-italian').textContent(), '');
        assert.ok(await page.locator('#total-add-row').isDisabled());
        await page.locator('#selected-volume').fill('500');
        assert.equal(await number('selected-global'), 2);
        assert.equal(await number('selected-italian'), 1.6);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth));
        if (process.env.MINDRINK_QA_SCREENSHOT_DIR) {
          await page.evaluate(() => { document.activeElement.blur(); scrollTo({top:0, behavior:'instant'}); });
          await page.screenshot({path:join(process.env.MINDRINK_QA_SCREENSHOT_DIR, `calculator-${width}.png`), fullPage:true});
        }
        assert.equal(await page.locator('.answer-cta a').getAttribute('href'), '/it/');
        await checkCalculatorGuides(page, 'it');
      });
      for (const path of ['methodology.html','alcohol-units.html','blog/what-counts-as-a-drink-alcohol-units.html']) {
        await check(`it/${path}/${width}: source links and page reflow`, async () => {
          await page.setViewportSize({width,height:844});
          await page.goto(origin+'/it/'+path);
          if (path === 'blog/what-counts-as-a-drink-alcohol-units.html') {
            await page.locator('.guide-method summary').click();
          }
          assert.ok(await page.locator('main a[href="https://www.epicentro.iss.it/passi/indicatori/alcol"]').first().isVisible());
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth));
          if (process.env.MINDRINK_QA_SCREENSHOT_DIR) {
            await page.screenshot({path:join(process.env.MINDRINK_QA_SCREENSHOT_DIR, `${path.replace(/\//g,'-')}-${width}.png`), fullPage:true});
          }
        });
      }
    }
    for (const width of [320,390,1280]) {
      await check(`ja/${width}: 10 g labels, exact inputs, quantities and unrounded totals`, async () => {
        await page.setViewportSize({width,height:844});
        await page.goto(origin+'/ja/alcohol-unit-calculator/');
        await page.waitForFunction(() => document.querySelector('#selected-global').textContent === '2.0');
        assert.equal(await page.locator('h1').textContent(), '純アルコール量計算機');
        assert.equal(await page.locator('.result-label').filter({hasText:'ドリンク（10 g）'}).count(), 2);
        assert.equal(await page.locator('.result-label').filter({hasText:'アルコール由来のカロリー'}).count(), 2);
        assert.equal(await page.locator('label[for="selected-quantity"]').textContent(), '数量（杯・本など）');
        const number = async id => Number(await page.locator(`#${id}`).textContent());
        await page.locator('#total-add-row').click();
        await page.locator('#total-add-row').click();
        assert.equal(await number('total-global'), 3.9);
        assert.equal(await number('total-grams'), 39.5);
        assert.match(await page.locator('.drink-list-units').first().textContent(), /2\.0 ドリンク（10 g）/);
        assert.match(await page.locator('.drink-list-detail').first().textContent(), /500 ml・5% × 1/);
        await page.locator('.total-remove').first().click();
        assert.equal(await number('total-global'), 2);
        await page.locator('.total-remove').click();
        assert.ok(await page.locator('#total-totals').isHidden());
        await page.locator('#selected-drink-type').selectOption('custom');
        for (const [volume,abv,grams,drinks] of [[500,5,19.7,2],[180,15,21.3,2.1],[100,25,19.7,2],[350,7,19.3,1.9],[500,9,35.5,3.6]]) {
          await page.locator('#selected-volume').fill(String(volume));
          await page.locator('#selected-abv').fill('');
          await page.locator('#selected-abv').pressSequentially(String(abv));
          assert.equal(await number('selected-grams'), grams);
          assert.equal(await number('selected-global'), drinks);
        }
        await page.locator('#selected-volume').fill('500');
        await page.locator('#selected-abv').fill('5');
        await page.locator('#selected-quantity').fill('2');
        assert.equal(await number('selected-global'), 3.9);
        await page.locator('#total-add-row').click();
        assert.equal(await number('total-global'), 3.9);
        assert.equal(await number('total-uk-units'), 5);
        assert.equal(await number('total-us'), 2.8);
        assert.equal(await number('total-calories'), 276);
        assert.match(await page.locator('.drink-list-detail').textContent(), /500 ml・5% × 2/);
        await page.locator('#selected-quantity').fill('0');
        assert.ok(await page.locator('#total-add-row').isDisabled());
        await page.locator('#selected-quantity').fill('1.5');
        assert.ok(await page.locator('#total-add-row').isDisabled());
        await page.locator('#selected-quantity').fill('1');
        await page.locator('#selected-volume').fill('');
        assert.equal(await page.locator('#selected-grams').textContent(), '');
        assert.ok(await page.locator('#total-add-row').isDisabled());
        await page.locator('#selected-volume').fill('500');
        assert.equal(await number('selected-grams'), 19.7);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const comparison = page.locator('.drink-examples');
        assert.equal(await comparison.getByRole('rowheader').count(), 3);
        assert.equal(await comparison.locator('tbody td:not(.example-action)').count(), 12);
        assert.ok(await comparison.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
          [...el.querySelectorAll('tbody td, thead th, tbody td span')].every(cell => {
            if (!cell.offsetWidth || cell.closest('thead')?.offsetWidth === 1) return true;
            return cell.clientWidth >= 3 * parseFloat(getComputedStyle(cell).fontSize) &&
              cell.scrollWidth <= cell.clientWidth + 1;
          })));
        if (process.env.MINDRINK_QA_SCREENSHOT_DIR) {
          await page.evaluate(() => scrollTo(0,0));
          await page.screenshot({path:join(process.env.MINDRINK_QA_SCREENSHOT_DIR, `ja-calculator-${width}.png`),fullPage:true});
        }
        assert.equal(await page.locator('.answer-cta a').getAttribute('href'), '/ja/');
        await checkCalculatorGuides(page, 'ja');
      });
      for (const path of ['methodology.html','alcohol-units.html','blog/what-counts-as-a-drink-alcohol-units.html']) {
        await check(`ja/${path}/${width}: official references, localized calculator link and text reflow`, async () => {
          await page.setViewportSize({width,height:844});
          await page.goto(origin+'/ja/'+path);
          if (path === 'blog/what-counts-as-a-drink-alcohol-units.html') {
            await page.locator('.guide-method summary').click();
          }
          for (const source of ['https://kennet.mhlw.go.jp/information/information/alcohol/a-02-001.html','https://www.mhlw.go.jp/stf/newpage_38541.html','https://kenko-station.metro.tokyo.lg.jp/category3/kenkozukuri/inshu/']) {
            assert.ok(await page.locator(`main a[href="${source}"]`).first().isVisible());
          }
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          if (process.env.MINDRINK_QA_SCREENSHOT_DIR) {
            await page.screenshot({path:join(process.env.MINDRINK_QA_SCREENSHOT_DIR, `ja-${path.replace(/\//g,'-')}-${width}.png`),fullPage:true});
          }
          await page.locator('main a[href="/ja/alcohol-unit-calculator/"]').first().click();
          assert.equal(new URL(page.url()).pathname, '/ja/alcohol-unit-calculator/');
        });
      }
    }
  } finally { await browser.close(); }
  console.log(JSON.stringify({passed,failures,errors,missing},null,2));
  if(failures.length || errors.length || missing.length) process.exitCode=1;
})().catch(error => { console.error(error); process.exitCode=1; });
