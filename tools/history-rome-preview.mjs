// In-memory preview overlay: never write draft copy into site pages or the sitemap.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { EPISODE13_LOCALES } from '../scripts/history-episode13-config.js';
import { escapeHtml } from '../scripts/sync-history-episode12-content.js';
import { episode13Inline } from '../scripts/sync-history-episode13-content.js';
import { linkNextHistoryEpisode } from '../scripts/history-series-navigation.js';
import { historyPreviewRoot as root, startHistoryPreview } from './history-preview-server.mjs';

const images = [
  { file: 'images/princeton-y1965-216-mosaic.jpg', accession: 'y1965-216', width: 1024, height: 1018, href: '/assets/history-rome-preview/mosaic.jpg' },
  { file: 'images/met-81.10.125-glass-cup.jpg', accession: '81.10.125', width: 3000, height: 4000, href: '/assets/history-rome-preview/cup.jpg' },
];
export const historyPreviewLabels = {
  en: 'Preview', fr: 'Aperçu', de: 'Vorschau', es: 'Vista previa',
  pt: 'Pré-visualização', it: 'Anteprima', ja: 'プレビュー', id: 'Pratinjau',
};
const greece = 'greece-wine-and-the-human-mind.html';
const rome = 'rome-and-the-wine-on-the-table.html';
const site = 'https://mindrink.me';

function extract(text, pattern) {
  const found = text.match(pattern);
  if (!found) throw new Error(`Expected structure missing: ${pattern}`);
  return found;
}

function replace(text, pattern, replacement) {
  extract(text, pattern);
  return text.replace(pattern, replacement);
}

