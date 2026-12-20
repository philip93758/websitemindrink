const { chromium } = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright'),
  { origin, calculatorSetup } = require('./calculator-qa-context.cjs'),
  fs = require('fs'),
  path = require('path'),
  assert = require('assert/strict');
const out = process.env.VISITOR_REPORT,
  results = [],
  errors = [],
  jobs = [];
for (let lang of ['en', 'de', 'es', 'fr', 'id', 'it', 'ja', 'pt', 'en-gb'])
  for (let w of [320, 375, 390, 430, 1280]) jobs.push({ lang, w });
async function test(setup, r) {
  const { lang, w } = r,
    local = lang === 'en-gb' ? 'en' : lang,
    pre = local === 'en' ? '/' : '/' + lang + '/',
    mobile = w < 768;
  const { page: p, context: c } = await setup(
    { width: w, height: mobile ? 760 : 850 },
    'allowed',
    'reduce',
    { hasTouch: mobile, isMobile: mobile },
  );
  const l = (x) => p.locator(x),
    go = (x) => p.goto(origin + pre + x),
    act = (a) => (mobile ? a.tap() : a.press('Enter'));
  const shot = async (label) => {
    if (out) await p.screenshot({ path: path.join(out, lang + w + '-' + label + '.png') });
  };
  const fit = async () =>
    assert.ok(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'overflow',
    );
  p.setDefaultTimeout(4000);
  try {
    await go('');
    const home = l('.home-context-link[href$="calculator/"]:visible');
    if (lang !== 'en-gb') {
      await p.evaluate(() => document.fonts.ready);
      assert.equal(await home.count(), 1);
      const box = await home.boundingBox();
      r.top = box.y;
      assert.ok(box.height >= 44 && box.y + box.height <= (mobile ? 760 : 850), 'calculator visible');
      assert.equal(await home.getAttribute('href'), pre + 'alcohol-unit-calculator/');
      assert.equal(await l('#home .home-store-link:visible').count(), 2);
      if (mobile)
        assert.ok(await home.evaluate((a) => a.previousElementSibling.matches('.home-hero-facts')));
      await shot('home');
      await fit();
      await act(home);
      await p.waitForURL(origin + pre + 'alcohol-unit-calculator/');
      await p.goBack();
      assert.equal(p.url(), origin + pre);
      await p.evaluate(() => (document.documentElement.style.fontSize = '200%'));
      await fit();
      for (const [id, f] of Object.entries({
        reduce: 'reduce-drinking.html',
        dry: 'dry-day.html',
        occasion: 'binge-drinking.html',
        week: 'blog/why-weekly-drinking-patterns-matter.html',
      })) {
        await go(f);
        r[id] = await l('main a[href$="calculator/"]').allInnerTexts();
        if (id === 'week' || id === 'dry') {
          if (id === 'dry') assert.equal(await l('main a[href$="#example-week"]').count(), 1);
          continue;
        }
        if (id === 'occasion')
          assert.equal(await l('main a[href$="alcohol-units.html#drink-examples"]').count(), 1);
        const a = l('main a[href$="calculator/"]');
        assert.equal(await a.count(), 1);
        assert.ok((await a.innerText()).trim());
        assert.doesNotMatch(await l('main').innerText(), /track your progress/i);
        await a.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await shot(id);
        await fit();
        await act(a);
        await p.waitForURL(origin + pre + 'alcohol-unit-calculator/');
        await p.goBack();
        assert.ok(p.url().endsWith(f));
      }
    }
    await p.goto(origin + (lang === 'en-gb' ? '/en-gb/' : pre) + 'alcohol-unit-calculator/');
    r.cta = (await l('.cta-button').first().boundingBox())?.y;
    const add = l('#total-add-row');
    await act(add);
    await act(add);
    const guide = l('[data-calculator-guide=weekly_patterns]');
    await guide.evaluate((a) => a.scrollIntoView({ block: 'center' }));
    await shot('calc');
    await fit();
    const [page] = await Promise.all([p.waitForEvent('popup'), act(guide)]);
    await page.waitForLoadState();
    assert.ok(page.url().endsWith(pre + 'blog/why-weekly-drinking-patterns-matter.html#example-week'));
    await page.waitForFunction(
      () => {
        const t = document.querySelector('#example-week').getBoundingClientRect();
        return (
          t.top >= document.querySelector('header').getBoundingClientRect().bottom &&
          t.bottom < innerHeight
        );
      },
      null,
      { timeout: 4000 },
    );
    await page.close();
    assert.equal(await l('.total-remove').count(), 2);
    await act(l('.total-remove').last());
    assert.ok(await guide.isVisible());
    await l('#selected-volume').fill('0');
    assert.ok(await add.isDisabled());
    assert.ok(await guide.isVisible());
    await l('#selected-volume').fill('330');
    await l('#selected-abv').fill('0');
    await act(add);
    assert.ok(await guide.isVisible());
    r.pass = true;
  } catch (e) {
    errors.push([
      lang,
      w,
      e.message.slice(0, 125),
      e.stack.split('\n').find((x) => x.includes('at test')),
    ]);
  } finally {
    results.push(r);
    await c.close();
  }
}
(async () => {
  if (out) fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(),
    setup = calculatorSetup(b, errors, errors, errors);
  try {
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (jobs.length) await test(setup, jobs.shift());
      }),
    );
  } finally {
    await b.close();
    if (out) fs.writeFileSync(out + '/results.json', JSON.stringify({ results, errors }, null, 2));
    console.log(results.length, errors.length, errors.slice(0, 2));
    if (errors.length) process.exitCode = 1;
  }
})();
