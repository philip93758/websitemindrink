import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { EPISODE12_ASSETS, EPISODE12_IMAGES, EPISODE12_LOCALES, EPISODE12_SLUG, EPISODE12_SOURCE, EPISODE12_STYLES, editionPrefix, episode12Figures, imageVariant, imageWidths } from './history-episode12-config.js';
import { applyScienceSearchMetadata } from './science-search-metadata.js';
import { historyNavigation } from '../tools/history-navigation.mjs';
import { retainNextHistoryEpisode } from './history-series-navigation.js';

const ROOT = resolve(import.meta.dirname, '..');
const ORIGIN = 'https://mindrink.me';
const read = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
const refreshStyles = html => html.includes('history-series-navigation--with-next') ? html : html.replace(/href="\/styles\.css(?:\?[^\"]*)?"/g, `href="/styles.css?v=${EPISODE12_STYLES}"`);
export const escapeHtml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function parseEpisode12Options(args) {
  const [directory, ...flags] = args;
  if (!directory || directory.startsWith('--')) {
    throw new Error('Usage: node scripts/sync-history-episode12-content.js <source-directory> [--approved] [--check] [--locale fr]');
  }
  const options = { sourceDirectory: resolve(directory), approved: false, check: false };
  for (let index = 0; index < flags.length; index += 1) {
    const flag = flags[index];
    if (flag === '--approved') options.approved = true;
    else if (flag === '--check') options.check = true;
    else if (flag === '--locale') {
      const locale = flags[++index];
      if (!EPISODE12_LOCALES[locale] || options.locales) throw new Error('--locale requires one supported language code.');
      options.locales = [locale];
    } else throw new Error(`Unknown argument: ${flag}`);
  }
  return options;
}

export function sourceFileForEpisode12(directory, locale, approved = false) {
  if (!EPISODE12_LOCALES[locale]) throw new Error(`Unknown Episode 1.2 locale: ${locale}`);
  const canonical = `${EPISODE12_SOURCE}${locale === 'en' ? '' : '.' + locale}.md`;
  if (!approved) return join(directory, canonical);
  // Only use the explicitly selected directory; ambiguous approvals need review,
  // not an automatic choice of the newest-looking filename.
  const stem = EPISODE12_SOURCE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const revised = new RegExp(`^${stem}\\.${locale}\\.pipeline-output-\\d{4}-\\d{2}-\\d{2}(?:-v\\d+)?\\.md$`);
  const candidates = readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && (entry.name === canonical || revised.test(entry.name)))
    .map(entry => entry.name);
  if (candidates.length !== 1) {
    throw new Error(`Expected exactly one approved ${locale} source; found ${candidates.length}: ${candidates.join(', ')}`);
  }
  return join(directory, candidates[0]);
}

function inline(markdown, locale, citations = true) {
  const links = [];
  let text = markdown.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_match, label, url) => {
    links.push(`<a href="${escapeHtml(url)}" rel="noopener noreferrer">${escapeHtml(label)}</a>`);
    return `LINKTOKEN${links.length - 1}ENDTOKEN`;
  });
  text = escapeHtml(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>');
  if (citations) text = text.replace(/\[(\d+)\]/g, `<a class="citation" href="#ref-$1" aria-label="${EPISODE12_LOCALES[locale].reference} $1">[$1]</a>`);
  return text.replace(/LINKTOKEN(\d+)ENDTOKEN/g, (_match, index) => links[index]);
}

