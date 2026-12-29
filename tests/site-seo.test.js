import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { auditSite, readSite, LOCALES, ORIGIN, PUBLIC_DIRECTORIES, PUBLIC_ROOT_FILES, OMITTED_SCRIPTS, UTILITY_PAGES } from '../tools/check-site-seo.js';

const route = locale => `${ORIGIN}/${locale === 'en' ? '' : `${locale}/`}guide.html`;
const path = locale => `${locale === 'en' ? '' : `${locale}/`}guide.html`;
const htmlLang = locale => locale === 'pt' ? 'pt-BR' : locale;
const hreflang = locale => locale === 'pt' ? 'pt-BR' : locale;
const alternateTags = (tag = 'link') => [...LOCALES, 'x-default'].map(locale =>
  `<${tag} href='${route(locale === 'x-default' ? 'en' : locale)}' hreflang='${locale === 'x-default' ? 'x-default' : hreflang(locale)}' rel='alternate'/>`).join('\n');
const xmlBlock = locale => `<url><loc>${route(locale)}</loc>${alternateTags('xhtml:link')}</url>`;
function fixture() {
  const pages = new Map(LOCALES.map(locale => [path(locale), `<!doctype html><html lang="${htmlLang(locale)}"><head>
    <title>Guide ${locale}</title><meta content='A useful description' name='description'>
    <link href='${route(locale)}' rel='canonical'>${alternateTags()}
    </head><body><h1>Guide</h1><p id='résumé'>Summary</p><a href='#r%C3%A9sum%C3%A9'>Jump</a>
    <a href='${route('en')}?source=guide&amp;lang=${locale}#r%C3%A9sum%C3%A9'>English</a>
    <a href='/assets/guide.pdf'>Download</a><a href='mailto:hello@example.com'>Contact</a>
    <a href='https://example.com/unavailable'>External: deliberately not fetched</a></body></html>`]));
  return { pages, files: new Set([...pages.keys(), 'assets/guide.pdf']), sitemap: `<urlset>${LOCALES.map(xmlBlock).join('')}</urlset>` };
}
const change = (site, from, to, locale = 'en') => site.pages.set(path(locale), site.pages.get(path(locale)).replace(from, to));
const has = (site, code) => assert.ok(auditSite(site).errors.some(error => error.code === code), `Expected ${code}`);

test('valid multilingual pages accept reordered attributes, encoded fragments, queries and public downloads', () => {
  const result = auditSite(fixture());
  assert.deepEqual(result.errors, []);
  assert.equal(result.pageCount, 8);
  assert.equal(result.linkCount, 24);
  assert.equal(result.fragmentCount, 16);
});

test('comments and raw script/style content cannot masquerade as metadata, links or IDs', () => {
  const site = fixture();
  change(site, '<head>', `<head><!-- <title>Fake</title><a href='/broken.html'> -->
    <script>const html = '<title>Fake</title><a href="/broken.html">';</script>
    <style>.sample::after { content: '<a href="/broken.html">'; }</style>`);
  assert.deepEqual(auditSite(site).errors, []);
  change(site, "<p id='résumé'>Summary</p>", "<!-- <p id='résumé'>Summary</p> -->");
  has(site, 'link-fragment');
});

for (const [name, from, to, code] of [
  ['missing title', '<title>Guide en</title>', '', 'metadata-title'],
  ['empty title', 'Guide en</title>', ' </title>', 'metadata-title'],
  ['duplicate title', '<title>Guide en</title>', '<title>One</title><title>Two</title>', 'metadata-title'],
  ['missing description', "<meta content='A useful description' name='description'>", '', 'metadata-description'],
  ['empty description', "content='A useful description'", "content=''", 'metadata-description'],
  ['duplicate description', "name='description'>", "name='description'><meta name='description' content='Duplicate'>", 'metadata-description'],
  ['missing H1', '<h1>Guide</h1>', '', 'metadata-h1'],
  ['empty H1', '<h1>Guide</h1>', '<h1> &nbsp; </h1>', 'metadata-h1'],
  ['duplicate H1', '<h1>Guide</h1>', '<h1>One</h1><h1>Two</h1>', 'metadata-h1'],
  ['missing canonical', `href='${route('en')}' rel='canonical'`, "rel='alternate'", 'canonical'],
  ['duplicate canonical', '</head>', `<link href='${route('en')}' rel='canonical'></head>`, 'canonical'],
  ['wrong canonical', `href='${route('en')}' rel='canonical'`, `href='${route('de')}' rel='canonical'`, 'canonical'],
  ['wrong document language', '<html lang="en">', '<html lang="fr">', 'html-lang'],
  ['noindex', '<head>', '<head><meta name="robots" content="noindex,follow">', 'noindex'],
  ['base changes URL resolution', '<head>', '<head><base href="/other/">', 'base-url'],
  ['wrong social URL', '<head>', '<head><meta property="og:url" content="https://mindrink.me/wrong.html">', 'social-url'],
]) {
  test(`SEO gate rejects ${name}`, () => { const site = fixture(); change(site, from, to); has(site, code); });
}

