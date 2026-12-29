import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { americasFigures, americasFigureText, americasSlug } from '../scripts/history-episode18-config.js';

const root = resolve(import.meta.dirname, '..');
const read = file => readFileSync(resolve(root, file), 'utf8');
const digest = data => createHash('sha256').update(data).digest('hex');
const escapeHtml = value => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');
const route = lang => (lang === 'en' ? '/' : `/${lang}/`) + 'science/';
// Normalized article text including localized source notes and original publication titles.
const hashes = {
  en: '8051f97e15ed0b2ee0ef93f094638c8a606f4093948beeb0d3f904503d3d6315',
  fr: '1b75c1459eeb9e763a52edb349ad9143d36e640e329eee7e86f78bf10740ff43',
  de: 'c1c7d05f6a3844868756ed5c7778dc55b69558f2c7ac23a43d7600bc4c715fa9',
  es: '80a2ba0f9a03b5a522b1c3804c49c3bc37ec121520c965fa28edef02360effaf',
  pt: '55a57775c0812b8a4f888f32d33ccfbbd7e1728e19ff856020dadbc0767385b3',
  it: '9a77edefb3b615693295cb2765f672605255f08d98c4a50c60def032bf41b00d',
  ja: 'c4fe623f875192d2a717bf86fac551a84ea7b879542e2837ed679ddd4e040458',
  id: '3eb9c504366e9bed7001e2623038c38c7762b614ff87c1e60ef9ada99ba2c64c',
};

test('Episode 1.8 has complete localized alt text and crop disclosures', () => {
  assert.deepEqual(Object.keys(americasFigureText).sort(), Object.keys(hashes).sort());
  const expectedKeys = ['codex-wedding', 'met-hand', 'codex-pulque', 'cropPanel', 'cropVignette'].sort();
  for (const [locale, text] of Object.entries(americasFigureText)) {
    assert.deepEqual(Object.keys(text).sort(), expectedKeys, locale);
    for (const value of Object.values(text)) assert.ok(value.trim().length > 0, locale);
  }
});

function markdown(html) {
  const article = html.slice(html.indexOf('<h1 class="history-title">'), html.indexOf('<nav class="history-series-navigation'));
  const inline = content => content
    .replace(/<span class="citation-group">([^]*?)<\/span>/g, '$1')
    .replace(/<a class="citation"[^>]+>(\[\d+\])<\/a>/g, '$1')
    .replace(/<a href="([^"]+)"[^>]*>([^]*?)<\/a>/g, '[$2]($1)')
    .replace(/<\/?em>/g, '*').replace(/<\/?strong>/g, '**')
    .replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  const blocks = [];
  for (const [, tag, attributes, content] of article.matchAll(/<(h[123]|p|figure|blockquote|li|aside)\b([^>]*)>([^]*?)<\/\1>/g)) {
    if (attributes.includes('history-meta')) continue;
    if (tag === 'aside') {
      const inner = [...content.matchAll(/<p\b[^>]*>([^]*?)<\/p>/g)].map(m => inline(m[1]));
      blocks.push('---');
      blocks.push(...inner);
      blocks.push('---');
    } else if (tag.startsWith('h')) blocks.push('#'.repeat(Number(tag[1])) + ' ' + inline(content));
    else if (tag === 'figure') {
      const caption = content.match(/<figcaption>([\s\S]*?)(?: <span class="history-image-credit">[\s\S]*?<\/span>)?<\/figcaption>/);
      if (!caption) throw new Error('figure without figcaption');
      blocks.push('*' + inline(caption[1]) + '*');
    } else if (tag === 'blockquote') blocks.push('> ' + inline(content.match(/^<p>([^]*)<\/p>$/)[1]));
    else if (tag === 'li') blocks.push(`[${attributes.match(/id="ref-(\d+)"/)[1]}] ${inline(content)}`);
    else blocks.push(inline(content));
  }
  return blocks.join('\n\n');
}

const assets = '/assets/science/history/episode-1-8/';
const imagedFigures = Object.entries(americasFigures).filter(([, fig]) => fig.image);

test('Americas ships the three cleared source images and no Cholula image', () => {
  for (const [key, { file, sha256 }] of imagedFigures) {
    assert.equal(digest(readFileSync(root + assets + file)), sha256, key);
  }
  const files = readdirSync(root + assets).filter(f => f.endsWith('.jpg'));
  assert.deepEqual(files.sort(), imagedFigures.map(([, fig]) => fig.file).sort());
  assert.equal(americasFigures.cholula.image, null, 'Cholula image stays omitted while rights are unconfirmed');
});

