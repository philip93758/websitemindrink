import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';

const ROOT = join(import.meta.dirname, '..');
const LOCALE_DIRECTORIES = new Set(['de', 'es', 'fr', 'id', 'it', 'ja', 'pt']);
const ORIGINAL_FORTHCOMING = { en: 'Forthcoming', fr: 'À venir', de: 'Demnächst', es: 'Próximamente', pt: 'Brevemente', it: 'Prossimamente', ja: '近日公開', id: 'Segera hadir' };
const LOCALIZED_SCIENCE = {
  de: { label: 'Wissenschaft', title: 'Wer hat den Alkohol erfunden?' },
  es: { label: 'Ciencia', title: '¿Quién inventó el alcohol?' },
  fr: { label: 'Science', title: 'Qui a inventé l’alcool ?' },
  id: { label: 'Sains', title: 'Siapa Penemu Alkohol?' },
  it: { label: 'Scienza', title: 'Chi ha inventato l’alcol?' },
  ja: { label: '科学', title: 'アルコールは誰が発明したのか' },
  pt: { label: 'Ciência', title: 'Quem inventou o álcool?' },
};

function read(relativePath) {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

function englishHtmlFiles(directory = ROOT) {
  const files = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;

    const path = join(directory, entry.name);
    const topLevel = relative(ROOT, path).split(/[\\/]/)[0];

    if (entry.isDirectory()) {
      // This calculator-only edition reuses /pt/ navigation and has no English or regional Science tree.
      if (topLevel === 'pt-pt') continue;
      if (!LOCALE_DIRECTORIES.has(topLevel)) files.push(...englishHtmlFiles(path));
    } else if (entry.name.endsWith('.html')) {
      files.push(path);
    }
  }

  return files;
}

function allHtmlFiles(directory) {
  const files = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...allHtmlFiles(path));
    else if (entry.name.endsWith('.html')) files.push(path);
  }

  return files;
}