test('duplicate canonicals are reported independently of route mismatch', () => {
  const site = fixture();
  change(site, `href='${route('de')}' rel='canonical'`, `href='${route('en')}' rel='canonical'`, 'de');
  has(site, 'canonical-duplicate');
});

test('language alternatives require all locales, valid targets, correct languages and return links', () => {
  const site = fixture();
  change(site, `href='${route('fr')}' hreflang='fr'`, "href='https://mindrink.me/missing.html' hreflang='fr'");
  has(site, 'hreflang-target');
  const wrongLanguage = fixture();
  change(wrongLanguage, `href='${route('fr')}' hreflang='fr'`, `href='${route('de')}' hreflang='fr'`);
  has(wrongLanguage, 'hreflang-language');
  const missingReturn = fixture();
  change(missingReturn, `href='${route('en')}' hreflang='en'`, `href='${route('fr')}' hreflang='en'`, 'fr');
  has(missingReturn, 'hreflang-reciprocal');
  has(missingReturn, 'hreflang-cluster');
  const missing = fixture();
  change(missing, `hreflang='ja'`, '');
  has(missing, 'hreflang-target');
});

test('duplicate and unsupported hreflang plus incorrect x-default fail', () => {
  const duplicate = fixture(); change(duplicate, '</head>', `<link rel='alternate' hreflang='en' href='${route('en')}'></head>`); has(duplicate, 'hreflang-duplicate');
  const unsupported = fixture(); change(unsupported, "hreflang='fr'", "hreflang='xx'"); has(unsupported, 'hreflang-locale');
  const wrongDefault = fixture(); change(wrongDefault, `href='${route('en')}' hreflang='x-default'`, `href='${route('fr')}' hreflang='x-default'`); has(wrongDefault, 'hreflang-default');
});