function figureHtml(block, locale, key) {
  const image = EPISODE12_IMAGES[key];
  if (!image) throw new Error(`Unknown illustration: ${key}`);
  const match = block.match(/^!\[([^\]]+)\]\((?:\.\.\/)?_assets\/selected\/([^\s)]+)\)\n\n\*([\s\S]+?)\*\n\n([\s\S]+)$/);
  if (!match || match[2] !== image.file) throw new Error(`Review illustration structure: ${locale}/${key}`);
  const [, alt, , caption, credit] = match;
  const widths = imageWidths(image);
  const portrait = image.height > image.width;
  const classes = ['history-figure', portrait && 'history-figure--portrait', key === 'ur-ziggurat' && 'history-figure--lead'].filter(Boolean).join(' ');
  const sizes = portrait
    ? '(max-width: 480px) 62vw, (max-width: 767px) 320px, 570px'
    : '(max-width: 480px) 72vw, (max-width: 767px) 480px, (max-width: 900px) calc(100vw - 40px), 840px';
  const srcset = widths.map(width => `/${EPISODE12_ASSETS}/${imageVariant(image, width)} ${width}w`).join(', ');
  return `<figure class="${classes}" data-illustration="${key}">
    <img src="/${EPISODE12_ASSETS}/${imageVariant(image, widths[1])}" srcset="${srcset}" sizes="${sizes}" alt="${escapeHtml(alt)}" width="${image.width}" height="${image.height}" style="--history-image-ratio: ${image.width} / ${image.height}" ${key === 'ur-ziggurat' ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'} decoding="async">
    <figcaption>${inline(caption.replace(/\n/g, ' '), locale, false)} <span class="history-image-credit">${inline(credit.replace(/\n/g, ' '), locale, false)}</span></figcaption>
</figure>`;
}

function comparisonHtml(block, locale) {
  const [heading, table] = block.trim().split(/\n\s*\n/);
  if (!heading?.startsWith('### ') || !table) throw new Error(`Invalid comparison: ${locale}`);
  const rows = table.split('\n').map(row => row.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim()));
  if (rows.length !== 6 || rows.some(row => row.length !== 3) || !rows[1].every(cell => /^:?-+:?$/.test(cell))) {
    throw new Error(`Expected three columns and four source types: ${locale}`);
  }
  const headers = rows[0];
  return `<div class="history-source-comparison">
    <h3 id="reading-sources-title">${inline(heading.slice(4), locale, false)}</h3>
    <table class="history-source-table" aria-labelledby="reading-sources-title" role="table">
        <thead role="rowgroup"><tr role="row">${headers.map((cell, i) => `<th id="source-col-${i}" scope="col" role="columnheader">${inline(cell, locale, false)}</th>`).join('')}</tr></thead>
        <tbody role="rowgroup">
${rows.slice(2).map((row, i) => `            <tr role="row"><th id="source-row-${i}" scope="row" role="rowheader">${inline(row[0], locale)}</th>${row.slice(1).map((cell, j) => `<td role="cell" headers="source-row-${i} source-col-${j + 1}"><span class="history-source-label" aria-hidden="true">${inline(headers[j + 1], locale, false)}</span>${inline(cell, locale)}</td>`).join('')}</tr>`).join('\n')}
        </tbody>
    </table>
</div>`;
}

