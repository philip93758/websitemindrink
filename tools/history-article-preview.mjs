// Shared in-memory rendering for unpublished History episodes.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EPISODE13_LOCALES } from '../scripts/history-episode13-config.js';
import { escapeHtml } from '../scripts/sync-history-episode12-content.js';
import { episode13Inline } from '../scripts/sync-history-episode13-content.js';
import { linkNextHistoryEpisode } from '../scripts/history-series-navigation.js';
import { historyPreviewRoot } from './history-preview-server.mjs';
import { historyPreviewLabels, renderHistoryPreview, updatePreviewSchema } from './history-rome-preview.mjs';

const greeceSlug = 'greece-wine-and-the-human-mind.html';

export function loadPreviewArticles(handoffDir, { episode, editions, referenceCount, parse, validate }) {
  const manifest = JSON.parse(readFileSync(join(handoffDir, 'manifest.json'), 'utf8'));
  validate?.(manifest);
  if (manifest.schema_version !== 1 || manifest.episode !== episode || manifest.reference_count_per_article !== referenceCount ||
      manifest.english_reference_language !== 'en' || !Array.isArray(manifest.articles) || manifest.articles.length !== 8) {
    throw new Error(`Expected the eight Episode ${episode} article pins`);
  }
  const pinned = Object.entries(editions).map(([locale, edition]) => {
    const article = manifest.articles.find(item => item.language === locale);
    if (!article || article.edition !== edition || article.locale !== (locale === 'pt' ? 'pt-PT' : locale) ||
        !/^[^\\/:]+\.md$/.test(article.file) || !/^[a-f0-9]{64}$/.test(article.sha256)) {
      throw new Error(`Unexpected Episode ${episode} manifest entry: ${locale}`);
    }
    const path = join(handoffDir, article.file);
    const bytes = readFileSync(path);
    if (createHash('sha256').update(bytes).digest('hex') !== article.sha256) throw new Error(`Source hash mismatch: ${path}`);
    return [locale, bytes];
  });
  return Object.fromEntries(pinned.map(([locale, bytes]) => [locale, parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes), locale)]));
}

export function jpegSize(bytes, key) {
  if (bytes[0] === 255 && bytes[1] === 216) {
    for (let i = 2; i + 10 < bytes.length;) {
      if (bytes[i++] !== 255) break;
      if (bytes[i] === 255) continue;
      const marker = bytes[i++];
      if (marker === 0xda || marker === 0xd9) break;
      const size = bytes.readUInt16BE(i);
      if (size < 2 || i + size > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2].includes(marker) && size >= 8) {
        return { width: bytes.readUInt16BE(i + 5), height: bytes.readUInt16BE(i + 3) };
      }
      i += size;
    }
  }
  throw new Error(`Expected a JPEG preview asset: ${key}`);
}

function contentHtml(article, locale, figureHtml) {
  const blockHtml = block => {
    if (block.type === 'figure') return figureHtml(block, locale);
    if (block.type === 'quote') return `<blockquote><p>${episode13Inline(block.text, locale)}</p></blockquote>`;
    const tag = block.type === 'heading' ? 'h3' : 'p';
    return `<${tag}>${episode13Inline(block.text, locale)}</${tag}>`;
  };
  const introHtml = article.intro.map(blockHtml).join('\n');
  const list = article.refs.map((ref, i) => `<li id="ref-${i + 1}">${episode13Inline(ref, locale, false)}</li>`).join('\n');
  const copy = article.sections.map(section => `<section><h2>${episode13Inline(section.heading, locale, false)}</h2>\n${section.blocks.map(blockHtml).join('\n')}\n</section>`).join('\n') +
    `\n<section class="history-references"><h2>${escapeHtml(article.referencesHeading)}</h2><ol>\n${list}\n</ol></section>`;
  for (const [, number] of (introHtml + copy).matchAll(/class="citation" href="#ref-(\d+)"/g)) {
    if (!article.refs[+number - 1]) throw new Error(`Unresolved citation: ${locale} [${number}]`);
  }
  return { introHtml, copy };
}

export function buildArticleOverlay({ drafts, episode, slug, previousSlug, previous, figureHtml, styles = '' }) {
  const pages = new Map();
  for (const [locale, article] of Object.entries(drafts)) {
    const prefix = locale === 'en' ? '/science/' : `/${locale}/science/`;
    const href = prefix + slug, previousHref = prefix + previousSlug;
    const read = path => readFileSync(join(historyPreviewRoot, path), 'utf8');
    const hub = read(prefix + 'index.html');
    const card = [...hub.matchAll(/<article class="science-episode-card"(?: data-status="forthcoming")?>[^]*?<\/article>/g)]
      .map(match => match[0]).find(card => /class="science-card-label">[^<]*?(1\.\d+)/.exec(card)?.[1] === episode);
    const description = card?.match(/<\/h3>\s*<p>([^<]+)<\/p>/)?.[1];
    if (!description) throw new Error(`Missing Season 1 episode ${episode} card: ${locale}`);
    const updatedCard = card.replace(/^<article [^>]+>/, '<article class="science-episode-card" data-status="preview">')
      .replace(/<h3>[^<]+<\/h3>/, () => `<h3>${escapeHtml(article.title)}</h3>`)
      .replace(/<span class="science-episode-status">[^<]+<\/span>|<a class="science-card-link" [^>]+>[^<]+<\/a>/, `<a class="science-card-link" href="${href}">${historyPreviewLabels[locale]}</a>`);
    const hubPreview = updatePreviewSchema(hub.replace(card, () => updatedCard), data => {
      if (data['@type'] === 'CollectionPage') {
        const url = 'https://mindrink.me' + href;
        data.hasPart = data.hasPart.filter(part => part.url !== url);
        data.hasPart.push({ '@type': 'Article', headline: article.title, url });
      }
      return data;
    });
    pages.set(prefix, hubPreview);
    pages.set(prefix + 'index.html', hubPreview);
    const previousPath = join(historyPreviewRoot, previousHref);
    pages.set(previousHref, linkNextHistoryEpisode(existsSync(previousPath) ? read(previousHref) : previous.pages.get(previousHref), {
      href, label: EPISODE13_LOCALES[locale].next, title: escapeHtml(article.title),
    }));
    pages.set(href, renderHistoryPreview(read(prefix + greeceSlug), {
      ...contentHtml(article, locale, figureHtml), title: article.title, description, slug, episode,
      previousHref, previousTitle: escapeHtml(previous.drafts[locale].title),
      styles: `${styles}
        .history-references li::marker { content: '[' counter(list-item) '] '; }`,
    }));
  }
  return pages;
}