for (const [locale, hash] of Object.entries(hashes)) {
  test(`Episode 1.8 ${locale} preserves text, sources, figures, inset, metadata and language links`, () => {
    const dir = route(locale);
    const html = read('.' + dir + americasSlug);
    const hub = read('.' + dir + 'index.html');
    const url = 'https://mindrink.me' + dir + americasSlug;
    const title = html.match(/<h1 class="history-title">([^<]+)<\/h1>/)[1];
    const text = markdown(html);
    assert.equal(digest(text), hash);
    assert.equal(text.match(/\]\(https?:\/\//g).length, 44);
    assert.equal(html.match(/<h3>/g).length, 9);
    assert.equal(html.match(/<blockquote>/g) === null, true);
    assert.equal(html.match(/<li id="ref-\d+">/g).length, 15);
    assert.equal(html.match(/<aside class="history-evidence-note"/g).length, 1, 'dating inset');
    assert.ok(html.includes('<span class="citation-group">'), 'grouped citations');
    const markers = [...text.replace(/^\[\d+\] .*$/gm, '').replace(/^---$/gm, '').matchAll(/\[(\d+)\]/g)];
    const links = [...html.matchAll(/<a class="citation" href="#ref-(\d+)"[^>]*>\[(\d+)\]<\/a>/g)];
    assert.deepEqual(links.map(link => link[1]), markers.map(marker => marker[1]));
    assert.equal(new Set(links.map(link => link[1])).size, 15);
    for (const [, id, number] of links) {
      assert.equal(id, number);
      assert.ok(html.includes(`<li id="ref-${id}">`));
    }
    const figures = [...html.matchAll(/<figure [^>]+data-illustration="([^"]+)">([^]*?)<\/figure>/g)];
    assert.deepEqual(figures.map(match => match[1]), Object.keys(americasFigures));
    const figureText = americasFigureText[locale];
    for (const [key, figure] of figures.map(m => [m[1], m[2]])) {
      const config = americasFigures[key];
      assert.ok(figure.includes(`href="${config.record}"`), key + ' record link');
      assert.match(figure, /<figcaption>/, key + ' caption');
      if (config.image) {
        assert.ok(figure.includes(`src="${assets}${config.file}"`), key + ' image');
        assert.ok(figure.includes(`alt="${escapeHtml(figureText[key])}"`), key + ' localized alt text');
      } else {
        assert.doesNotMatch(figure, /<img /, key + ' must not embed an image');
      }
      const crop = key === 'codex-wedding' ? figureText.cropPanel : key === 'codex-pulque' ? figureText.cropVignette : null;
      if (crop) assert.ok(figure.includes(`<span class="history-image-credit">${escapeHtml(crop)}</span>`), key + ' localized crop disclosure');
      else assert.doesNotMatch(figure, /history-image-credit/, key + ' has no crop disclosure');
    }
    const socialAlt = escapeHtml(figureText['codex-wedding']);
    assert.ok(html.includes(`<meta property="og:image:alt" content="${socialAlt}">`), 'Open Graph alt text');
    assert.ok(html.includes(`<meta name="twitter:image:alt" content="${socialAlt}">`), 'Twitter alt text');
    assert.equal((html.match(/<span class="history-image-credit">/g) || []).length, 2, 'two crop disclosures');
    assert.ok(html.includes('CC BY 4.0'), 'Bodleian licence');
    assert.ok(html.includes('1979.206.1096'), 'Met object credit');
    assert.doesNotMatch(html, /noindex|episode-1-8-preview|\.md\b|<!-- section:|pipeline-output|APPROVAL_PENDING/);
    assert.ok(html.includes(`rel="canonical" href="${url}"`));
    assert.ok(html.includes(`<title>${title} | Mindrink</title>`));
    assert.ok(html.includes(`<meta property="og:title" content="${title}">`));
    assert.ok(html.includes(`<meta name="twitter:title" content="${title}">`));
    const schema = h => [...h.matchAll(/<script type="application\/ld\+json">([^]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
    const article = schema(html).find(s => s['@type'] === 'Article');
    assert.equal(article.headline, title);
    assert.equal(article.url, url);
    assert.equal(article.image, 'https://mindrink.me' + assets + 'codex-wedding-61r.jpg');
    assert.equal(schema(hub).find(s => s['@type'] === 'CollectionPage').hasPart.filter(p => p.url === url && p.headline === title).length, 1);
    for (const lang of Object.keys(hashes)) {
      const href = route(lang) + americasSlug;
      assert.ok(html.includes(`href="${href}" class="language-option`), lang + ' language option');
      assert.ok(html.includes(`hreflang="${lang === 'pt' ? 'pt-BR' : lang}" href="https://mindrink.me${href}"`), lang + ' hreflang');
    }
    assert.ok(html.includes(`href="${dir}japan-and-the-shared-cup.html" rel="prev"`), 'prev link to Episode 1.7');
    assert.ok(html.includes(`href="${dir}">`), 'hub link');
    assert.ok(hub.includes(`<h3>${title}</h3>`), 'hub card title');
    assert.ok(hub.includes(`class="science-card-link" href="${dir}${americasSlug}"`), 'hub card link');
    const card = [...hub.matchAll(/<article class="science-episode-card">[\s\S]*?<\/article>/g)].map(m => m[0]).find(c => c.includes(americasSlug));
    assert.ok(card, 'hub card present');
    assert.doesNotMatch(card, /data-status="forthcoming"|science-episode-status/);
  });
}

test('Episode 1.7 pages link forward to Episode 1.8 in every language', () => {
  for (const locale of Object.keys(hashes)) {
    const dir = route(locale);
    const japan = read('.' + dir + 'japan-and-the-shared-cup.html');
    const americas = read('.' + dir + americasSlug);
    const title = americas.match(/<h1 class="history-title">([^<]+)<\/h1>/)[1];
    assert.ok(
      japan.includes(`href="${dir}${americasSlug}" rel="next"`),
      locale + ' next link',
    );
    assert.ok(japan.includes(`<strong>${title}</strong>`), locale + ' next link title');
    assert.ok(japan.includes('history-series-navigation--with-next'), locale + ' with-next layout');
  }
});