test('English and German footers link to their own Around the web page after About', () => {
  const { pages } = readSite();
  for (const [file, html] of pages) {
    if (UTILITY_PAGES.has(file)) continue;
    const footer = html.match(/<footer\b[\s\S]*?<\/footer>/i)?.[0] ?? '';
    const links = [...footer.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
    const prefix = file.startsWith('de/') ? '/de/' : /<html lang="en(?:-GB)?"/i.test(html) ? '/' : null;
    const mentions = links.filter(href => href.endsWith('/around-the-web/'));
    assert.deepEqual(mentions, prefix ? [prefix + 'around-the-web/'] : [], file);
    if (prefix) assert.equal(links[links.indexOf(mentions[0]) - 1], prefix + 'about.html', file);
  }
});

test('Around the web editions share the same listings, attribution and language choices', () => {
  const { pages } = readSite();
  const routes = ['/around-the-web/', '/de/around-the-web/'];
  const badgeEntry = 'https://apptierlist.com/apps/mindrink-alcohol-tracker-6756892721/';
  const entries = [
    'https://www.winealchemy.co.uk/responsible-drinking/',
    'https://www.gesund-informiert.at/gesundheitsthemen/alkohol/',
    'https://www.helpfully.de/dry-january-bier-pause-alkoholfreier-monat-pdf/',
    'https://fragfitty.de/artikel/alkohol-tracker-apps-dry-january-training',
    'https://hoffnungsanker.com/mediathek?tab=apps',
    'https://iapp4me.com/apps/mindrink',
    'https://appinquirer.com/apps/mindrink',
    badgeEntry,
    'https://bestmentalhealthapps.com/apps/mindrink/',
    'https://besttherapyapps.com/alcohol-recovery/mindrink',
  ];
  const namesByRoute = [];
  for (const route of routes) {
    const html = pages.get(route.slice(1) + 'index.html');
    const options = [...html.matchAll(/<a href="([^"]+)"[^>]*class="language-option[^>]*>/g)];
    assert.deepEqual(options.map(match => match[1]), routes);
    assert.deepEqual(options.filter(match => match[0].includes('aria-current="page"')).map(match => match[1]), [route]);
    const listings = [...html.matchAll(/<h3><a href="([^"]+)"([^>]*)>([^<]+)<\/a><\/h3>/g)];
    assert.equal(listings[0][3], 'Wine Alchemy');
    assert.equal(new Set(listings.map(match => match[3])).size, entries.length);
    assert.deepEqual(listings.map(match => match[1]), entries);
    const resources = html.match(/<section aria-labelledby="resources">([\s\S]*?)<\/section>/)[1];
    const directories = html.match(/<section aria-labelledby="directories">([\s\S]*?)<\/section>/)[1];
    assert.equal([...resources.matchAll(/<h3><a href=/g)].length, 7);
    assert.equal([...directories.matchAll(/<h3><a href=/g)].length, 3);
    for (const [, , attributes] of listings.slice(0, -1)) assert.equal(attributes, '');
    assert.match(listings.at(-1)[2], /target="_blank" rel="nofollow noopener"/);
    assert.equal([...html.matchAll(/apptierlist\.com\/badge\//g)].length, 1);
    assert.ok(html.includes('href="' + badgeEntry + '?from=badge"><img src="https://apptierlist.com/badge/'));
    namesByRoute.push(listings.map(match => match[3]));
  }
  assert.deepEqual(namesByRoute[0], namesByRoute[1]);
});

test('German help needs no alternates but unrelated routes still do', () => {
  const supportPage = (url, alternates = '') => `<!DOCTYPE html><html lang="de"><head>
    <title>Hilfe finden</title><meta name="description" content="Information about support">
    <link rel="canonical" href="${url}">${alternates}
    </head><body><h1>Hilfe finden</h1></body></html>`;
  const help = fixture();
  const helpUrl = ORIGIN + '/de/hilfe/';
  help.pages.set('de/hilfe/index.html', supportPage(helpUrl));
  help.files.add('de/hilfe/index.html');
  help.sitemap = help.sitemap.replace('</urlset>', `<url><loc>${helpUrl}</loc></url></urlset>`);
  assert.deepEqual(auditSite(help).errors, []);

  help.pages.set('de/hilfe/index.html', supportPage(helpUrl, `<link rel="alternate" hreflang="en" href="${route('en')}">`));
  has(help, 'hreflang-locale');

  const other = fixture();
  other.pages.set('de/another/index.html', supportPage(ORIGIN + '/de/another/'));
  other.files.add('de/another/index.html');
  has(other, 'hreflang-target');
});

test('German pages link to the help page and distinguish local from online support', () => {
  const { pages } = readSite();
  const discover = pages.get('de/discover/index.html');
  assert.match(discover, /<a class="discover-try-card" href="\/de\/hilfe\/">/);
  for (const [file, html] of pages) {
    if (UTILITY_PAGES.has(file)) continue;
    const footer = html.match(/<footer\b[\s\S]*?<\/footer>/i)?.[0] ?? '';
    const helpLinks = footer.match(/href="\/de\/hilfe\/"/g) ?? [];
    assert.equal(helpLinks.length, file.startsWith('de/') ? 1 : 0, file);
  }
  const help = pages.get('de/hilfe/index.html');
  const groups = [...help.matchAll(/<section class="answer-block" aria-labelledby="([^"]+)">([\s\S]*?)<\/section>/g)];
  assert.deepEqual(groups.map(([, id, html]) => [id, [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1])]), [
    ['hilfe-vor-ort', ['https://hoffnungsanker.com/finder', 'https://www.dhs.de/service/suchthilfeverzeichnis']],
    ['online-beratung', ['https://www.suchtberatung.digital/']],
  ]);
});

test('DrinkControl guide is linked from the comparison and backup FAQ in every locale', () => {
  const { pages } = readSite();
  for (const locale of LOCALES) {
    const prefix = locale === 'en' ? '' : `${locale}/`;
    const page = `${prefix}import-drinkcontrol-to-mindrink.html`;
    const href = `href="/${page}"`;
    assert.ok(pages.has(page), page);
    for (const source of ['blog/best-alcohol-tracking-apps.html', 'faq.html']) {
      const html = pages.get(prefix + source);
      assert.equal(html.split(href).length, 2, `${prefix}${source} should link once to ${page}`);
    }
  }
});

test('internal links must target published files, not just an existing private file', () => {
  const site = fixture();
  change(site, '</body>', `<a href='/docs/private.html'>Not published</a><a href='missing.html'>Relative broken link</a></body>`);
  has(site, 'link-target');
  const badOrigin = fixture(); change(badOrigin, "href='/assets/guide.pdf'", "href='http://mindrink.me/assets/guide.pdf'"); has(badOrigin, 'link-origin');
});

test('cross-page missing fragments and invalid percent encoding fail without crashing', () => {
  const missing = fixture(); change(missing, "href='#r%C3%A9sum%C3%A9'", "href='fr/guide.html#absent'"); has(missing, 'link-fragment');
  const encoded = fixture(); change(encoded, "href='#r%C3%A9sum%C3%A9'", "href='#%ZZ'"); has(encoded, 'link-fragment');
  const badPath = fixture(); change(badPath, "href='/assets/guide.pdf'", "href='/assets/%ZZ.pdf'"); has(badPath, 'link-url');
});

test('quoted greater-than, legacy named anchors and browser text fragments are supported', () => {
  const site = fixture();
  change(site, '</body>', `<a name='old'></a><a title='2 > 1' href='#old'>Old</a><a href='#:~:text=Summary'>Text</a></body>`);
  assert.deepEqual(auditSite(site).errors, []);
});

test('sitemap must exactly cover published canonicals once with matching alternates', () => {
  const missing = fixture(); missing.sitemap = missing.sitemap.replace(xmlBlock('fr'), ''); has(missing, 'sitemap-missing');
  const duplicate = fixture(); duplicate.sitemap = duplicate.sitemap.replace('</urlset>', `${xmlBlock('en')}</urlset>`); has(duplicate, 'sitemap-duplicate');
  const extra = fixture(); extra.sitemap = extra.sitemap.replace('</urlset>', '<url><loc>https://mindrink.me/absent.html</loc></url></urlset>'); has(extra, 'sitemap-target');
  const alternates = fixture(); alternates.sitemap = alternates.sitemap.replace("hreflang='fr'", "hreflang='xx'"); has(alternates, 'sitemap-alternates');
  const malformed = fixture(); malformed.sitemap = '<urlset><url>'; has(malformed, 'sitemap-format');
  const unclosed = fixture(); unclosed.sitemap = unclosed.sitemap.replace('</urlset>', ''); has(unclosed, 'sitemap-format');
});

test('CLI exits unsuccessfully on audit errors and rejects unsupported arguments', () => {
  const moduleUrl = new URL('../tools/check-site-seo.js', import.meta.url);
  const failure = spawnSync(process.execPath, ['--input-type=module', '-e',
    `import { main } from ${JSON.stringify(moduleUrl.href)}; main([], {pages: new Map(), sitemap: '<urlset/>'});`], { encoding: 'utf8' });
  assert.equal(failure.error, undefined);
  assert.equal(failure.status, 1);
  assert.match(failure.stderr, /SEO check failed/);
  assert.match(failure.stderr, /empty-site/);
  const invalidArgument = spawnSync(process.execPath, [fileURLToPath(moduleUrl), '--skip-errors'], { encoding: 'utf8' });
  assert.equal(invalidArgument.status, 1);
  assert.match(invalidArgument.stderr, /Usage:/);
});

test('CLI exits successfully for the published source inventory', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../tools/check-site-seo.js', import.meta.url))], { encoding: 'utf8' });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /SEO check passed: \d+ pages/);
});