export function parseEpisode12(markdown, locale) {
  if (!EPISODE12_LOCALES[locale]) throw new Error(`Unknown Episode 1.2 locale: ${locale}`);
  let source = markdown.replaceAll('\r\n', '\n').trim();
  const markerIds = [...source.matchAll(/^<!-- section:([\w-]+) -->[ \t]*$/gm)].map(match => match[1]);
  if (markerIds.length) {
    const expectedMarkers = ['beer-accounts', 'reconstructing-beer', 'drinking-society'];
    const headingMarkers = source.split(/^## [^\n]+\n/gm).slice(1)
      .map(block => block.trimStart().match(/^<!-- section:([\w-]+) -->[ \t]*(?:\n|$)/)?.[1] ?? null);
    if (JSON.stringify(markerIds) !== JSON.stringify(expectedMarkers) || JSON.stringify(headingMarkers) !== JSON.stringify([...expectedMarkers, null])) {
      throw new Error(`Unexpected editorial section markers: ${locale}`);
    }
    source = source.replace(/^<!-- section:[\w-]+ -->[ \t]*$/gm, '');
  }
  const title = source.match(/^# ([^\n]+)\n/)?.[1];
  if (!title) throw new Error(`Missing title: ${locale}`);
  source = source.replace(/^# [^\n]+\n+/, '');
  const figures = [];
  source = source.replace(/<!-- illustration: ([\w-]+) -->\s*([\s\S]*?)\s*<!-- \/illustration -->/g, (_match, key, block) => {
    figures.push({ key, html: figureHtml(block.trim(), locale, key) });
    return `FIGURETOKEN${figures.length - 1}ENDTOKEN`;
  });
  if (figures.map(figure => figure.key).join() !== episode12Figures().join()) throw new Error(`Review figure order: ${locale}`);
  const comparisons = [];
  source = source.replace(/<!-- comparison: reading-the-sources -->\s*([\s\S]*?)\s*<!-- \/comparison -->/g, (_match, block) => {
    comparisons.push(comparisonHtml(block, locale));
    return 'COMPARISONTOKEN';
  });
  // All eight continuous-essay editions omit the source-comparison table.
  if (comparisons.length !== 0 || /<!--|!\[/.test(source)) throw new Error(`Unsupported source markers: ${locale}`);
  const blocks = source.split(/\n\s*\n/).map(block => block.trim()).filter(Boolean);
  if (!blocks[0]?.startsWith('### ')) throw new Error(`Expected standfirst heading: ${locale}`);
  const standfirstHeading = inline(blocks.shift().slice(4).replace(/\n/g, ' '), locale, false);
  const standfirstParagraphs = [];
  while (blocks.length && !blocks[0].startsWith('## ') && !blocks[0].startsWith('### ') && !/^FIGURETOKEN\d+ENDTOKEN$/.test(blocks[0]) && blocks[0] !== '---') {
    standfirstParagraphs.push(inline(blocks.shift().replace(/\n/g, ' '), locale));
  }
  if (standfirstParagraphs.length !== 1) throw new Error(`Review standfirst structure: ${locale}`);
  const standfirst = { heading: standfirstHeading, paragraphs: standfirstParagraphs };
  if (blocks.shift() !== 'FIGURETOKEN0ENDTOKEN') throw new Error(`Expected opening image after standfirst: ${locale}`);
  const html = [];
  // Continuous essay continues under the lead figure before the first section.
  while (blocks.length && !blocks[0].startsWith('## ') && blocks[0] !== '---' && !/^FIGURETOKEN\d+ENDTOKEN$/.test(blocks[0])) {
    const block = blocks.shift();
    if (/^(#|\||\*\*|<!--)/.test(block)) throw new Error(`Unsupported Markdown block: ${locale}: ${block.slice(0, 60)}`);
    html.push(`<p>${inline(block.replace(/\n/g, ' '), locale)}</p>`);
  }
  const ids = ['accounts-title', 'vessel-title', 'people-gods-title', 'references-title'];
  let section = -1;
  let open = false;
  let references = false;
  let referenceCount = 0;
  for (const block of blocks) {
    if (block.startsWith('## ')) {
      if (open) html.push('</section>');
      section += 1;
      references = section === 3;
      open = true;
      html.push(`<section${references ? ' class="history-references"' : ''} aria-labelledby="${ids[section]}">`, `<h2 id="${ids[section]}">${inline(block.slice(3), locale, false)}</h2>`);
      if (references) html.push('<ol>');
    } else if (references) {
      const match = block.match(/^(\d+)\.\s+([\s\S]+)$/);
      if (!match || Number(match[1]) !== ++referenceCount) throw new Error(`Nonsequential reference: ${locale}`);
      html.push(`<li id="ref-${match[1]}">${inline(match[2].replace(/\n/g, ' '), locale)}</li>`);
    } else if (/^FIGURETOKEN\d+ENDTOKEN$/.test(block)) {
      html.push(figures[Number(block.match(/\d+/)[0])].html);
    } else if (block === 'COMPARISONTOKEN') {
      throw new Error(`Unexpected source-comparison table: ${locale}`);
    } else if (block === '---') {
      if (open) html.push('</section>');
      open = false;
      html.push('<hr class="history-section-break">');
    } else if (block.startsWith('### ')) {
      throw new Error(`Unexpected subsection in ${locale}; Episode 1.2 is continuous essay sections only`);
    } else {
      if (/^(#|\||\*\*|<!--)/.test(block)) throw new Error(`Unsupported Markdown block: ${locale}: ${block.slice(0, 60)}`);
      html.push(`<p>${inline(block.replace(/\n/g, ' '), locale)}</p>`);
    }
  }
  if (section !== 3 || referenceCount !== 11) throw new Error(`Review section/reference structure: ${locale}`);
  html.push('</ol>', '</section>');
  const body = html.join('\n');
  if ([...body.matchAll(/href="#ref-(\d+)"/g)].some(match => Number(match[1]) > referenceCount)) throw new Error(`Unresolved citation: ${locale}`);
  return { title, lead: figures[0].html, deck: null, standfirst, body };
}

function renderPage(template, previous, parsed, locale, today) {
  const prefix = editionPrefix(locale);
  const url = `${ORIGIN}/${prefix}science/${EPISODE12_SLUG}`;
  const label = previous.match(/<p class="history-meta"><span>[^<]+<\/span><span>([^<]+)<\/span>/)[1].replace('1.1', '1.2');
  const series = previous.match(/<span class="history-series-label">([^<]+)<\/span>/)[1].replace('1.1', '1.2');
  const breadcrumbs = previous.match(/<nav class="breadcrumbs history-breadcrumbs"[\s\S]*?<\/nav>/)[0].replace(/<span>[^<]+<\/span>(\s*<\/nav>)$/, `<span>${label}</span>$1`);
  const meta = previous.match(/<p class="history-meta">[\s\S]*?<\/p>/)[0].replace('1.1', '1.2');
  const previousTitle = previous.match(/<h1 class="history-title">([^<]+)<\/h1>/)[1];
  const scienceLabel = previous.match(/href="[^\"]*science\/" class="nav-link"[^>]*>([^<]+)<\/a>/)[1];
  let page = refreshStyles(template.replaceAll('who-invented-alcohol.html', EPISODE12_SLUG));
  page = page.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(parsed.title)} | Mindrink</title>`)
    .replace(/(<meta (?:name|property)="(?:description|og:description|twitter:description)" content=")[^"]*(">)/g, (_match, start, end) => `${start}${escapeHtml(EPISODE12_LOCALES[locale].description)}${end}`)
    .replace(/(<meta (?:name|property)="(?:og:title|twitter:title)" content=")[^"]*(">)/g, (_match, start, end) => `${start}${escapeHtml(parsed.title)}${end}`)
    .replace(/(<meta (?:name|property)="(?:og:image|twitter:image)" content=")[^"]*(">)/g, `$1${ORIGIN}/${EPISODE12_ASSETS}/ur-ziggurat-lubinski-1440.webp$2`)
    .replace(/<body class="[^"]+">/, '<body class="history-article-page history-records-page">')
    .replace(/<main>[\s\S]*?<\/main>/, `<main>
        <header class="history-hero">
            <div class="container">
                ${breadcrumbs}
                <p class="history-series-label">${series}</p>
                <h1 class="history-title">${escapeHtml(parsed.title)}</h1>
                ${meta}
                ${parsed.standfirst ? `<p class="history-subtitle">${parsed.standfirst.heading}</p>
                <div class="history-standfirst">
                    ${parsed.standfirst.paragraphs.map(paragraph => `<p>${paragraph}</p>`).join('\n                    ')}
                </div>` : ''}
                ${parsed.lead}
                ${parsed.deck ? `<p class="history-deck">${parsed.deck}</p>` : ''}
            </div>
        </header>
        <article class="history-article">
            <div class="history-copy">
${parsed.body.split('\n').map(line => `                ${line}`).join('\n')}
                <nav class="history-series-navigation" aria-label="${series}">
                    <a href="/${prefix}science/who-invented-alcohol.html" rel="prev"><span>${EPISODE12_LOCALES[locale].previous}</span><strong>${previousTitle}</strong></a>
                    <a href="/${prefix}science/">${scienceLabel} <span aria-hidden="true">↑</span></a>
                </nav>
            </div>
        </article>
    </main>`);
  const existingArticle = [...template.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => JSON.parse(match[1])).find(schema => schema['@type'] === 'Article');
  // Dates are stable on a no-op import; a dev source date is not release evidence.
  const isNew = !template.includes('history-records-page');
  const published = isNew ? today : existingArticle.datePublished;
  const modified = isNew ? today : existingArticle.dateModified;
  // Retain an explicitly set release timestamp/offset on no-op imports.
  const socialDate = (property, date) => {
    const existing = template.match(new RegExp(`<meta property="article:${property}_time" content="([^"]+)"`))?.[1];
    return !isNew && existing?.slice(0, 10) === date ? existing : `${date}T00:00:00Z`;
  };
  page = page.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (_match, json) => {
    const schema = JSON.parse(json);
    if (schema['@type'] === 'Article') {
      delete schema.alternativeHeadline;
      Object.assign(schema, { headline: parsed.title, description: EPISODE12_LOCALES[locale].description, image: `${ORIGIN}/${EPISODE12_ASSETS}/ur-ziggurat-lubinski-1440.webp`, url, datePublished: published, dateModified: modified, inLanguage: locale === 'pt' ? 'pt-BR' : locale });
      schema.mainEntityOfPage['@id'] = url;
    } else if (schema['@type'] === 'BreadcrumbList') {
      Object.assign(schema.itemListElement[2], { name: parsed.title, item: url });
    }
    return `<script type="application/ld+json">\n${JSON.stringify(schema, null, 2)}\n    </script>`;
  });
  page = page.replace(/(<meta property="article:published_time" content=")[^"]+/, `$1${socialDate('published', published)}`)
    .replace(/(<meta property="article:modified_time" content=")[^"]+/, `$1${socialDate('modified', modified)}`);
  page = applyScienceSearchMetadata(page, locale, 'episode12');
  page = historyNavigation(page, locale, 2);
  page = retainNextHistoryEpisode(page, template);
  if (page !== template) page = page.replace(/("dateModified": ")[^"]+/, `$1${today}`)
    .replace(/(<meta property="article:modified_time" content=")[^"]+/, `$1${socialDate('modified', today)}`);
  return page;
}

export function syncEpisode12(sourceDirectory, { check = false, locales, approved = false } = {}) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  const requested = locales || Object.keys(EPISODE12_LOCALES);
  for (const locale of requested) {
    if (!EPISODE12_LOCALES[locale]) throw new Error(`Unknown Episode 1.2 locale: ${locale}`);
  }
  const changes = [];
  const queue = (path, text) => { if (!existsSync(path) || read(path) !== text) changes.push({ path, text }); };
  // Validate every source/asset before writing any of the eight editions.
  // Approved editions live one level below their original, credited assets.
  const sourceAssets = join(approved ? dirname(sourceDirectory) : sourceDirectory, '_assets', 'selected');
  for (const image of Object.values(EPISODE12_IMAGES)) {
    for (const path of [join(sourceAssets, image.file), join(ROOT, EPISODE12_ASSETS, image.file)]) {
      if (createHash('sha256').update(readFileSync(path)).digest('hex') !== image.sha256) throw new Error(`Unapproved original: ${path}`);
    }
    for (const width of imageWidths(image)) {
      if (!existsSync(join(ROOT, EPISODE12_ASSETS, imageVariant(image, width)))) throw new Error('Run the Episode 1.2 image builder first.');
    }
  }
  const parsedByLocale = Object.fromEntries(Object.keys(EPISODE12_LOCALES).map(locale => [
    locale,
    parseEpisode12(read(sourceFileForEpisode12(sourceDirectory, locale, approved)), locale),
  ]));
  for (const locale of requested) {
    const parsed = parsedByLocale[locale];
    const prefix = editionPrefix(locale);
    const previousPath = join(ROOT, prefix, 'science/who-invented-alcohol.html');
    const previous = read(previousPath);
    const path = join(ROOT, prefix, 'science', EPISODE12_SLUG);
    const template = existsSync(path) ? read(path) : previous;
    queue(path, renderPage(template, previous, parsed, locale, today));

    const hubPath = join(ROOT, prefix, 'science/index.html');
    const hubSource = read(hubPath);
    const firstCard = hubSource.match(/<article class="science-episode-card">[\s\S]*?<\/article>/)[0];
    const card = firstCard.replaceAll('1.1', '1.2').replaceAll('who-invented-alcohol.html', EPISODE12_SLUG)
      .replace(/<h3>[^<]+<\/h3>/, `<h3>${escapeHtml(parsed.title)}</h3>`)
      .replace(/(<\/h3>\s*<p>)[\s\S]*?(<\/p>)/, `$1${escapeHtml(EPISODE12_LOCALES[locale].description)}$2`);
    const currentCard = [...hubSource.matchAll(/<article class="science-episode-card">[\s\S]*?<\/article>/g)].map(match => match[0]).find(html => html.includes(EPISODE12_SLUG));
    // The season overview has its own approved titles and descriptions.
    // Create the card when missing, but do not overwrite editorial overview copy.
    if (!currentCard) {
      let hub = refreshStyles(hubSource);
      hub = currentCard ? hub.replace(currentCard, card) : hub.replace(firstCard, `${firstCard}\n                ${card}`);
      hub = hub.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/, (_match, json) => {
        const schema = JSON.parse(json);
        const url = `${ORIGIN}/${prefix}science/${EPISODE12_SLUG}`;
        schema.hasPart = schema.hasPart.filter(part => part.url !== url);
        schema.hasPart.push({ '@type': 'Article', headline: parsed.title, url });
        return `<script type="application/ld+json">${JSON.stringify(schema, null, 2)}</script>`;
      });
      queue(hubPath, applyScienceSearchMetadata(hub, locale, 'hub'));
    }

    const episodeLabel = previous.match(/<p class="history-meta"><span>[^<]+<\/span><span>([^<]+)<\/span>/)[1].replace('1.1', '1.2');
    const nextTitle = `${episodeLabel} — ${escapeHtml(parsed.title)}`;
    if (!previous.includes(`rel="next">${nextTitle}`)) {
      const nextLabel = previous.match(/<div class="history-next">\s*<p>([^<]+)<\/p>/)[1];
      const currentNext = previous.match(/<div class="history-next">[\s\S]*?<\/div>/)[0];
      let linkedPrevious = refreshStyles(previous).replace(currentNext, `<div class="history-next">\n                        <p>${nextLabel}</p>\n                        <strong><a href="/${prefix}science/${EPISODE12_SLUG}" rel="next">${nextTitle}</a></strong>\n                    </div>`);
      linkedPrevious = linkedPrevious.replace(/("dateModified": ")[^"]+/, `$1${today}`)
        .replace(/(<meta property="article:modified_time" content=")[^"]+/, `$1${today}T00:00:00Z`);
      queue(previousPath, linkedPrevious);
    }
  }
  const sitemapPath = join(ROOT, 'sitemap.xml');
  let sitemap = read(sitemapPath);
  for (const locale of Object.keys(EPISODE12_LOCALES)) {
    const url = `${ORIGIN}/${editionPrefix(locale)}science/${EPISODE12_SLUG}`;
    if (sitemap.includes(`<loc>${url}</loc>`)) continue;
    const alternates = [...Object.keys(EPISODE12_LOCALES), 'x-default'].map(language => `    <xhtml:link rel="alternate" hreflang="${language === 'pt' ? 'pt-BR' : language}" href="${ORIGIN}/${editionPrefix(language === 'x-default' ? 'en' : language)}science/${EPISODE12_SLUG}"/>`).join('\n');
    sitemap = sitemap.replace('</urlset>', `  <url>\n    <loc>${url}</loc>\n${alternates}\n    <lastmod>${today}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>\n</urlset>`);
  }
  queue(sitemapPath, sitemap);
  if (check && changes.length) throw new Error(`Episode 1.2 differs from source: ${changes.map(change => change.path).join(', ')}`);
  if (!check) for (const { path, text } of changes) writeFileSync(path, text.replaceAll('\n', '\r\n'));
  const scope = requested.length === Object.keys(EPISODE12_LOCALES).length ? 'all eight Episode 1.2 editions' : requested.join(', ');
  console.log(check ? `Verified ${scope}, navigation and approved originals.` : `Synchronized Episode 1.2 (${scope}): ${changes.length} files updated.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { sourceDirectory, ...options } = parseEpisode12Options(process.argv.slice(2));
  syncEpisode12(sourceDirectory, options);
}
