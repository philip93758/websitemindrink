// Read the handoff and approved source images in place. Only serve loopback pages.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { escapeHtml } from '../scripts/sync-history-episode12-content.js';
import { episode13Inline } from '../scripts/sync-history-episode13-content.js';
import { buildArticleOverlay, jpegSize, loadPreviewArticles } from './history-article-preview.mjs';
import { chinaPreviewBundle, chinaSlug } from './history-china-preview.mjs';
import { startHistoryPreview } from './history-preview-server.mjs';

export const japanSlug = 'japan-and-the-shared-cup.html';
const editions = { en: 'V3', fr: 'V2', de: 'V2', es: 'V2', pt: 'V2', it: 'V2', ja: 'V2', id: 'V2' };
export const japanFigures = {
  senju: {
    record: 'https://jmapps.ne.jp/adachitokyo/det.html?data_id=1075',
    image: 'https://ibmuseum.mapps.ne.jp/files/adachitokyo/media_files/large/9195.jpg',
    sha256: '85db2f69a5e7faa8a3b51cfffa8e1fb920b8a736fd2f15f79dd4968bf31d7f22',
    position: '0.0',
  },
  'white-sake': {
    record: 'https://mokkanko.nabunken.go.jp/ja/6AACVS15000416',
    image: 'https://mokkanko.nabunken.go.jp/data/mokkan/6AACVS15/L/000416.jpg',
    sha256: '63a93fe0c93ef1297ba794c8897c64b6d557c62479a1fb5b0b8b255c114bd685',
    position: '1.2',
  },
  'sake-feast': {
    record: 'https://ndlsearch.ndl.go.jp/books/R100000039-I2541767',
    image: 'https://dl.ndl.go.jp/api/iiif/2541767/R0000015/260,420,6600,2460/1460,/0/default.jpg',
    sha256: 'abb269170d6899ba9ca5aaba24b4e50db905d61160e2cc77c48b48b91d5f75a4',
    position: '3.1',
  },
};

const figureCopy = {
  en: [
    'An attendant pours sake as two seated contestants lift wide, shallow cups in front of the spectators.',
    'The characters 白酒 are written in dark ink down the upper half of a narrow wooden tag.',
    'In a room with painted screens, a guest dances while others sit beside individual trays.',
    'Detail 1 supplied by the Adachi Historical Museum.', 'Cropped by Mindrink from scan 15.',
  ],
  fr: [
    'Un homme verse le saké. Devant les spectateurs, deux concurrents assis lèvent de larges coupes peu profondes.',
    'Sur la partie supérieure d’une étroite étiquette en bois, les caractères 白酒 se lisent de haut en bas à l’encre noire.',
    'Dans une salle ornée de paravents peints, un convive danse devant les autres, assis près de leurs plateaux.',
    'Détail nº 1 fourni par le musée historique d’Adachi.', 'Recadrage par Mindrink de la vue nº 15.',
  ],
  de: [
    'Ein Mann schenkt Sake ein. Vor den Zuschauern heben zwei sitzende Teilnehmer flache, breite Schalen.',
    'Oben auf einem schmalen Holzetikett stehen die Zeichen 白酒 in dunkler Tusche untereinander.',
    'Vor bemalten Stellwänden tanzt ein Gast, während die anderen an ihren Tabletts sitzen.',
    'Bildausschnitt 1 des Historischen Museums Adachi.', 'Ausschnitt aus Scan 15, ausgewählt von Mindrink.',
  ],
  es: [
    'Un sirviente vierte sake mientras dos participantes sentados levantan unas copas anchas y poco profundas ante el público.',
    'Los caracteres 白酒, escritos en tinta oscura, se leen de arriba abajo en la mitad superior de una estrecha etiqueta de madera.',
    'En una sala con biombos pintados, un invitado baila y los demás están sentados junto a sus bandejas.',
    'Detalle 1 facilitado por el Museo Histórico de Adachi.', 'Recorte de la imagen 15 realizado por Mindrink.',
  ],
  pt: [
    'Um homem serve saqué enquanto dois concorrentes sentados erguem taças largas e rasas perante o público.',
    'Na metade superior de uma etiqueta estreita de madeira, os caracteres 白酒 estão escritos a tinta escura, um por baixo do outro.',
    'Numa sala com biombos pintados, um convidado dança enquanto os outros estão sentados junto dos seus tabuleiros.',
    'Pormenor 1 cedido pelo Museu Histórico de Adachi.', 'Recorte da imagem 15 por Mindrink.',
  ],
  it: [
    'Un inserviente versa il sakè mentre due concorrenti seduti alzano coppe larghe e basse davanti al pubblico.',
    'Sulla metà superiore di una stretta etichetta di legno si leggono, uno sotto l’altro, i caratteri 白酒 tracciati a inchiostro scuro.',
    'In una sala con paraventi dipinti, un ospite danza mentre gli altri siedono davanti ai loro vassoi.',
    'Particolare 1 fornito dal Museo storico di Adachi.', 'Ritaglio della scansione 15 a cura di Mindrink.',
  ],
  ja: [
    '見物人が見守る中、座った二人が大きな平盃を掲げ、給仕が酒を注いでいる。',
    '細長い木簡の上半分に「白酒」の二文字が墨で縦に書かれている。',
    '絵を描いた屏風の前で客の一人が踊り、ほかの客はそれぞれの膳の前に座っている。',
    '足立区立郷土博物館提供「闘飲図」部分１。', '国立国会図書館デジタルコレクションの15コマ目からMindrinkが切り抜き。',
  ],
  id: [
    'Seorang pelayan menuangkan sake saat dua peserta yang duduk mengangkat cawan lebar dan dangkal di hadapan para penonton.',
    'Di bagian atas label kayu yang ramping, dua aksara 白酒 ditulis dengan tinta gelap dari atas ke bawah.',
    'Seorang tamu menari di ruangan bersekat lukis. Tamu lain duduk menghadap baki masing-masing.',
    'Detail 1 dari Museum Sejarah Adachi.', 'Gambar dipotong oleh Mindrink dari hasil pindai ke-15.',
  ],
};

