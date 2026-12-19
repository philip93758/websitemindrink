import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const episodes = new Map([
  [1, 'science/who-invented-alcohol.html'],
  [2, 'science/mesopotamia-beer-written-records.html'],
  [3, 'science/egypt-drinking-with-the-gods.html'],
  [4, 'science/greece-wine-and-the-human-mind.html'],
  [7, 'science/japan-and-the-shared-cup.html'],
]);
const labels = {
  en: ['In this article', 'Back to passage', 'Published episodes', 'Current episode'],
  de: ['In diesem Artikel', 'Zurück zur Textstelle', 'Veröffentlichte Folgen', 'Aktuelle Folge'],
  es: ['En este artículo', 'Volver al pasaje', 'Episodios publicados', 'Episodio actual'],
  fr: ['Dans cet article', 'Revenir au passage', 'Épisodes publiés', 'Épisode en cours'],
  id: ['Dalam artikel ini', 'Kembali ke teks', 'Episode yang sudah terbit', 'Episode saat ini'],
  it: ['In questo articolo', 'Torna al passaggio', 'Episodi pubblicati', 'Episodio attuale'],
  ja: ['この記事の目次', '本文に戻る', '公開済みのエピソード', '現在のエピソード'],
  pt: ['Neste artigo', 'Voltar ao trecho', 'Episódios publicados', 'Episódio atual'],
};
const route = (locale, index) => (locale === 'en' ? '' : locale + '/') + episodes.get(index);
const read = (file) => readFileSync(resolve(root, file), 'utf8');
const title = (page) => page.match(/<h1 class="history-title">([^<]+)<\/h1>/)[1];

// Keep the page frame separate from the imported article and its editorial checks.
export function historyNavigation(page, locale, episode) {
  const [contents, back, series, current] = labels[locale];
  const indent = '\n                ';
  const label = page.match(/class="history-series-label">([^<]+)</)[1];
  const rows = [...episodes.keys()].map((index) => {
    const file = route(locale, index);
    const number = `<span>1.${index}</span>`;
    return episode === index
      ? `<div aria-current="page">${number}<span>${title(page)}<small>${current}</small></span></div>`
      : `<a href="/${file}">${number}<span>${title(read(file))}</span></a>`;
  });
  const menu = (kind, summary, name, items) =>
    [
      `<details class="history-${kind}">`,
      `    <summary>${summary}</summary>`,
      `    <nav aria-label="${name}">`,
      ...items.map((item) => '        ' + item),
      '    </nav>',
      '</details>',
    ].join(indent);
  const links = [];
  page = page.replace(/<h2(?: id="([^"]+)")?(?: tabindex="-1")?>(.*?)<\/h2>/g, (_, id, text) => {
    const target = id || (links.length === 4 ? 'references-title' : 'part-' + (links.length + 1));
    if (!id && page.includes(`id="${target}"`)) throw Error('Duplicate heading: ' + target);
    links.push(`<a href="#${target}">${text}</a>`);
    return `<h2 id="${target}" tabindex="-1">${text}</h2>`;
  });
  if (links.length !== (episode === 2 ? 4 : 5))
    throw Error('Check history headings: ' + locale + episode);
  const intro =
    episode === 1
      ? /<p class="history-meta">[^]*?<\/p>/
      : /<div class="history-standfirst">[^]*?<\/div>/;
  page = page
    .replace(
      /<details class="history-episodes">[^]*?<\/details>|<p class="history-series-label">[^<]+<\/p>/,
      () => menu('episodes', `<span class="history-series-label">${label}</span>`, series, rows),
    )
    .replace(/\n                <details class="history-contents">[^]*?<\/details>/, '')
    .replace(intro, (text) => text + indent + menu('contents', contents, contents, links));
  if (!page.includes('class="history-contents"')) throw Error('Missing introduction');
  const assets = `<link rel="stylesheet" href="/assets/history-navigation.css?v=1">
    <script defer src="/scripts/history-navigation.js?v=1" data-return="${back}"></script>`;
  return page.includes('/scripts/history-navigation.js')
    ? page
    : page.replace(/<link rel="stylesheet" href="\/styles.css[^>]*>/, (tag) => tag + '\n    ' + assets);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const locale of Object.keys(labels))
    for (const episode of episodes.keys()) {
      const file = route(locale, episode);
      const original = read(file);
      const page = historyNavigation(original.replaceAll('\r\n', '\n'), locale, episode);
      if (page === original.replaceAll('\r\n', '\n')) continue;
      if (!process.argv.includes('--write')) throw Error('Stale navigation: ' + file);
      writeFileSync(
        resolve(root, file),
        original.includes('\r\n') ? page.replaceAll('\n', '\r\n') : page,
      );
    }
}
