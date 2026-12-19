const fs = require('node:fs'),
  path = require('node:path'),
  pw = require(process.env.MINDRINK_PLAYWRIGHT_MODULE || 'playwright'),
  out = process.env.HISTORY_REPORT;
const langs = ['en', 'de', 'es', 'fr', 'id', 'it', 'ja', 'pt'],
  routes = [
    'science/who-invented-alcohol.html',
    'science/mesopotamia-beer-written-records.html',
    'science/egypt-drinking-with-the-gods.html',
    'science/greece-wine-and-the-human-mind.html',
    'science/japan-and-the-shared-cup.html',
  ],
  nums = [1, 2, 3, 4, 7],
  sizes = [
    [320, 568],
    [360, 740],
    [390, 844],
    [430, 932],
    [1280, 900],
  ];
const pages = langs.flatMap((l) =>
  routes.map((r, i) => ({ key: l + nums[i], url: '/' + (l === 'en' ? '' : l + '/') + r })),
);
const origin = 'http://127.0.0.1:4176';
async function open(browser, width, height, js = true) {
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: width < 600,
    javaScriptEnabled: js,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  p.setDefaultTimeout(4500);
  await p.context().route('**/*', (r) => {
    const u = new URL(r.request().url()),
      file = path.resolve('.' + decodeURIComponent(u.pathname));
    if (u.origin !== origin || !file.startsWith(process.cwd() + path.sep) || !fs.existsSync(file))
      return r.abort();
    return r.fulfill({ path: fs.statSync(file).isDirectory() ? path.join(file, 'index.html') : file });
  });
  return p;
}
async function snap(p) {
  return p.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].filter((e) => e.loading !== 'lazy').map((e) => e.decode().catch(() => {})),
    );
    const q = (s) => document.querySelector(s),
      top = (s) => q(s).getBoundingClientRect().top + scrollY;
    return {
      h1: top('h1'),
      h2: top('main h2'),
      overflow: document.documentElement.scrollWidth - innerWidth,
      html: q('main').outerHTML,
      meta: [
        ...document.querySelectorAll(
          'head :is(title,meta,link[rel=canonical],link[rel=alternate],script[type="application/ld+json"])',
        ),
      ].map((e) => e.outerHTML),
      citations: [...document.querySelectorAll('main .citation')].filter(
        (e) => !e.closest('.history-references'),
      ).length,
    };
  });
}
async function run(jobs, work, n = 4) {
  const b = await pw.chromium.launch();
  console.log(b.version(), require('os').release());
  try {
    await Promise.all(
      Array.from({ length: n }, async () => {
        while (jobs.length) await work(b, jobs.shift());
      }),
    );
  } finally {
    await b.close();
  }
}
const assert = require('node:assert/strict');
const labels = {
  en: ['In this article', 'Back to passage', 'Published episodes', 'Current episode'],
  de: ['In diesem Artikel', 'Zurück zur Textstelle', 'Veröffentlichte Folgen', 'Aktuelle Folge'],
  es: ['En este artículo', 'Volver al pasaje', 'Episodios publicados', 'Episodio actual'],
  fr: ['Dans cet article', 'Revenir au passage', 'Épisodes publiés', 'Épisode en cours'],
  id: ['Dalam artikel ini', 'Kembali ke teks', 'Episode yang sudah terbit', 'Episode saat ini'],
  it: ['In questo articolo', 'Torna al passaggio', 'Episodi pubblicati', 'Episodio attuale'],
  ja: ['この記事の目次', '本文に戻る', '公開済みのエピソード', '現在のエピソード'],
  pt: ['Neste artigo', 'Voltar ao trecho', 'Episódios publicados', 'Episódio atual'],
};
const results = [],
  before = process.argv.includes('--baseline');
const jobs = pages.flatMap((page) =>
  sizes.flatMap(([w, h]) => (before ? [true] : [true, false]).map((js) => ({ ...page, w, h, js }))),
);
const folder = before ? 'before' : 'after';
if (out) fs.mkdirSync(path.join(out, folder), { recursive: true });

