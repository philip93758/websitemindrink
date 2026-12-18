import { createReadStream, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';

export const historyPreviewRoot = realpathSync(join(import.meta.dirname, '..'));
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

function previewHtml(html) {
  html = html.replace(/<meta name="robots"[^>]+>\s*/g, '')
    .replace(/<script[^>]+src="\/scripts\/analytics\.js[^"]*"[^>]*><\/script>/g, '');
  // The mobile menu is fixed 61px below the top. Keep every locale reachable on short screens.
  return html.replace('<head>', `<head>
    <meta name="robots" content="noindex, nofollow">
    <style>
      @media (max-width: 767px) {
        .header .nav.active {
          max-height: calc(100vh - 61px);
          max-height: calc(100dvh - 61px);
          overflow-y: auto;
          overscroll-behavior: contain;
        }
      }
    </style>`);
}

export function startHistoryPreview({ pages, assets = new Map(), port, entry, label }) {
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; frame-ancestors 'none'");
    try {
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
      const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      const asset = assets.get(path);
      if (asset) {
        res.writeHead(200, { 'Content-Type': types[extname(path)], 'Content-Length': asset.length });
        res.end(req.method === 'HEAD' ? undefined : asset);
        return;
      }
      let html = pages.get(path);
      const name = path.endsWith('/') ? path + 'index.html' : path;
      const ext = extname(name);
      if (!html) {
        if (!types[ext] || !/^\/[a-zA-Z0-9._/-]+$/.test(name) || name.includes('//') ||
            name.split('/').some(part => part.startsWith('.')) ||
            /^\/(?:docs|tools|tests|node_modules)\//i.test(name) || name === '/scripts/analytics-config.js') {
          res.writeHead(404).end(); return;
        }
        const file = realpathSync(join(historyPreviewRoot, name));
        if (!file.startsWith(historyPreviewRoot + sep) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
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
  server.listen(port, '127.0.0.1', () => console.log(`${label}: http://127.0.0.1:${server.address().port}${entry}`));
  return server;
}
