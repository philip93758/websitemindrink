// Read the handoff in place. The articles and images exist only in the local preview.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { escapeHtml } from '../scripts/sync-history-episode12-content.js';
import { episode13Inline } from '../scripts/sync-history-episode13-content.js';
import { startHistoryPreview } from './history-preview-server.mjs';
import { buildRomeOverlay, loadRomePackage } from './history-rome-preview.mjs';
import { buildArticleOverlay, jpegSize, loadPreviewArticles } from './history-article-preview.mjs';

export const chinaSlug = 'when-the-cups-went-round-in-ancient-china.html';
const romeSlug = 'rome-and-the-wine-on-the-table.html';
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
  return loadPreviewArticles(handoffDir, { episode: '1.6', editions, referenceCount: 11, parse: parseChina });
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

export function chinaPreviewBundle({ handoffDir, romeDir, assetDir }) {
  const drafts = loadChina(handoffDir);
  const { drafts: rome, assets } = loadRomePackage(romeDir);
  const figures = loadFigures(assetDir);
  if (!figures.has('grandfather-yi-vessel')) console.warn("Preview only: waiting for the museum's six-megapixel grandfather-yi-vessel.jpg");
  const pages = buildArticleOverlay({
    drafts, episode: '1.6', slug: chinaSlug, previousSlug: romeSlug,
    previous: { drafts: rome, pages: buildRomeOverlay(rome) },
    figureHtml: (block, locale) => figureHtml(block, locale, figures),
    styles: '.history-preview-missing { padding: 28px 16px; text-align: center; border: 1px solid #dedad3; }',
  });
  return { drafts, pages, assets: new Map([...assets, ...[...figures.values()].map(({ href, bytes }) => [href, bytes])]) };
}

export function startChinaPreview({ handoffDir, romeDir, assetDir, port = 38966 }) {
  const { pages, assets } = chinaPreviewBundle({ handoffDir, romeDir, assetDir });
  return startHistoryPreview({ pages, assets, port, entry: '/science/' + chinaSlug, label: 'Episode 1.6 preview' });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , handoffDir, romeDir, assetDir, port = '38966'] = process.argv;
  if (!handoffDir || !romeDir || !assetDir || !/^\d+$/.test(port)) {
    throw new Error('Usage: node tools/history-china-preview.mjs <China handoff> <Rome handoff> <local image directory> [port]');
  }
  startChinaPreview({ handoffDir, romeDir, assetDir, port: Number(port) });
}
