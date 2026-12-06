// In-memory preview overlay: never write draft copy into site pages or the sitemap.
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { EPISODE13_LOCALES } from '../scripts/history-episode13-config.js';
import { escapeHtml } from '../scripts/sync-history-episode12-content.js';
import { episode13Inline } from '../scripts/sync-history-episode13-content.js';
import { linkNextHistoryEpisode } from '../scripts/history-series-navigation.js';

const root = realpathSync(join(import.meta.dirname, '..'));
const files = {
  en: 'en-draft-v2-2026-11-30.md',
  fr: 'Rome and the wine on the table.fr.v2.md',
  de: 'Rome and the wine on the table.de.v2.md',
  es: 'Rome and the wine on the table.es.v3.md',
  pt: 'Rome and the wine on the table.pt.v3.md',
  it: 'Rome and the wine on the table.it.v2.md',
  ja: 'Rome and the wine on the table.ja.pipeline-output-v1.md',
  id: 'Rome and the wine on the table.id.v3.md',
};
const labels = {
  en: 'Preview', fr: 'Aperçu', de: 'Vorschau', es: 'Vista previa',
  pt: 'Pré-visualização', it: 'Anteprima', ja: 'プレビュー', id: 'Pratinjau',
};
const greece = 'greece-wine-and-the-human-mind.html';
const rome = 'rome-and-the-wine-on-the-table.html';
const site = 'https://mindrink.me';
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

function extract(text, pattern) {
  const found = text.match(pattern);
  if (!found) throw new Error(`Expected structure missing: ${pattern}`);
  return found;
}

function replace(text, pattern, replacement) {
  extract(text, pattern);
  return text.replace(pattern, replacement);
}