export function parseJapan(source, locale) {
  const clean = source.replaceAll('\r\n', '\n').trim()
    .replace(/^<!-- section:(?:feast|pleasures|limits|conclusion) -->[ \t]*$/gm, '');
  const [, title, body] = clean.match(/^# ([^\n]+)\n([^]+)$/) ?? [];
  const parts = body?.split(/^## /m);
  if (!title || parts?.length !== 6 || /<!--|!\[|^# |^#{4,} /m.test(body)) {
    throw new Error(`Unexpected Japan article structure: ${locale}`);
  }
  const figures = [];
  let quotes = 0;
  function blocks(text, part) {
    let subsection = 0;
    const result = text.trim().split(/\n(?:[ \t]*\n)+/).map(raw => {
      const value = raw.trim().replace(/\n/g, ' ');
      if (value.startsWith('### ')) {
        subsection++;
        return { type: 'heading', text: value.slice(4) };
      }
      const position = `${part}.${subsection}`;
      if (value.startsWith('> ')) {
        if (position !== '2.1' || !value.endsWith('[7]')) throw new Error(`Unexpected Tabito quotation: ${locale}`);
        quotes++;
        return { type: 'quote', text: value.slice(2) };
      }
      const key = Object.keys(japanFigures).find(id => value.includes(`](${japanFigures[id].record})`));
      if (!key) return { type: 'paragraph', text: value };
      if (position !== japanFigures[key].position || !value.startsWith('*') || !value.endsWith('*')) {
        throw new Error(`Misplaced Japan figure ${key}: ${locale}`);
      }
      figures.push(key);
      return { type: 'figure', key, text: value.slice(1, -1) };
    });
    if (subsection !== (part > 0 && part < 4 ? 3 : 0)) throw new Error(`Unexpected subsection count: ${locale}`);
    return result;
  }

  const intro = blocks(parts.shift(), 0);
  const [referencesHeading, ...sources] = parts.pop().split('\n');
  const sections = parts.map((part, i) => {
    const [heading, ...lines] = part.split('\n');
    return { heading, blocks: blocks(lines.join('\n'), i + 1) };
  });
  const refs = sources.join('\n').trim().split(/\n(?=\[\d+\] )/).map((entry, i) => {
    const [, number, content] = entry.trim().match(/^\[(\d+)\] ([^]+)$/) ?? [];
    if (+number !== i + 1 || !content) throw new Error(`Unordered Japan reference ${i + 1}: ${locale}`);
    return content.replaceAll('\n', ' ');
  });
  if (figures.join() !== Object.keys(japanFigures).join() || quotes !== 1 || refs.length !== 15 ||
      !sections.at(-1).blocks.at(-1)?.text || (clean.match(/\]\(https?:\/\//g) || []).length !== 35) {
    throw new Error(`Incomplete Japan figures, quotation, links or references: ${locale}`);
  }
  return { title, intro, sections, refs, referencesHeading };
}

export function loadJapan(handoffDir) {
  return loadPreviewArticles(handoffDir, {
    episode: '1.7', editions, referenceCount: 15, parse: parseJapan,
    validate(manifest) {
      if (manifest.publication_authorized !== false || manifest.status !== 'LOCAL_PREVIEW_HUMAN_APPROVAL_PENDING') {
        throw new Error('Expected the local-only Japan preview handoff');
      }
    },
  });
}


function figureHtml({ key, text }, locale, figures) {
  const { href, width, height } = figures.get(key);
  const copy = figureCopy[locale];
  const lead = key === 'senju';
  const classes = ['history-figure', lead && 'history-figure--lead', height > width && 'history-figure--portrait'].filter(Boolean).join(' ');
  const alt = copy[Object.keys(japanFigures).indexOf(key)];
  const credit = lead ? copy[3] : key === 'sake-feast' ? copy[4] : '奈良文化財研究所 · CC BY-SA 4.0 · https://creativecommons.org/licenses/by-sa/4.0/';
  return `<figure class="${classes}" data-illustration="${key}">
    <img src="${href}" width="${width}" height="${height}" style="--history-image-ratio: ${width} / ${height}" alt="${escapeHtml(alt)}" ${lead ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'} decoding="async">
    <figcaption>${episode13Inline(text, locale, false)} <span class="history-image-credit">${escapeHtml(credit)}</span></figcaption>
  </figure>`;
}

const styles = `
  .history-copy blockquote { margin: 1.8em 0; padding-inline-start: clamp(1rem, 3vw, 1.6rem); border-inline-start: 2px solid #aa7348; }
  .history-copy blockquote p { margin: 0; font: italic 1.16em/1.65 Georgia, 'Times New Roman', serif; }
  .history-copy blockquote:lang(ja) p { font-family: 'Yu Mincho', 'Hiragino Mincho ProN', serif; font-style: normal; line-height: 1.9; }
  .history-image-credit { display: block; overflow-wrap: anywhere; }
`;

export function japanPreviewBundle({ handoffDir, chinaDir, romeDir, assetDir, chinaAssetDir }) {
  const drafts = loadJapan(handoffDir);
  const previous = chinaPreviewBundle({ handoffDir: chinaDir, romeDir, assetDir: chinaAssetDir });
  const assets = new Map(previous.assets);
  const figures = new Map();
  for (const [key, { sha256 }] of Object.entries(japanFigures)) {
    const bytes = readFileSync(join(assetDir, `${key}.jpg`));
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`Japan image hash mismatch: ${key}`);
    const href = `/assets/history-episode-1-7-preview/${key}.jpg`;
    figures.set(key, { href, ...jpegSize(bytes, key) });
    assets.set(href, bytes);
  }
  const pages = buildArticleOverlay({
    drafts, episode: '1.7', slug: japanSlug, previousSlug: chinaSlug, previous, styles,
    figureHtml: (block, locale) => figureHtml(block, locale, figures),
  });
  return { drafts, pages: new Map([...previous.pages, ...pages]), assets };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , handoffDir, chinaDir, romeDir, assetDir, chinaAssetDir, port = '38967'] = process.argv;
  if (!handoffDir || !chinaDir || !romeDir || !assetDir || !chinaAssetDir || !/^\d+$/.test(port)) {
    throw new Error('Usage: node tools/history-japan-preview.mjs <Japan handoff> <China handoff> <Rome handoff> <Japan images> <China images> [port]');
  }
  startHistoryPreview({
    ...japanPreviewBundle({ handoffDir, chinaDir, romeDir, assetDir, chinaAssetDir }),
    port: Number(port), entry: '/science/' + japanSlug, label: 'Episode 1.7 preview',
  });
}