test('turns the English Science route into a real hub', () => {
  const hub = read('science/index.html');

  assert.doesNotMatch(hub, /http-equiv=["']refresh/i);
  assert.doesNotMatch(hub, /location\.replace\(["']\/methodology\.html/i);
  assert.match(hub, /<link rel="canonical" href="https:\/\/mindrink\.me\/science\/">/);
  assert.match(hub, /class="science-methodology-panel"/);
  assert.match(hub, /href="\/methodology\.html">Explore the Mindrink methodology<\/a>/);
  assert.match(hub, /href="\/science\/who-invented-alcohol\.html">Read Episode 1\.1<\/a>/);
  assert.ok(hub.indexOf('science-methodology') < hub.indexOf('science-history-series'));
});

// SHA-256 of each selected season overview with the final Japan and Americas H1s
// replacing their provisional titles, after CRLF normalization and trim.
// Reconstruct the whole source from the rendered hub without requiring private source files in CI.
for (const [locale, approvedHash] of Object.entries({
  en: '7d9fb57cbc747b19f907f2a4953e76f2dea44bd8a8209eb753f15315bb117191',
  de: '3fd51a6665ca4351fc6b1922d10eb985724ddae5b4700689f8e6690768cf0c6a',
  es: '65b6576d099633ad73551eda1d78562a1bd65afcd2b5fde498031bb34983e3dc',
  fr: '9ae76d52da2a7ddf794c48bd06a27504695067eabd5b5c8bf467aca38015ceaf',
  id: '5d317d8d897e6a43c5b494e755415a9f33d896b486536c7180507d98fbb175a3',
  it: '6ee2a81011b370f2175daf3763b4f58d4852e738b9cea228b1383d7e7ecbfdeb',
  ja: '9c10e7d65226a9909df3fdf577e88e08ad68857f7f1d04b503f1ae0618e108f3',
  pt: 'adad1414f326e3be6725dec954642cd87e48410a39ee7990a16335931a6785c8',
})) {
  test(`${locale} science hub preserves the selected eleven-episode overview`, () => {
    const prefix = locale === 'en' ? '' : `${locale}/`;
    const hub = read(`${prefix}science/index.html`);
    const intro = hub.match(/<div class="science-history-intro">([\s\S]*?)<\/div>/)?.[1];
    assert.ok(intro);
    const title = intro.match(/<h2 id="science-history-title">([^<]+)<\/h2>/)[1];
    const question = intro.match(/<p class="science-history-question">([^<]+)<\/p>/)[1];
    const introduction = intro.match(/<p>([^<]+)<\/p>/)[1];
    const cards = [...hub.matchAll(/<article class="science-episode-card"(?: data-status="forthcoming")?>[\s\S]*?<\/article>/g)].map(match => match[0]);
    assert.equal(cards.length, 11);
    const blocks = [`# ${title}`, `**${question}**`, introduction];
    const slugs = ['who-invented-alcohol.html', 'mesopotamia-beer-written-records.html', 'egypt-drinking-with-the-gods.html', 'greece-wine-and-the-human-mind.html', null, null, 'japan-and-the-shared-cup.html', 'americas-before-columbus.html'];
    cards.forEach((card, index) => {
      const label = card.match(/<p class="science-card-label">([^<]+)<\/p>/)[1];
      const heading = card.match(/<h3>([^<]+)<\/h3>/)[1];
      const description = card.match(/<h3>[^<]+<\/h3>\s*<p>([^<]+)<\/p>/)[1];
      assert.match(label, new RegExp(`1\\.${index + 1}(?!\\d)`));
      blocks.push(`### ${label} — ${heading}`, description);
      if (slugs[index]) {
        assert.ok(card.includes(`class="science-card-link" href="/${prefix}science/${slugs[index]}"`));
        assert.doesNotMatch(card, /data-status="forthcoming"|science-episode-status/);
        if (index >= 3) blocks.push(`*${ORIGINAL_FORTHCOMING[locale]}*`);
      } else {
        assert.match(card, /data-status="forthcoming"/);
        assert.doesNotMatch(card, /<a\b/);
        blocks.push(`*${card.match(/<span class="science-episode-status">([^<]+)<\/span>/)[1]}*`);
      }
    });
    const markdown = blocks.join('\n\n').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
    assert.equal(createHash('sha256').update(markdown).digest('hex'), approvedHash);
    assert.ok(hub.indexOf('class="science-methodology"') < hub.indexOf('class="science-history-intro"'));
    assert.ok(hub.indexOf('class="science-history-intro"') < hub.indexOf('class="science-episode-card"'));
    for (const slug of ['who-invented-alcohol.html', 'mesopotamia-beer-written-records.html', 'egypt-drinking-with-the-gods.html']) {
      assert.ok(hub.includes(`class="science-card-link" href="/${prefix}science/${slug}"`));
    }
    assert.equal((hub.match(/\/styles\.css\?v=history-americas-20261229a/g) || []).length, 2);
  });
}

test('publishes Episode 1.1 with its full reference apparatus', () => {
  const episode = read('science/who-invented-alcohol.html');

  assert.match(episode, /<h1 class="history-title">Who Invented Alcohol\?<\/h1>/);
  assert.match(episode, /href="\/science\/" class="nav-link" aria-current="page">Science<\/a>/);
  assert.match(episode, /<p class="history-deck">Long before people learned to make alcoholic drinks,/);
  assert.doesNotMatch(episode, /class="history-opening"/);
  assert.match(episode, /href="\/science\/mesopotamia-beer-written-records\.html" rel="next">Episode 1\.2 — Mesopotamia: What the First Written Records Tell Us About Beer/);
  assert.equal((episode.match(/<li id="ref-\d+">/g) ?? []).length, 15);
  assert.equal((episode.match(/<h2\b/g) ?? []).length, 5);
  assert.equal((episode.match(/<h3\b/g) ?? []).length, 0);
  assert.doesNotMatch(episode, /history-argument-map/);
  assert.equal((episode.match(/<figure class="history-figure/g) ?? []).length, 4);
  assert.match(episode, /German Archaeological Institute, Nico Becker/);
  assert.match(episode, /CC BY-NC-ND 4\.0/);
  assert.match(episode, /PNAS reuse policy/);
});

test('preserves the bounded English Episode 1.1 scientific corrections', () => {
  const episode = read('science/who-invented-alcohol.html');
  const cultivation = episode.match(/<p>Cultivation and domestication[\s\S]*?<\/p>/)?.[0];
  assert.ok(cultivation, 'cultivation explanation exists');
  assert.match(cultivation, /cereals that still retained their wild characteristics/);
  assert.match(cultivation, /href="#ref-14"/);
  assert.match(cultivation, /does not tell us whether the grain had been gathered from the wild or deliberately cultivated/);
  assert.ok(episode.indexOf(cultivation) < episode.indexOf('In 1953, the archaeologist Robert Braidwood'));
  assert.doesNotMatch(episode, /had not yet adopted agriculture|fragments of grape skin|finds show humans moving from encountering fermentation/);
  assert.match(episode, /Neither site tells us when that knowledge first arose/);
  assert.match(episode, /microscopic remains of grapevine tissue/);
  assert.match(episode, /interpreted the site in 2012 primarily as a sanctuary/);
  assert.match(episode, /permanent settlement with a strong ritual component\.<a class="citation" href="#ref-15"/);
  assert.match(episode, /Fermented drink is a possible component of that system, not its demonstrated cause/);
  assert.doesNotMatch(episode, /before agriculture became established in the region/);
  assert.match(episode, /id="ref-14"[^\n]+10\.1073\/pnas\.1612797113/);
  assert.match(episode, /id="ref-15"[^\n]+https:\/\/www\.dainst\.org\/en\/research\/projects\/noslug\/5746/);
  const referenceIds = new Set([...episode.matchAll(/<li id="(ref-\d+)">/g)].map(match => match[1]));
  for (const match of episode.matchAll(/href="#(ref-\d+)"/g)) {
    assert.ok(referenceIds.has(match[1]), `citation ${match[1]} resolves`);
  }
});

test('publishes every approved translation as a localized hub and episode', () => {
  for (const [locale, expected] of Object.entries(LOCALIZED_SCIENCE)) {
    const hub = read(`${locale}/science/index.html`);
    const episode = read(`${locale}/science/who-invented-alcohol.html`);

    assert.doesNotMatch(hub, /http-equiv=["']refresh/i, `${locale} hub still redirects`);
    assert.match(hub, /class="science-methodology-panel"/, `${locale} methodology is not prominent`);
    assert.match(hub, new RegExp(`href="\/${locale}\/methodology\\.html"`));
    assert.match(hub, new RegExp(`href="\/${locale}\/science\/who-invented-alcohol\\.html"`));
    assert.ok(hub.indexOf('science-methodology') < hub.indexOf('science-history-series'), `${locale} hierarchy`);
    assert.ok(episode.includes(`<h1 class="history-title">${expected.title}</h1>`), `${locale} title is missing`);
    assert.doesNotMatch(episode, /class="history-opening"/, `${locale} opening is duplicated in the body`);
    assert.equal((episode.match(/<li id="ref-\d+">/g) ?? []).length, 15, `${locale} reference count`);
    assert.equal((episode.match(/<h2\b/g) ?? []).length, 5, `${locale} section count`);
    assert.equal((episode.match(/<h3\b/g) ?? []).length, 0, `${locale} has no subsections`);
    assert.doesNotMatch(episode, /history-argument-map/, `${locale} argument maps`);
    assert.equal((episode.match(/<figure class="history-figure/g) ?? []).length, 4, `${locale} figure count`);
    assert.equal((episode.match(/loading="lazy" decoding="async">/g) ?? []).length, 4, `${locale} lazy images`);
    assert.doesNotMatch(episode, /<img[^>]+alt=""/, `${locale} contains an empty image description`);
    assert.doesNotMatch(episode, /\*\*|\]\(https?:\/\//, `${locale} contains unconverted Markdown`);
    assert.equal((episode.match(/<link rel="alternate" hreflang=/g) ?? []).length, 9, `${locale} hreflang count`);
  }
});

test('all Episode 1.1 languages cite the cultivation distinction and updated settlement interpretation', () => {
  for (const locale of ['en', ...LOCALE_DIRECTORIES]) {
    const episode = read(`${locale === 'en' ? '' : `${locale}/`}science/who-invented-alcohol.html`);
    const ingredients = episode.match(/<section aria-labelledby="what-title">([\s\S]*?)<\/section>/)?.[1];
    const communal = episode.match(/<section aria-labelledby="why-title">([\s\S]*?)<\/section>/)?.[1];
    assert.ok(ingredients?.includes('href="#ref-14"'), `${locale} cultivation source`);
    const braidwoodIndex = ingredients.search(/Braidwood|ブレイドウッド/);
    assert.ok(braidwoodIndex >= 0 && ingredients.indexOf('href="#ref-14"') < braidwoodIndex, `${locale} cultivation context before bread/beer debate`);
    assert.ok(communal?.includes('2012') && communal.includes('href="#ref-15"'), `${locale} dated interpretation and current source`);
    assert.match(episode, /id="ref-14"[^\n]+10\.1073\/pnas\.1612797113/, locale);
    assert.match(episode, /id="ref-15"[^\n]+https:\/\/www\.dainst\.org\/en\/research\/projects\/noslug\/5746/, locale);
    const refs = new Set([...episode.matchAll(/<li id="(ref-\d+)">/g)].map(match => match[1]));
    for (const match of episode.matchAll(/href="#(ref-\d+)"/g)) {
      assert.ok(refs.has(match[1]), `${locale} citation ${match[1]} resolves`);
    }
  }
});

test('French Episode 1.1 keeps the approved conclusion and caption corrections', () => {
  const episode = read('fr/science/who-invented-alcohol.html');
  const conclusion = episode.match(/<section aria-labelledby="conclusion-title">([\s\S]*?)<div class="history-next">/)[1];
  assert.equal((conclusion.match(/<p>/g) ?? []).length, 4);
  assert.match(conclusion, /n’est probablement pas une invention unique/);
  assert.match(conclusion, /festins collectifs sont bien mieux attestés que l’alcool lui-même/);
  assert.match(conclusion, /pourquoi recommencer à en boire, le partager/);
  assert.doesNotMatch(episode, /avant l’établissement de l’agriculture|av\. J\.-C\.\./);
  assert.match(episode, /récoltées à l’état sauvage ou cultivées/);
});

// These assertions follow the human-approved October editions, rather than
// requiring their independently phrased paragraphs to match September copy.
for (const [locale, count, thesis, social, deliberate, cultivation] of [
  ['de', 4, 'nicht auf eine einmalige Erfindung', 'Feste und gemeinsame Bauarbeit wesentlich besser belegt als Alkohol', 'Falls McGoverns Interpretation zutrifft', 'wild gesammelt oder gezielt angebaut'],
  ['es', 5, 'el alcohol no fuera una invención única', 'banquetes comunitarios están mucho mejor establecidos que el consumo de alcohol', 'Si McGovern tiene razón', 'se recolectó en estado silvestre o se cultivó'],
  ['it', 5, 'l’alcol non sia nato da una singola invenzione', 'banchetti collettivi sono documentati molto meglio dell’alcol', 'Secondo McGovern, intorno al 7000 a.C.', 'raccolti allo stato spontaneo oppure già coltivati'],
  ['pt', 4, 'não resultou de uma única invenção', 'documentam muito melhor os banquetes coletivos', 'Se McGovern estiver correto na sua interpretação dos resíduos', 'recolhidos em estado selvagem ou se já eram cultivados'],
  ['id', 4, 'bukan hasil satu penemuan', 'keberadaan jamuan komunal didukung lebih kuat daripada keberadaan alkohol', 'Jika penafsiran McGovern benar', 'serealia diperoleh dari tumbuhan liar yang dikumpulkan atau dari tanaman yang sengaja ditanam'],
  ['ja', 4, '一度だけ発明されたのではない可能性が高い', 'アルコールが提供されたかどうかは依然として不確か', 'マクガヴァンらの解釈が正しければ', '野生のものとして採集したのか、意図的に栽培したのかは判断できない'],
]) {
  test(`${locale} Episode 1.1 preserves approved uncertainty, cultivation and conclusion distinctions`, () => {
    const episode = read(`${locale}/science/who-invented-alcohol.html`);
    const conclusion = episode.match(/<section aria-labelledby="conclusion-title">([\s\S]*?)<div class="history-next">/)[1];
    assert.equal((conclusion.match(/<p>/g) ?? []).length, count);
    assert.ok(conclusion.includes(thesis));
    assert.ok(conclusion.includes(social));
    assert.ok(episode.includes(deliberate));
    assert.ok(episode.includes(cultivation));
    assert.doesNotMatch(episode, /&lt;!--|section:earliest-drinks|section:ingredients-preparations/);
    assert.ok(episode.includes('id="ref-14"'));
    assert.ok(episode.includes('id="ref-15"'));
  });
}

test('routes every English Science navigation item through the hub', () => {
  const failures = [];

  for (const path of englishHtmlFiles()) {
    const html = readFileSync(path, 'utf8');
    const navigation = html.match(/<nav class="nav">([\s\S]*?)<\/nav>/)?.[1];

    if (!navigation) continue;
    if (!/href="\/science\/" class="nav-link"[^>]*>Science<\/a>/.test(navigation)) {
      failures.push(relative(ROOT, path));
    }
  }

  assert.deepEqual(failures, []);
});

test('routes every localized Science navigation item through its hub', () => {
  const failures = [];

  for (const [locale, expected] of Object.entries(LOCALIZED_SCIENCE)) {
    const root = join(ROOT, locale);
    const files = allHtmlFiles(root);

    for (const path of files) {
      const html = readFileSync(path, 'utf8');
      const navigation = html.match(/<nav class="nav">([\s\S]*?)<\/nav>/)?.[1];

      if (!navigation) continue;
      const expectedLink = `href="/${locale}/science/" class="nav-link"`;
      if (!navigation.includes(expectedLink) || !navigation.includes(`>${expected.label}</a>`)) {
        failures.push(relative(ROOT, path));
      }
    }
  }

  assert.deepEqual(failures, []);
});

test('keeps the Japanese Why Mindrink and About labels distinct', () => {
  const homepage = read('ja/index.html');

  const footer = homepage.match(/<footer[\s\S]*?<\/footer>/)?.[0];
  assert.ok(footer);
  assert.match(footer, /href="\/ja\/#why-mindrink"(?: class="footer-link")?>私たちの考え方<\/a>/);
  assert.match(homepage, /href="\/ja\/about\.html" class="nav-link">Mindrinkについて<\/a>/);
});
