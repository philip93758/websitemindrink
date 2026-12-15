// Read the handoff in place. The articles and images exist only in the local preview.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { EPISODE13_LOCALES } from '../scripts/history-episode13-config.js';
import { escapeHtml } from '../scripts/sync-history-episode12-content.js';
import { episode13Inline } from '../scripts/sync-history-episode13-content.js';
import { linkNextHistoryEpisode } from '../scripts/history-series-navigation.js';
import { historyPreviewRoot, startHistoryPreview } from './history-preview-server.mjs';
import { buildRomeOverlay, historyPreviewLabels, loadRomePackage, renderHistoryPreview, updatePreviewSchema } from './history-rome-preview.mjs';

export const chinaSlug = 'when-the-cups-went-round-in-ancient-china.html';
const romeSlug = 'rome-and-the-wine-on-the-table.html';
const greeceSlug = 'greece-wine-and-the-human-mind.html';
const editions = { en: 'V4', fr: 'V5', de: 'V4', es: 'V3', pt: 'V4', it: 'V5', ja: 'V3', id: 'V7' };
const figureRecords = {
  'dahuting-banquet': 'Dahuting_tomb_banquet_scene,_mural_detail,_Eastern_Han_Dynasty.jpg',
  'grandfather-yi-vessel': 'https://digitalarchive.npm.gov.tw/Collection/Detail/304?dep=U',
  'shengping-wine-shop': 'DSC04782.jpg',
};
const figureKeys = Object.keys(figureRecords);
const figureCopy = {
  en: ['Figures gathered beneath red drapery in the Dahuting tomb mural', 'Bronze zun with a flared mouth and raised animal masks', 'Brick relief of a wine seller with a measure and two jars beneath the counter', 'Museum photograph pending', 'Resized, not cropped.'],
  fr: ['Personnages réunis sous des tentures rouges sur la peinture murale de Dahuting', 'Vase zun en bronze à ouverture évasée et masques animaliers en relief', 'Relief sur brique : un vendeur tient une mesure, deux jarres sont sous le comptoir', 'Photo du musée en attente', 'Image redimensionnée, sans recadrage.'],
  de: ['Personen unter roten Stoffbahnen auf dem Grabgemälde von Dahuting', 'Bronzener Zun mit weiter Mündung und erhabenen Tiermasken', 'Ziegelrelief mit einem Weinhändler, einem Maßgefäß und zwei Krügen unter der Theke', 'Museumsfoto steht noch aus', 'Verkleinert, nicht beschnitten.'],
  es: ['Figuras reunidas bajo cortinajes rojos en el mural funerario de Dahuting', 'Vasija zun de bronce con boca acampanada y máscaras de animales en relieve', 'Relieve en ladrillo con un vendedor, un recipiente de medida y dos tinajas bajo el mostrador', 'Fotografía del museo pendiente', 'Imagen redimensionada, sin recortar.'],
  pt: ['Figuras reunidas sob panos vermelhos na pintura mural do túmulo de Dahuting', 'Vaso zun de bronze de boca larga e máscaras de animais em relevo', 'Relevo em tijolo com um vendedor, um recipiente de medida e duas talhas sob o balcão', 'Fotografia do museu pendente', 'Imagem redimensionada, sem corte.'],
  it: ['Figure riunite sotto drappi rossi nel murale della tomba di Dahuting', 'Vaso zun in bronzo con bocca svasata e maschere animali in rilievo', 'Rilievo su laterizio: un venditore con un misurino e due giare sotto il banco', 'Fotografia del museo in attesa', 'Immagine ridimensionata, senza ritagli.'],
  ja: ['打虎亭の墓室壁画に描かれた、赤い垂れ幕の下に集う人々', '口が大きく開き、獣面の浮き彫りを施した青銅の尊', '升を手にした酒売りと、台の下に並ぶ二つの壺を描いた画像磚', '博物院の写真は準備中', '画像のサイズのみ変更。切り抜きなし。'],
  id: ['Orang-orang berkumpul di bawah kain merah dalam mural makam Dahuting', 'Bejana zun perunggu bermulut lebar dengan topeng hewan yang menonjol', 'Relief bata yang menggambarkan penjual dengan takaran dan dua tempayan di bawah meja', 'Foto museum belum tersedia', 'Ukuran gambar diubah tanpa pemotongan.'],
};

