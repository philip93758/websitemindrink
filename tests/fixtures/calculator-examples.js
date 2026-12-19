export function exampleRows(html) {
  return [...html.matchAll(/<tr role="row" data-type=[^>]+>([\s\S]*?)<\/tr>/g)].map(([, row]) => {
    const [, name, volume, abv] = row.match(/rowheader">([^<]+) <span>(\d+ mL) · ([\d.]+%)<\/span>/);
    const values = [...row.matchAll(/<\/span>([^<]+)<\/td>/g)].map((m) => m[1]);
    return [name, volume, abv, ...values];
  });
}
