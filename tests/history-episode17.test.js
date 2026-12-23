import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { japanFigures, japanSlug } from '../scripts/history-episode17-config.js';

const root = resolve(import.meta.dirname, '..');
const read = file => readFileSync(resolve(root, file), 'utf8');
const digest = data => createHash('sha256').update(data).digest('hex');
const route = lang => (lang === 'en' ? '/' : `/${lang}/`) + 'science/';
// Normalized article text including localized source notes and original publication titles.
const hashes = {
  en: 'c1dd63af89f785a2e13e5691756f7723a01e880fa068d3103b7f7550afa6118c',
  fr: '6f8b681fec5dae8262193f6860bef4a3b7c7dedc14adc1d929862f3e6e82f6dc',
  de: 'a3b69aebc1d04fb5699983dbcbd0a5171f9b394d7e65714065ee806110bcabd8',
  es: '5ccef98dcb1c1293176a8a36a841dba227b0dc0a859fb50b1543cac38db2b6ce',
  pt: '6adf89e4f31740229c4ecf7f2db65bf19cd574bf7a790efbc7491dee0488c4d2',
  it: '8ece446f3adf3a9fee1e3ef77cb6b7b93de116a5db368c3fc9d9680c6c402c10',
  ja: '74f224b8e8af52e5a06012309357617743c3c830faa07a602d34e6c360a61cfd',
  id: '469997936277fe870e618b26c4eb84ec02f679ff13304732cbc452771c1aefe1',
};

function markdown(html) {
  const article = html.slice(html.indexOf('<h1 class="history-title">'), html.indexOf('<nav class="history-series-navigation'));
  const blocks = [];
  for (const [, tag, attributes, content] of article.matchAll(/<(h[123]|p|figure|blockquote|li)\b([^>]*)>([^]*?)<\/\1>/g)) {
    if (attributes.includes('history-meta')) continue;
    const inline = content
      .replace(/<span class="citation-group">([^]*?)<\/span>/g, '$1')
      .replace(/<a class="citation"[^>]+>(\[\d+\])<\/a>/g, '$1')
      .replace(/<a href="([^"]+)"[^>]*>([^]*?)<\/a>/g, '[$2]($1)')
      .replace(/<\/?em>/g, '*').replace(/<\/?strong>/g, '**')
      .replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
    if (tag.startsWith('h')) blocks.push('#'.repeat(Number(tag[1])) + ' ' + inline);
    else if (tag === 'figure') blocks.push('*' + inline.match(/<figcaption>([^]*?) <span class="history-image-credit">/)[1] + '*');
    else if (tag === 'blockquote') blocks.push('> ' + inline.match(/^<p>([^]*)<\/p>$/)[1]);
    else if (tag === 'li') blocks.push(`[${attributes.match(/id="ref-(\d+)"/)[1]}] ${inline}`);
    else blocks.push(inline);
  }
  return blocks.join('\n\n');
}

const assets = '/assets/science/history/episode-1-7/';
test('Japan ships all three selected source images without relying on preview assets', () => {
  for (const [key, { sha256 }] of Object.entries(japanFigures)) {
    assert.equal(digest(readFileSync(root + assets + key + '.jpg')), sha256);
  }
});

for (const [locale, hash] of Object.entries(hashes)) {
  test(`Episode 1.7 ${locale} preserves text, sources, figures, metadata and language links`, () => {
    const dir = route(locale);
    const html = read('.' + dir + japanSlug);
    const hub = read('.' + dir + 'index.html');
    const url = 'https://mindrink.me' + dir + japanSlug;
    const title = html.match(/<h1 class="history-title">([^<]+)<\/h1>/)[1];
    const text = markdown(html);
    assert.equal(digest(text), hash);
    assert.equal(text.match(/\]\(https?:\/\//g).length, 35);
    assert.equal(html.match(/<h3>/g).length, 9);
    assert.equal(html.match(/<blockquote>/g).length, 1);
    assert.equal(html.match(/<li id="ref-\d+">/g).length, 15);
    const markers = [...text.replace(/^\[\d+\] .*$/gm, '').matchAll(/\[(\d+)\]/g)];
    const links = [...html.matchAll(/<a class="citation" href="#ref-(\d+)"[^>]*>\[(\d+)\]<\/a>/g)];
    assert.deepEqual(links.map(link => link[1]), markers.map(marker => marker[1]));
    assert.equal(new Set(links.map(link => link[1])).size, 15);
    for (const [, id, number] of links) {
      assert.equal(id, number);
      assert.ok(html.includes(`<li id="ref-${id}">`));
    }
    const figures = [...html.matchAll(/<figure [^>]+data-illustration="([^"]+)">([^]*?)<\/figure>/g)];
    assert.deepEqual(figures.map(match => match[1]), Object.keys(japanFigures));
    for (const [, key, figure] of figures) {
      assert.ok(figure.includes(`src="${assets}${key}.jpg"`));
      assert.ok(figure.includes(`href="${japanFigures[key].record}"`));
      assert.match(figure, /alt="[^"]+"/);
      assert.match(figure, /<span class="history-image-credit">[^<]+<\/span>/);
    }
    assert.ok(html.includes('CC BY-SA 4.0'));
    assert.doesNotMatch(html, /noindex|episode-1-7-preview|\.md\b|<!-- section:|pipeline-output|APPROVAL_PENDING/);
    assert.ok(html.includes(`rel="canonical" href="${url}"`));
    assert.ok(html.includes(`<title>${title} | Mindrink</title>`));
    assert.ok(html.includes(`<meta property="og:title" content="${title}">`));
    assert.ok(html.includes(`<meta name="twitter:title" content="${title}">`));
    const schema = h => [...h.matchAll(/<script type="application\/ld\+json">([^]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
    const article = schema(html).find(s => s['@type'] === 'Article');
    assert.equal(article.headline, title);
    assert.equal(article.url, url);
    assert.equal(article.image, 'https://mindrink.me' + assets + 'senju.jpg');
    assert.equal(schema(hub).find(s => s['@type'] === 'CollectionPage').hasPart.filter(p => p.url === url && p.headline === title).length, 1);
    for (const lang of Object.keys(hashes)) {
      const href = route(lang) + japanSlug;
      assert.ok(html.includes(`href="${href}" class="language-option`));
      assert.ok(html.includes(`hreflang="${lang === 'pt' ? 'pt-BR' : lang}" href="https://mindrink.me${href}"`));
    }
    assert.ok(html.includes(`href="${dir}greece-wine-and-the-human-mind.html" rel="prev"`));
    assert.ok(html.includes(`href="${dir}">`));
    assert.ok(hub.includes(`<h3>${title}</h3>`));
    assert.ok(hub.includes(`class="science-card-link" href="${dir}${japanSlug}"`));
  });
}