export function parseRome(source, locale) {
  const clean = source.replaceAll('\r\n', '\n').replace(/^<!-- section:(?:harvest|morning|guest) -->\s*$/gm, '').trim();
  const [, title] = extract(clean, /^# ([^\n]+)\n/);
  const parts = clean.slice(title.length + 2).trim().split(/^## /m);
  const paragraphs = text => text.trim().split(/\n\s*\n/).map(p => p.trim().replaceAll('\n', ' '));
  if (parts.length !== 5 || !parts[0] || /<!--|!\[|^### /m.test(clean)) {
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
  const last = body.at(-1).paragraphs.slice(-2).join(' ');
  if (!last.includes('[10]')) throw new Error(`Closing reference missing: ${locale}`);
  return { title, intro, body, referencesHeading: sources.heading, refs };
}

export function loadRome(handoffDir) {
  const prompt = readFileSync(join(handoffDir, 'WEB_IMPLEMENTER_PROMPT.md'), 'utf8');
  const manifest = JSON.parse(readFileSync(join(handoffDir, 'manifest.json'), 'utf8'));
  const rows = [...prompt.matchAll(/^\| (\w{2})[^|]*\| `([^`]+)` \| `([a-f0-9]{64})` \|/gm)];
  if (manifest.schema_version !== 1 || manifest.episode !== '1.5' ||
      manifest.reference_count_per_article !== 10 || !Array.isArray(manifest.articles) ||
      manifest.articles.length !== 8 || rows.length !== 8) throw new Error('Expected eight Episode 1.5 source pins');
  return Object.fromEntries(Object.entries(files).map(([locale, name]) => {
    const pin = rows.find(row => row[1] === locale);
    const article = manifest.articles.find(item => item.language === locale);
    if (pin?.[2] !== name || article?.file !== name) throw new Error(`Unexpected exact filename for ${locale}: ${name}`);
    if (article.locale !== (locale === 'pt' ? 'pt-PT' : locale) || article.sha256 !== pin[3]) {
      throw new Error(`Manifest and prompt disagree for ${locale}: ${name}`);
    }
    const bytes = readFileSync(join(handoffDir, name));
    if (createHash('sha256').update(bytes).digest('hex') !== article.sha256) throw new Error(`Source hash mismatch: ${name}`);
    return [locale, parseRome(new TextDecoder('utf-8', { fatal: true }).decode(bytes), locale)];
  }));
}

function updateSchema(html, transform) {
  return html.replace(/(<script type="application\/ld\+json">)\s*([^]*?)\s*(<\/script>)/g,
    (_, open, data, close) => `${open}\n${JSON.stringify(transform(JSON.parse(data)), null, 2).replaceAll('<', '\\u003c')}\n${close}`);
}

function renderRome(template, content, locale, description, prefix) {
  const { title, intro, body, referencesHeading, refs } = content;
  const inline = (text, citations = true) => episode13Inline(text, locale, citations);
  const paragraph = text => `<p>${inline(text)}</p>`;
  const section = ({ heading, paragraphs }) => `<section><h2>${inline(heading, false)}</h2>\n${paragraphs.map(paragraph).join('\n')}\n</section>`;
  const list = refs.map((item, i) => `<li id="ref-${i + 1}">${inline(item, false)}</li>`).join('\n');
  const copy = body.map(section).join('\n') + `\n<section class="history-references"><h2>${inline(referencesHeading, false)}</h2><ol>\n${list}\n</ol></section>`;
  const introHtml = intro.map(paragraph).join('\n');
  for (const [, number] of (introHtml + copy).matchAll(/class="citation" href="#ref-(\d+)"/g)) {
    if (!refs[+number - 1]) throw new Error(`Unresolved citation: ${locale} [${number}]`);
  }
  const [, prevTitle] = extract(template, /<h1 class="history-title">([^<]+)<\/h1>/);
  const escapedTitle = escapeHtml(title);
  const escapedDescription = escapeHtml(description);
  let html = template.replaceAll(greece, rome).replaceAll('1.4', '1.5');
  html = replace(html, /<title>[^<]+<\/title>/, () => `<title>${escapedTitle} | Mindrink</title>`);
  html = html.replace('</head>', `<style>
    .citation-group { margin-left: 2px; color: #8f531f; font-size: .72em; font-weight: 700;
      line-height: 0; vertical-align: super; white-space: nowrap; }
    .citation-group .citation { margin-left: 0; font-size: inherit; vertical-align: baseline; }
  </style>\n</head>`);
  html = replace(html, /(<h1 class="history-title">)[^<]+(<\/h1>)/, (_, open, close) => open + escapedTitle + close);
  html = html.replace(/(<meta (?:name|property)="(?:description|og:description|twitter:description)" content=")[^"]+/g, (_, open) => open + escapedDescription)
    .replace(/(<meta (?:name|property)="(?:og:title|twitter:title)" content=")[^"]+/g, (_, open) => open + escapedTitle)
    .replace('content="summary_large_image"', 'content="summary"');
  html = replace(html, /(<div class="history-standfirst">)[\s\S]*?(<\/div>)/, (_, open, close) => open + introHtml + close);
  html = replace(html, /(<div class="history-copy">)[\s\S]*?(<nav class="history-series-navigation")/, (_, open, nav) => open + copy + '\n' + nav);
  html = replace(html, /<a href="[^"]+" rel="prev"><span>([^<]+)<\/span><strong>[^<]+<\/strong><\/a>/,
    (_, label) => `<a href="${prefix + greece}" rel="prev"><span>${label}</span><strong>${prevTitle}</strong></a>`);
  return updateSchema(html, data => {
    if (data['@type'] === 'Article') return { ...data, headline: title, description };
    if (data['@type'] === 'BreadcrumbList') {
      data.itemListElement.at(-1).name = title;
    }
    return data;
  });
}

function buildOverlay(drafts) {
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
      .replace(/<span class="science-episode-status">[^<]+<\/span>/, `<a class="science-card-link" href="${href}">${labels[locale]}</a>`);
    const hubPreview = updateSchema(hub.replace(card, () => updatedCard), data => {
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

function previewHtml(html) {
  html = html.replace(/<meta name="robots"[^>]+>\s*/g, '')
    .replace(/<script[^>]+src="\/scripts\/analytics\.js[^"]*"[^>]*><\/script>/g, '');
  return html.replace('<head>', '<head>\n    <meta name="robots" content="noindex, nofollow">');
}

export function startRomePreview(handoffDir, port = 38965) {
  const pages = buildOverlay(loadRome(handoffDir));
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; frame-ancestors 'none'");
    try {
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
      const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      let html = pages.get(path);
      const name = path.endsWith('/') ? path + 'index.html' : path;
      const ext = extname(name);
      if (!html) {
        if (!types[ext] || !/^\/[a-zA-Z0-9._/-]+$/.test(name) || name.includes('//') ||
            name.split('/').some(part => part.startsWith('.')) ||
            /^\/(?:docs|tools|tests|node_modules)\//.test(name)) {
          res.writeHead(404).end(); return;
        }
        const file = realpathSync(join(root, name));
        if (!file.startsWith(root + sep) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
        if (ext === '.html') html = readFileSync(file, 'utf8');
        else {
          res.writeHead(200, { 'Content-Type': types[ext] });
          if (req.method === 'HEAD') res.end();
          else createReadStream(file).on('error', () => res.destroy()).pipe(res);
          return;
        }
      }
      res.writeHead(200, { 'Content-Type': types['.html'] });
      res.end(req.method === 'HEAD' ? undefined : previewHtml(html));
    } catch (error) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 400).end();
    }
  });
  server.listen(port, '127.0.0.1', () => console.log(`Rome preview: http://127.0.0.1:${server.address().port}/science/${rome}`));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , handoffDir, port = '38965'] = process.argv;
  if (!handoffDir || !/^\d+$/.test(port)) throw new Error('Usage: node tools/history-rome-preview.mjs <private-episode-web-handoff-folder> [port]');
  startRomePreview(resolve(handoffDir), Number(port));
}