async function visit(browser, { key, url, w, h, js }) {
  const row = { key, url, w, h, js, sections: [], episodes: [], returns: [] };
  results.push(row);
  const p = await open(browser, w, h, js);
  const file = out && path.join(out, folder, key + '-' + w);
  const shot = async (suffix = '') => {
    if (file && js) await p.screenshot({ path: file + suffix + '.png' });
  };
  const loc = (s) => p.locator(s);
  const error = [];
  p.on('pageerror', (e) => error.push(e.message));
  const act = async (el, space = false) => {
    await el.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    if (w < 600) await el.tap();
    else await el.press(space ? 'Space' : 'Enter');
  };
  const frame = async () => {
    await (await loc('.header').elementHandle()).waitForElementState('stable');
  };
  const base = origin + url;
  const load = async (hash = '') => {
    await p.goto(base + hash);
    await frame();
  };
  const lang = key.slice(0, 2);
  const [contents, back, series, current] = labels[lang];
  const eps = loc('.history-episodes'),
    toc = loc('.history-contents'),
    button = loc('.history-return');
  const toggle = async (menu, value) => {
    if ((await menu.evaluate((e) => e.open)) !== value) await act(menu.locator('summary'), menu === toc);
    assert.equal(await menu.evaluate((e) => e.open), value);
  };
  const visible = async (el, focus = false) => {
    await frame();
    const pos = await el.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return [
        r.top - document.querySelector('.header').getBoundingClientRect().bottom,
        r.top < innerHeight,
        e === document.activeElement,
      ];
    });
    assert.ok(pos[0] >= -1 && pos[1] && (!focus || pos[2]), JSON.stringify(pos) + ' ' + p.url());
    return Math.round(pos[0]);
  };
  const section = async (i) => {
    await toggle(toc, true);
    const a = toc.locator('a').nth(i),
      hash = await a.getAttribute('href');
    await act(a);
    await p.waitForURL(base + hash);
    const clearance = await visible(loc(hash), js);
    if (js) assert.equal(await toc.evaluate((e) => e.open), false);
    assert.equal(await button.count(), 0);
    row.sections.push([hash, clearance]);
  };
  try {
    await load();
    const start = await snap(p);
    const { html, meta, ...metrics } = start;
    Object.assign(row, metrics);
    await shot();
    if (before) {
      if (file) fs.writeFileSync(file + '.json', JSON.stringify(w === 390 ? start : metrics));
      return;
    }
    const original = out && path.join(out, 'before', key + '-390.json');
    const ref = original && fs.existsSync(original) ? JSON.parse(fs.readFileSync(original)) : null;
    if (ref) assert.deepEqual(meta, ref.meta);
    const checkArticle = async () => {
      const diff = await p.evaluate((expected) => {
        const copy = document.querySelector('main').cloneNode(true);
        const summary = copy.querySelector('.history-series-label');
        const label = document.createElement('p');
        label.className = summary.className;
        label.innerHTML = summary.innerHTML;
        copy.querySelector('.history-episodes').replaceWith(label);
        const contents = copy.querySelector('.history-contents');
        contents.previousSibling.remove();
        contents.remove();
        const old = new DOMParser().parseFromString(expected, 'text/html').querySelector('main');
        const headings = old.querySelectorAll('h2');
        copy.querySelectorAll('h2').forEach((el, i) => {
          el.removeAttribute('tabindex');
          if (!headings[i].id) el.removeAttribute('id');
        });
        return copy.outerHTML === old.outerHTML;
      }, ref.html);
      assert.ok(diff, 'editorial difference');
    };
    if (ref) await checkArticle();
    assert.ok(row.overflow <= 1);
    const citations = loc('main a.citation:not(.history-references *)');
    const refs = await citations.evaluateAll((els) =>
      els.map((e) => {
        if (document.querySelectorAll(e.hash).length !== 1) throw Error(e.hash);
        return e.hash;
      }),
    );
    const groups = refs
      .map((x, i) => [i, refs.lastIndexOf(x)])
      .sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
    const [first, last] = groups[0];
    assert.notEqual(first, last);
    const follow = async (i) => {
      const a = citations.nth(i);
      await a.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await frame();
      const y = await p.evaluate(() => scrollY);
      await act(a);
      await p.waitForURL(base + refs[i]);
      const gap = await visible(loc(refs[i]));
      if (js) {
        assert.equal(await button.count(), 1);
        assert.equal(await loc(refs[i] + '[data-passage] .history-return').textContent(), back);
        assert.ok(
          await button.evaluate(
            (e) => document.activeElement === e && e.offsetHeight >= 44 && e.offsetWidth >= 44,
          ),
        );
      } else assert.equal(await button.count(), 0);
      return { i, y, gap, hash: refs[i] };
    };
    async function round(i, reflow = false) {
      const prev = p.url(),
        state = await follow(i);
      if (w === 390 && !row.returns.length) await shot('-source');
      if (reflow) await p.setViewportSize({ width: 320, height: 568 });
      await act(button);
      await p.waitForURL(prev);
      await frame();
      const a = citations.nth(i);
      await visible(a, true);
      const delta = Math.abs(state.y - (await p.evaluate(() => scrollY)));
      if (!reflow) assert.ok(delta <= 1, 'scroll error ' + delta);
      assert.equal(await button.count(), 0);
      assert.ok(
        await a.evaluate(
          (e) =>
            getComputedStyle(e).outlineStyle !== 'none' &&
            e.getBoundingClientRect().bottom <= innerHeight,
        ),
      );
      if (w === 390 && !row.returns.length) await shot('-return');
      if (!reflow) row.returns.push({ ...state, delta });
      else row.reflow = true;
      await p.keyboard.press('Tab');
      assert.ok(await a.evaluate((e) => e !== document.activeElement));
    }
    if (js) await round(first);
    const n = await loc('main h2').count();
    await section(0);
    if (js) await round(last);
    if (ref) await checkArticle();
    await load();
    assert.equal(await loc('.history-hero .history-contents summary').count(), 1);
    assert.equal(await toc.locator('summary').textContent(), contents);
    assert.equal(await eps.locator('nav').getAttribute('aria-label'), series);
    assert.equal(await eps.locator('small').textContent(), current);
    assert.equal(await loc('.history-hero details[open]').count(), 0);
    await toggle(eps, true);
    if (w === 320 || w === 390) await shot('-episodes');
    await toggle(toc, true);
    assert.equal(await loc('.history-hero details[open]').count(), 2);
    const info = await p.evaluate(() => {
      const all = (s) => [...document.querySelectorAll(s)];
      return {
        min: Math.min(
          ...all('.history-hero details a,.history-hero summary').flatMap((e) => [
            e.offsetHeight,
            e.offsetWidth,
          ]),
        ),
        overflow: all('.history-hero details,.history-hero nav a').some(
          (e) => e.scrollWidth > e.clientWidth + 1,
        ),
        sections: all('.history-contents a').every(
          (a, i) =>
            a.hash === '#' + all('main h2')[i].id && a.textContent === all('main h2')[i].textContent,
        ),
        entries: all('.history-episodes nav>*').map((e) => [
          e.firstElementChild.textContent,
          e.lastElementChild.firstChild.textContent,
          e.getAttribute('href'),
          e.getAttribute('aria-current'),
        ]),
      };
    });
    row.min = info.min;
    assert.ok(info.min >= 44 && !info.overflow && info.sections);
    assert.equal(await toc.locator('a').count(), n);
    const family = pages.filter((v) => v.key.startsWith(lang));
    assert.deepEqual(
      info.entries,
      family.map(({ key: k, url: u }) => [
        '1.' + k[2],
        fs
          .readFileSync('.' + u, 'utf8')
          .match(/<h1 class="history-title">([^<]+)</)[1]
          .replaceAll('&amp;', '&'),
        k === key ? null : u,
        k === key ? 'page' : null,
      ]),
    );
    await toggle(eps, false);
    if (w === 320 || w === 390) {
      await toc.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await shot('-sections');
    }
    await toggle(toc, false);
    for (let i = w === 390 ? 1 : n - 1; i < n; i++) await section(i);
    await load();
    for (const target of family.filter((v) => v.key !== key).slice(0, w === 390 ? 4 : 1)) {
      await toggle(eps, true);
      await act(eps.locator('a[href="' + target.url + '"]'));
      await p.waitForURL(origin + target.url);
      assert.equal(await eps.locator('[aria-current] span').first().textContent(), '1.' + target.key[2]);
      await p.goBack();
      await p.waitForURL(base);
      if (!row.episodes.length) {
        await p.goForward();
        await p.waitForURL(origin + target.url);
        await p.goBack();
        await p.waitForURL(base);
      }
      row.episodes.push(target.key);
    }
    await toggle(eps, false);
    for (const prior of [false, true]) {
      if (prior) await section(0);
      const prev = p.url();
      await follow(first);
      await p.goBack();
      await p.waitForURL(prev);
      await frame();
      assert.equal(await button.count(), 0);
      row[prior ? 'prior' : 'fresh'] = await citations
        .nth(first)
        .evaluate((e) => [
          scrollY,
          Math.round(e.getBoundingClientRect().top),
          e === document.activeElement,
        ]);
      await p.goForward();
      await p.waitForURL(base + refs[first]);
      await visible(loc(refs[first]));
      assert.equal(await button.count(), 0);
      await p.goBack();
    }
    await load();
    for (const img of await loc('main img').all()) {
      await img.scrollIntoViewIfNeeded();
      if (js)
        await p.waitForFunction((e) => e.complete && e.naturalWidth > 0, await img.elementHandle(), {
          timeout: 5000,
        });
      await img.evaluate((e) => e.decode());
    }
    row.images = await loc('main img').count();
    if (w === 390) {
      await load('#ref-1');
      await visible(loc('#ref-1'));
      await p.reload();
      await visible(loc('#ref-1'));
      assert.equal(await button.count(), 0);
      await load('#unknown');
      assert.equal(await button.count(), 0);
      await load('#' + (await loc('main h2').last().getAttribute('id')));
      await visible(loc('main h2').last());
      assert.equal(await button.count(), 0);
      await load();
      if (js) {
        const intro = await loc('.history-standfirst .citation').count();
        if (intro) {
          await follow(0);
          await act(button);
          await p.waitForURL(base);
          await visible(citations.first(), true);
          row.intro = true;
        }
        const end = await loc('.history-references li[id]')
          .last()
          .evaluate((e) => '#' + e.id);
        await follow(refs.includes(end) ? refs.indexOf(end) : refs.length - 1);
        await section(n - 1);
        await load();
        await follow(first);
        const other = refs.findIndex((x) => x !== refs[first]);
        await follow(other);
        await section(n - 1);
        await load();
        await round(last, true);
        await p.evaluate(() => (document.documentElement.style.fontSize = '200%'));
        await toggle(eps, true);
        await toggle(toc, true);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      }
      row.direct = true;
    }
    assert.deepEqual(error, []);
    row.ok = true;
  } catch (e) {
    row.failure = e.stack.slice(0, 550);
    console.log(key, w, js, row.failure.slice(0, 180));
  } finally {
    if (file && !before) fs.writeFileSync(file + (js ? '' : '-off') + '.json', JSON.stringify(row));
    await p.close();
  }
}
run(
  jobs.filter(
    (j) =>
      !process.env.HISTORY_FILTER ||
      new RegExp(process.env.HISTORY_FILTER).test(j.key + '-' + j.w + '-' + j.js),
  ),
  visit,
  5,
).then(() => {
  const failed = results.filter((r) => r.failure);
  console.log({
    layouts: results.length,
    returns: results.flatMap((r) => r.returns).length,
    failed: failed.length,
  });
  if (failed.length) process.exitCode = 1;
});