export function parseRome(source, locale, figures = []) {
  const clean = source.replaceAll('\r\n', '\n').replace(/^<!-- section:(?:harvest|morning|guest) -->\s*$/gm, '').trim();
  const [, title] = extract(clean, /^# ([^\n]+)\n/);
  const parts = clean.slice(title.length + 2).trim().split(/^## /m);
  const paragraphs = text => text.trim().split(/\n\s*\n/).map(p => p.trim().replaceAll('\n', ' '));
  if (parts.length !== 5 || !parts[0] || /<!--|^### /m.test(clean)) {
    throw new Error(`Unexpected Rome article structure: ${locale}`);
  }
  const [opening, ...sections] = parts;
  const [harvest, morning, guest, sources] = sections.map(block => {
    const [, heading, body] = extract(block, /^([^\n]+)\n([\s\S]+)$/);
    return { heading, body };
  });
  const refs = sources.body.trim().split(/\n\s*/).filter(Boolean).map((line, i) => {
    const [, number, content] = extract(line, /^(\d+)\. (.+)$/);
    if (+number !== i + 1) throw new Error(`Unordered reference: ${locale}`);
    return content;
  });
  if (refs.length !== 10) throw new Error(`Expected ten references: ${locale}`);
  const intro = paragraphs(opening);
  const body = [harvest, morning, guest].map(({ heading, body }) => ({ heading, paragraphs: paragraphs(body) }));
  // Keep the supplied image position, caption and alt text together.
  for (const [i, figure] of figures.entries()) {
    const group = i === 0 ? intro : body[1].paragraphs;
    const pos = group.findIndex(line => line.startsWith('!['));
    if (i === 0 ? pos !== 0 : pos < 1 || pos + 2 >= group.length) {
      throw new Error('Unexpected Rome illustration placement: ' + locale);
    }
    const [, alt, sourceUrl] = extract(group[pos], /^!\[([^\]]+)\]\((.+)\)$/);
    const [, caption] = extract(group[pos + 1], /^\*(.+)\*$/);
    if (sourceUrl !== figure.source || !caption.includes(figure.accession)) throw new Error('Unexpected figure credit: ' + locale);
    group.splice(pos, 2, { figure, alt, caption });
  }
  if ([...intro, ...body.flatMap(section => section.paragraphs)].some(line => typeof line === 'string' && line.includes('!['))) {
    throw new Error('Unexpected Rome image: ' + locale);
  }
  const last = body.at(-1).paragraphs.slice(-2).join(' ');
  if (!last.includes('[10]')) throw new Error(`Closing reference missing: ${locale}`);
  return { title, intro, body, referencesHeading: sources.heading, refs };
}

export function loadRomePackage(handoffDir) {
  const read = file => readFileSync(join(handoffDir, file));
  const manifest = JSON.parse(read('manifest.json'));
  const records = JSON.parse(read('image-manifest.json')).images;
  if (manifest.schema_version !== 1 || manifest.episode !== '1.5' || manifest.handoff_date !== '2026-12-15' ||
      manifest.reference_count_per_article !== 10 || manifest.articles?.length !== 8 ||
      !manifest.english_and_images_human_approved || manifest.images?.length !== 2 || records?.length !== 2) {
    throw new Error('Expected the illustrated Episode 1.5 V16 package');
  }
  function verified(entry) {
    const bytes = read(entry.file);
    if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw new Error('Source hash mismatch: ' + entry.file);
    return bytes;
  }
  const assets = new Map();
  const figures = images.map(image => {
    const record = records.find(item => item.file === image.file);
    const pin = manifest.images.find(item => item.file === image.file);
    if (!pin || !record || record.accession !== image.accession ||
        ['sha256', 'accession', 'source', 'credit', 'bytes', 'collection', 'reuse'].some(key => !record[key] || pin[key] !== record[key])) {
      throw new Error('Image manifests disagree: ' + image.file);
    }
    const bytes = verified(record);
    if (bytes.length !== record.bytes) throw new Error('Image size mismatch: ' + image.file);
    assets.set(image.href, bytes);
    return { ...image, source: record.source };
  });
  const selected = Object.keys(historyPreviewLabels).map(locale => {
    const article = manifest.articles.find(item => item.locale === (locale === 'pt' ? 'pt-PT' : locale));
    const file = locale === 'en' ? 'rome.en.v16.md' : 'rome.' + locale + '.en-v16.md';
    if (article?.file !== file || (locale === 'en'
      ? article.status !== 'human_approved' || article.sha256 !== manifest.english_master_sha256
      : article.status !== 'reviewed_human_reference_signoff_pending')) {
      throw new Error('Unexpected Rome preview selection or review state: ' + file);
    }
    return [locale, verified(article)];
  });
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const drafts = Object.fromEntries(selected.map(([locale, bytes]) => [locale, parseRome(decoder.decode(bytes), locale, figures)]));
  return { drafts, assets };
}

export function updatePreviewSchema(html, transform) {
  return html.replace(/(<script type="application\/ld\+json">)\s*([^]*?)\s*(<\/script>)/g,
    (_, open, data, close) => `${open}\n${JSON.stringify(transform(JSON.parse(data)), null, 2).replaceAll('<', '\\u003c')}\n${close}`);
}

function renderRome(template, content, locale, description, prefix) {
  const { title, intro, body, referencesHeading, refs } = content;
  const inline = (text, citations = true) => episode13Inline(text, locale, citations);
  const paragraph = block => {
    if (typeof block === 'string') return `<p>${inline(block)}</p>`;
    const { figure: { width, height, href }, alt, caption } = block;
    const lead = href === images[0].href;
    return `<figure class="history-figure history-figure--${lead ? 'lead' : 'portrait'}">
      <img src="${href}" width="${width}" height="${height}" style="--history-image-ratio: ${width} / ${height}" alt="${escapeHtml(alt)}" loading="${lead ? 'eager' : 'lazy'}" decoding="async">
      <figcaption>${inline(caption, false)}</figcaption>
    </figure>`;
  };
  const section = ({ heading, paragraphs }) => `<section><h2>${inline(heading, false)}</h2>\n${paragraphs.map(paragraph).join('\n')}\n</section>`;
  const list = refs.map((item, i) => `<li id="ref-${i + 1}">${inline(item, false)}</li>`).join('\n');
  const copy = body.map(section).join('\n') + `\n<section class="history-references"><h2>${inline(referencesHeading, false)}</h2><ol>\n${list}\n</ol></section>`;
  const introHtml = intro.map(paragraph).join('\n');
  for (const [, number] of (introHtml + copy).matchAll(/class="citation" href="#ref-(\d+)"/g)) {
    if (!refs[+number - 1]) throw new Error(`Unresolved citation: ${locale} [${number}]`);
  }
  const [, prevTitle] = extract(template, /<h1 class="history-title">([^<]+)<\/h1>/);
  return renderHistoryPreview(template, {
    title, description, introHtml, copy, slug: rome, episode: '1.5', previousHref: prefix + greece, previousTitle: prevTitle,
  });
}

export function renderHistoryPreview(template, {
  title, description, introHtml, copy, slug, episode, previousHref, previousTitle, styles = '',
}) {
  const escapedTitle = escapeHtml(title);
  const escapedDescription = escapeHtml(description);
  let html = template.replaceAll(greece, slug).replaceAll('1.4', episode);
  html = replace(html, /<title>[^<]+<\/title>/, () => `<title>${escapedTitle} | Mindrink</title>`);
  html = html.replace('</head>', `<style>
    .citation-group { margin-left: 2px; color: #8f531f; font-size: .72em; font-weight: 700;
      line-height: 0; vertical-align: super; white-space: nowrap; }
    .citation-group .citation { margin-left: 0; font-size: inherit; vertical-align: baseline; }
    ${styles}
  </style>\n</head>`);
  html = replace(html, /(<h1 class="history-title">)[^<]+(<\/h1>)/, (_, open, close) => open + escapedTitle + close);
  html = html.replace(/(<meta (?:name|property)="(?:description|og:description|twitter:description)" content=")[^"]+/g, (_, open) => open + escapedDescription)
    .replace(/(<meta (?:name|property)="(?:og:title|twitter:title)" content=")[^"]+/g, (_, open) => open + escapedTitle)
    .replace('content="summary_large_image"', 'content="summary"');
  html = replace(html, /(<div class="history-standfirst">)[\s\S]*?(<\/div>)/, (_, open, close) => open + introHtml + close);
  html = replace(html, /(<div class="history-copy">)[\s\S]*?(<nav class="history-series-navigation")/, (_, open, nav) => open + copy + '\n' + nav);
  html = replace(html, /<a href="[^"]+" rel="prev"><span>([^<]+)<\/span><strong>[^<]+<\/strong><\/a>/,
    (_, label) => `<a href="${previousHref}" rel="prev"><span>${label}</span><strong>${previousTitle}</strong></a>`);
  return updatePreviewSchema(html, data => {
    if (data['@type'] === 'Article') return { ...data, headline: title, description };
    if (data['@type'] === 'BreadcrumbList') {
      data.itemListElement.at(-1).name = title;
    }
    return data;
  });
}

