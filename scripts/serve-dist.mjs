// Minimal static server for dist/ that mirrors how Vercel serves this site
// (vercel.json: cleanUrls, trailingSlash: false, permanent redirects, 404.html).
// Used by tests/browser.test.mjs and scripts/lighthouse.mjs.
//
//   node scripts/serve-dist.mjs [port]
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat, readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const DIST = join(ROOT, 'dist');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

async function isFile(p) {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
}

async function loadRedirects() {
  try {
    const cfg = JSON.parse(await readFile(join(ROOT, 'vercel.json'), 'utf8'));
    return new Map((cfg.redirects || []).map((r) => [r.source, r]));
  } catch {
    return new Map();
  }
}

/** Resolve a URL path to a file in dist/, the way Vercel's cleanUrls does. */
export async function resolvePath(pathname) {
  const safe = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  const base = join(DIST, safe);
  if (!base.startsWith(DIST)) return null;
  const candidates = safe.endsWith('/') ? [join(base, 'index.html')] : [base, base + '.html', join(base, 'index.html')];
  for (const c of candidates) if (await isFile(c)) return c;
  return null;
}

function cacheControl(pathname) {
  if (pathname.startsWith('/assets/') || pathname.startsWith('/_astro/')) return 'public, max-age=31536000, immutable';
  return 'public, max-age=0, must-revalidate';
}

async function send(req, res, file, status = 200, pathname = '/') {
  const info = await stat(file);
  const type = TYPES[extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': cacheControl(pathname) };
  const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
  if (range && status === 200) {
    let start = range[1] === '' ? info.size - Number(range[2]) : Number(range[1]);
    let end = range[1] !== '' && range[2] !== '' ? Number(range[2]) : info.size - 1;
    if (start < 0) start = 0;
    if (end >= info.size) end = info.size - 1;
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${info.size}` });
      return res.end();
    }
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${info.size}`, 'Content-Length': end - start + 1 });
    if (req.method === 'HEAD') return res.end();
    return createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(status, { ...headers, 'Content-Length': info.size });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).pipe(res);
}

export async function listen(port = 0, host = '127.0.0.1') {
  const redirects = await loadRedirects();
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      let { pathname } = url;

      const redirect = redirects.get(pathname);
      if (redirect) {
        res.writeHead(redirect.permanent ? 308 : 307, { Location: redirect.destination });
        return res.end();
      }
      // trailingSlash: false
      if (pathname.length > 1 && pathname.endsWith('/')) {
        res.writeHead(308, { Location: pathname.replace(/\/+$/, '') + url.search });
        return res.end();
      }
      // cleanUrls: /about.html -> /about
      if (pathname.endsWith('.html')) {
        const clean = pathname.replace(/(\/index)?\.html$/, '') || '/';
        res.writeHead(308, { Location: clean + url.search });
        return res.end();
      }

      const file = await resolvePath(pathname === '/' ? '/index.html' : pathname);
      if (file) return send(req, res, file, 200, pathname);
      return send(req, res, join(DIST, '404.html'), 404, pathname);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end(String(err));
    }
  });
  await new Promise((ok) => server.listen(port, host, ok));
  const address = server.address();
  return { server, port: address.port, url: `http://${host}:${address.port}` };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await listen(Number(process.argv[2]) || 4173);
  console.log(`Serving dist/ at ${url}`);
}