export function parseChina(source, locale) {
  const clean = source.replaceAll('\r\n', '\n').replace(/^<!-- section:(?:why-pour|costs|limits|conclusion) -->[ \t]*$/gm, '').trim();
  const [, title, article] = clean.match(/^# ([^\n]+)\n([^]*)$/) ?? [];
  const parts = article?.trim().split(/^## /m);
  if (!title || /<!--|!\[|^#{4,} /m.test(clean) || parts?.length !== 6) throw new Error(`Unexpected China article structure: ${locale}`);

  const figureOrder = [];
  const blocks = text => text.trim().replace(/^(### [^\n]+)$/gm, '\n$1\n').split(/\n(?:[ \t]*\n)+/).map(raw => {
    const value = raw.trim().replace(/\n/g, ' ');
    if (value.startsWith('### ')) return { type: 'heading', text: value.slice(4) };
    const figure = value.startsWith('*') && value.endsWith('*') && figureKeys.find(key => value.includes(figureRecords[key]));
    if (figure) {
      figureOrder.push(figure);
      return { type: 'figure', key: figure, text: value.slice(1, -1) };
    }
    return { type: 'paragraph', text: value };
  });
  const intro = blocks(parts.shift());
  const sections = parts.map(part => {
    const newline = part.indexOf('\n');
    if (newline < 1) throw new Error(`Missing section text: ${locale}`);
    return { heading: part.slice(0, newline), body: part.slice(newline + 1).trim() };
  });
  const sources = sections.pop();
  const sectionsWithBlocks = sections.map(({ heading, body }) => ({ heading, blocks: blocks(body) }));
  const refs = sources.body.split(/\n(?=\[\d+\] )/).map((entry, i) => {
    const [, number, content] = entry.trim().match(/^\[(\d+)\] ([^]+)$/) ?? [];
    if (+number !== i + 1 || !content) throw new Error(`Unordered China reference ${i + 1}: ${locale}`);
    return content.replaceAll('\n', ' ');
  });
  const last = sectionsWithBlocks.at(-1).blocks.at(-1);
  if (refs.length !== 11 || !last?.text.endsWith('[10]') || figureOrder.join() !== figureKeys.join() || intro.at(-1)?.key !== figureKeys[0]) {
    throw new Error(`Unexpected China figures, bibliography or closing passage: ${locale}`);
  }
  return { title, intro, sections: sectionsWithBlocks, referencesHeading: sources.heading, refs };
}

export function loadChina(handoffDir) {
  const manifest = JSON.parse(readFileSync(join(handoffDir, 'manifest.json'), 'utf8'));
  if (manifest.schema_version !== 1 || manifest.episode !== '1.6' || manifest.reference_count_per_article !== 11 ||
      manifest.english_reference_language !== 'en' || !Array.isArray(manifest.articles) || manifest.articles.length !== 8) {
    throw new Error('Expected the eight Episode 1.6 article pins');
  }
  const pinned = Object.entries(editions).map(([locale, edition]) => {
    const article = manifest.articles.find(item => item.language === locale);
    if (!article || article.edition !== edition || article.locale !== (locale === 'pt' ? 'pt-PT' : locale) ||
        !/^[^\\/:]+\.md$/.test(article.file) || !/^[a-f0-9]{64}$/.test(article.sha256)) {
      throw new Error(`Unexpected Episode 1.6 manifest entry: ${locale}`);
    }
    const path = join(handoffDir, article.file);
    const bytes = readFileSync(path);
    if (createHash('sha256').update(bytes).digest('hex') !== article.sha256) throw new Error(`Source hash mismatch: ${path}`);
    return [locale, bytes];
  });
  return Object.fromEntries(pinned.map(([locale, bytes]) => [locale, parseChina(new TextDecoder('utf-8', { fatal: true }).decode(bytes), locale)]));
}

function jpegSize(bytes, key) {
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

function loadFigures(assetDir) {
  return new Map(figureKeys.flatMap(key => {
    const path = join(assetDir, `${key}.jpg`);
    if (key === 'grandfather-yi-vessel' && !existsSync(path)) return [];
    const bytes = readFileSync(path);
    const size = jpegSize(bytes, key);
    if (key === 'grandfather-yi-vessel' && size.width * size.height < 5_000_000) {
      throw new Error(`Expected the museum's six-megapixel CC BY 4.0 download: ${path}`);
    }
    return [[key, { ...size, bytes, href: `/assets/history-episode-1-6-preview/${key}.jpg` }]];
  }));
}

function figureHtml(block, locale, figures) {
  const { key, text } = block;
  const asset = figures.get(key);
  const copy = figureCopy[locale];
  const lead = key === figureKeys[0];
  const classes = ['history-figure', lead && 'history-figure--lead', asset?.height > asset?.width && 'history-figure--portrait'].filter(Boolean).join(' ');
  const media = asset
    ? `<img src="${asset.href}" width="${asset.width}" height="${asset.height}" style="--history-image-ratio: ${asset.width} / ${asset.height}" alt="${escapeHtml(copy[figureKeys.indexOf(key)])}" ${lead ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'} decoding="async">`
    : `<div class="history-preview-missing">${escapeHtml(copy[3])}</div>`;
  const modification = key === 'shengping-wine-shop' ? ` <span class="history-image-credit">${escapeHtml(copy[4])}</span>` : '';
  return `<figure class="${classes}" data-illustration="${key}">${media}<figcaption>${episode13Inline(text, locale, false)}${modification}</figcaption></figure>`;
}

function contentHtml(article, locale, figures) {
  const blockHtml = block => {
    if (block.type === 'figure') return figureHtml(block, locale, figures);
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

function buildChinaOverlay(china, rome, figures) {
  const pages = new Map();
  const romePreview = buildRomeOverlay(rome);
  for (const [locale, article] of Object.entries(china)) {
    const prefix = locale === 'en' ? '/science/' : `/${locale}/science/`;
    const href = prefix + chinaSlug, previousHref = prefix + romeSlug;
    const read = path => readFileSync(join(historyPreviewRoot, path), 'utf8');
    const hub = read(prefix + 'index.html');
    const card = [...hub.matchAll(/<article class="science-episode-card" data-status="forthcoming">[^]*?<\/article>/g)]
      .map(match => match[0]).find(card => /class="science-card-label">[^<]*\b1\.6(?!\d)/.test(card));
    const description = card?.match(/<\/h3>\s*<p>([^<]+)<\/p>/)?.[1];
    if (!description) throw new Error(`Missing Season 1 China placeholder: ${locale}`);
    const updatedCard = card.replace('data-status="forthcoming"', 'data-status="preview"')
      .replace(/<h3>[^<]+<\/h3>/, () => `<h3>${escapeHtml(article.title)}</h3>`)
      .replace(/<span class="science-episode-status">[^<]+<\/span>/, `<a class="science-card-link" href="${href}">${historyPreviewLabels[locale]}</a>`);
    const hubPreview = updatePreviewSchema(hub.replace(card, () => updatedCard), data => {
      if (data['@type'] === 'CollectionPage') data.hasPart.push({ '@type': 'Article', headline: article.title, url: 'https://mindrink.me' + href });
      return data;
    });
    pages.set(prefix, hubPreview);
    pages.set(prefix + 'index.html', hubPreview);
    const previousPath = join(historyPreviewRoot, previousHref);
    pages.set(previousHref, linkNextHistoryEpisode(existsSync(previousPath) ? read(previousHref) : romePreview.get(previousHref), {
      href, label: EPISODE13_LOCALES[locale].next, title: escapeHtml(article.title),
    }));
    pages.set(href, renderHistoryPreview(read(prefix + greeceSlug), {
      ...contentHtml(article, locale, figures), title: article.title, description, slug: chinaSlug, episode: '1.6',
      previousHref, previousTitle: escapeHtml(rome[locale].title),
      styles: `.history-preview-missing { padding: 28px 16px; text-align: center; border: 1px solid #dedad3; }
        .history-references li::marker { content: '[' counter(list-item) '] '; }`,
    }));
  }
  return pages;
}

export function startChinaPreview({ handoffDir, romeDir, assetDir, port = 38966 }) {
  const drafts = loadChina(handoffDir);
  const { drafts: rome, assets } = loadRomePackage(romeDir);
  const figures = loadFigures(assetDir);
  if (!figures.has('grandfather-yi-vessel')) console.warn("Preview only: waiting for the museum's six-megapixel grandfather-yi-vessel.jpg");
  return startHistoryPreview({
    pages: buildChinaOverlay(drafts, rome, figures),
    assets: new Map([...assets, ...[...figures.values()].map(({ href, bytes }) => [href, bytes])]),
    port, entry: '/science/' + chinaSlug, label: 'Episode 1.6 preview',
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , handoffDir, romeDir, assetDir, port = '38966'] = process.argv;
  if (!handoffDir || !romeDir || !assetDir || !/^\d+$/.test(port)) {
    throw new Error('Usage: node tools/history-china-preview.mjs <China handoff> <Rome handoff> <local image directory> [port]');
  }
  startChinaPreview({ handoffDir, romeDir, assetDir, port: Number(port) });
}
