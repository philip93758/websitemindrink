import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readSite } from '../tools/check-site-seo.js';

const html = readFileSync(new URL('../404.html', import.meta.url), 'utf8');

test('missing-page utility stays out of the sitemap and keeps the English fallback', () => {
  const site = readSite();
  assert.ok(site.pages.has('404.html'));
  assert.doesNotMatch(site.sitemap, /404\.html/);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="robots" content="noindex,follow">/);
  assert.doesNotMatch(html, /rel="canonical"/);
  assert.doesNotMatch(html, /hreflang=/);
  assert.doesNotMatch(html, /<footer\b/);
  assert.match(html, /<h1 id="missing-title">Page not found<\/h1>/);
  assert.match(html, /<title>Page not found \| Mindrink<\/title>/);
  assert.match(html, /This page is not on Mindrink\./);
  assert.match(html, /href="\/">Home<\/a>/);
  assert.match(html, /href="\/alcohol-unit-calculator\/">Alcohol unit calculator<\/a>/);
  for (const href of ['/', '/fr/', '/de/', '/es/', '/pt/', '/id/', '/it/', '/ja/']) {
    assert.match(html, new RegExp(`href="${href}"`));
  }
});

test('missing-page script maps language prefixes and keeps English for en-gb', () => {
  assert.match(html, /en: \{ heading: 'Page not found'/);
  assert.match(html, /fr: \{ heading: 'Page introuvable', copy: 'Cette page n’est pas sur Mindrink\.'/);
  assert.match(html, /de: \{ heading: 'Seite nicht gefunden', copy: 'Diese Seite gibt es auf Mindrink nicht\.'/);
  assert.match(html, /es: \{ heading: 'Página no encontrada', copy: 'Esta página no está en Mindrink\.'/);
  assert.match(html, /pt: \{ heading: 'Página não encontrada', copy: 'Esta página não está no Mindrink\.'/);
  assert.match(html, /id: \{ heading: 'Halaman tidak ditemukan', copy: 'Halaman ini tidak ada di Mindrink\.'/);
  assert.match(html, /it: \{ heading: 'Pagina non trovata', copy: 'Questa pagina non è su Mindrink\.'/);
  assert.match(html, /ja: \{ heading: 'ページが見つかりません', copy: 'このページはMindrinkにありません。'/);
  assert.match(html, /pages\[prefix\] \|\| pages\.en/);
  assert.match(html, /document\.documentElement\.lang = prefix === 'pt' \? 'pt-BR'/);
  assert.match(html, /document\.title = page\.heading \+ ' \| Mindrink'/);
});