export function buildRomeOverlay(drafts) {
  const pages = new Map();
  const read = route => readFileSync(join(root, route.endsWith('/') ? route + 'index.html' : route), 'utf8');
  for (const [locale, draft] of Object.entries(drafts)) {
    const prefix = locale === 'en' ? '/science/' : `/${locale}/science/`;
    const greekPage = read(prefix + greece);
    const hub = read(prefix);
    const placeholders = [...hub.matchAll(/<article class="science-episode-card" data-status="forthcoming">[\s\S]*?<\/article>/g)];
    const card = placeholders.map(m => m[0]).find(s => /class="science-card-label">[^<]*\b1\.5\b/.test(s));
    if (!card) throw new Error(`Missing Season 1 Rome placeholder: ${locale}`);
    const [, description] = extract(card, /<\/h3>\s*<p>([^<]+)<\/p>/);
    // The existing card blurb is our preview description; decode its HTML entities for JSON-LD.
    const plainDescription = description.replace(/&(?:amp|quot|apos|lt|gt|#39);/g, entity =>
      ({ '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>', '&#39;': "'" })[entity]);
    const href = prefix + rome;
    const updatedCard = card.replace('data-status="forthcoming"', 'data-status="preview"')
      .replace(/<h3>[^<]+<\/h3>/, () => `<h3>${escapeHtml(draft.title)}</h3>`)
      .replace(/<span class="science-episode-status">[^<]+<\/span>/, `<a class="science-card-link" href="${href}">${historyPreviewLabels[locale]}</a>`);
    const hubPreview = updatePreviewSchema(hub.replace(card, () => updatedCard), data => {
      if (data['@type'] === 'CollectionPage') data.hasPart.push({ '@type': 'Article', headline: draft.title, url: site + href });
      return data;
    });
    pages.set(prefix, hubPreview);
    pages.set(prefix + 'index.html', hubPreview);
    pages.set(prefix + greece, linkNextHistoryEpisode(greekPage, {
      href, label: EPISODE13_LOCALES[locale].next, title: escapeHtml(draft.title),
    }));
    pages.set(href, renderRome(greekPage, draft, locale, plainDescription, prefix));
  }
  return pages;
}

export function startRomePreview(handoffDir, port = 38965) {
  const { drafts, assets } = loadRomePackage(handoffDir);
  return startHistoryPreview({ pages: buildRomeOverlay(drafts), assets, port, entry: '/science/' + rome, label: 'Rome preview' });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , handoffDir, port = '38965'] = process.argv;
  if (!handoffDir || !/^\d+$/.test(port)) throw new Error('Usage: node tools/history-rome-preview.mjs <private-episode-web-handoff-folder> [port]');
  startRomePreview(resolve(handoffDir), Number(port));
}