test('all current public website pages pass the same offline SEO gate', () => {
  const result = auditSite(readSite());
  assert.ok(result.pageCount > 0);
  assert.deepEqual(result.errors, [], result.errors.map(error => `${error.file} [${error.code}] ${error.message}`).join('\n'));
});

test('checker inventory and build gate stay aligned with the production workflow', () => {
  const workflow = readFileSync(new URL('../.github/workflows/deploy-pages.yml', import.meta.url), 'utf8');
  assert.deepEqual(workflow.match(/cp -R ([^\n]+) _site\//)[1].trim().split(/\s+/).sort(), [...PUBLIC_DIRECTORIES].sort());
  assert.deepEqual(workflow.match(/cp \.\/\*\.html ([^\n]+) _site\//)[1].trim().split(/\s+/).sort(), [...PUBLIC_ROOT_FILES].sort());
  const preview = readFileSync(new URL('../tools/preview-site.py', import.meta.url), 'utf8');
  const previewBlock = preview.match(/PUBLIC_DIRECTORIES = \{([\s\S]*?)\}/)[1];
  const previewDirectories = [...previewBlock.matchAll(/"([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(previewDirectories.sort(), [...PUBLIC_DIRECTORIES].sort());
  assert.deepEqual([...workflow.matchAll(/rm -f _site\/(\S+)/g)].map(match => match[1]).sort(), [...OMITTED_SCRIPTS].sort());
  assert.ok(!PUBLIC_DIRECTORIES.includes('tools'));
  assert.match(workflow, /npm run build/);
  assert.match(workflow, /needs: build/);
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(pkg.scripts.build.split(/\s*&&\s*/).includes('npm run seo:check'));
  assert.equal(pkg.scripts['seo:check'], 'node tools/check-site-seo.js');
});
