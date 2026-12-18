import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { japanFigures, japanSlug } from '../tools/history-japan-preview.mjs';

const root = resolve(import.meta.dirname, '..');
const read = file => readFileSync(resolve(root, file), 'utf8');
const digest = data => createHash('sha256').update(data).digest('hex');
const route = lang => (lang === 'en' ? '/' : `/${lang}/`) + 'science/';
// Independently hashed from each source after removing section markers,
// trimming lines and joining nonempty lines with a blank line.
const hashes = {
  en: 'c1dd63af89f785a2e13e5691756f7723a01e880fa068d3103b7f7550afa6118c',
  fr: '7efb822b7ca83e3cd9e50ab4b06b1abe4ef6d51d8fe77de9217f77877b090c2a',
  de: '15115c6902b7989b5f2058666cc63d22375a85e256378ea4e1b20d33e0f490f7',
  es: '4b0c9f75e3e80ed7c092098dfb7cc6219067d1b4a091506e5e89d7eda74fda23',
  pt: 'c443d7593b6f060f28d76d5769489262c68133067be2d0932bc118a1648d1f96',
  it: '0bf8304e2b31082c964f8361038001d22239dd244242a5c8fedd82ec27427e7b',
  ja: 'f9394e0521966ef253002edad6f882b5edf93f55a5a6be310e96b55eebc160e9',
  id: 'b9639373031071be07cc4250bb186a3e38d3b2cc822faf3645062d922bcbf5c2',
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
      assert.ok(html.includes(`hreflang="${lang}" href="https://mindrink.me${href}"`));
    }
    assert.ok(html.includes(`href="${dir}greece-wine-and-the-human-mind.html" rel="prev"`));
    assert.ok(html.includes(`href="${dir}">`));
    assert.ok(hub.includes(`<h3>${title}</h3>`));
    assert.ok(hub.includes(`class="science-card-link" href="${dir}${japanSlug}"`));
  });
}
