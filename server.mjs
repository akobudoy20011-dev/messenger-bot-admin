import { createServer } from 'node:http';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(projectRoot, 'dist');
const port = Number(process.env.PORT || 10000);
const backend = new URL(process.env.ECLIPSE_BACKEND_ORIGIN || 'https://mess-bot-42u4.onrender.com');
const mime = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.woff2':'font/woff2' };
const codePattern = /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/i;

function send(res, status, body, type='text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const PUBLIC_ORIGIN = 'https://gmeetroom.pntr.dev';

function injectMeetMetadata(html, code) {
  const title = code ? 'Meetroom | Photo submission' : 'Meetroom | Create a room link';
  const description = code
    ? 'A private Meetroom link for a one-time photo submission. Camera access starts only after you explicitly agree.'
    : 'Create a custom Meetroom link. Meetroom is an independent service and is not affiliated with Google Meet.';
  const canonical = code ? `${PUBLIC_ORIGIN}/${code}` : `${PUBLIC_ORIGIN}/gmeet`;
  const escape = (value) => value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
  return html
    .replace(/<title>[^<]*<\/title>/i, `<title>${title}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/i, `<meta name="description" content="${escape(description)}" />`)
    .replace(/<meta property="og:title" content="[^"]*"\s*\/>/i, `<meta property="og:title" content="${escape(title)}" />`)
    .replace(/<meta property="og:description" content="[^"]*"\s*\/>/i, `<meta property="og:description" content="${escape(description)}" />`)
    .replace(/<meta property="og:site_name" content="[^"]*"\s*\/>/i, '<meta property="og:site_name" content="Meetroom" />')
    .replace('</head>', `<link rel="canonical" href="${escape(canonical)}" /><meta property="og:url" content="${escape(canonical)}" /><meta name="twitter:title" content="${escape(title)}" /><meta name="twitter:description" content="${escape(description)}" /></head>`);
}

function proxyApi(req, res) {
  const transport = backend.protocol === 'https:' ? httpsRequest : httpRequest;
  const upstream = transport({
    protocol: backend.protocol, hostname: backend.hostname, port: backend.port || undefined,
    method: req.method, path: req.url, headers: { ...req.headers, host: backend.host },
  }, (response) => {
    res.writeHead(response.statusCode || 502, response.headers);
    response.pipe(res);
  });
  upstream.on('error', (error) => {
    if (!res.headersSent) send(res, 502, JSON.stringify({ error: 'Backend unavailable', detail: error.message }), 'application/json; charset=utf-8');
    else res.destroy(error);
  });
  req.pipe(upstream);
}

const server = createServer(async (req, res) => {
  if ((req.url || '').startsWith('/api/')) return proxyApi(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  const pathname = new URL(req.url || '/', 'http://localhost').pathname;
  if (pathname.includes('..')) return send(res, 400, 'Bad path');

  if (codePattern.test(pathname) || pathname === '/gmeet') {
    try {
      const html = await readFile(path.join(dist, 'index.html'), 'utf8');
      const code = codePattern.test(pathname) ? pathname.slice(1).toLowerCase() : null;
      const body = injectMeetMetadata(html, code);
      res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store' });
      return res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      return send(res, 500, 'Meetroom page unavailable');
    }
  }

  let relative;
  try { relative = decodeURIComponent(pathname).replace(/^\/+/, ''); }
  catch { return send(res, 400, 'Bad path'); }
  let file = path.resolve(dist, relative || 'index.html');
  if (!file.startsWith(dist + path.sep) && file !== path.join(dist, 'index.html')) return send(res, 403, 'Forbidden');
  try {
    const info = await stat(file);
    if (info.isDirectory()) file = path.join(file, 'index.html');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Content-Length': body.length, 'Cache-Control': file.includes(path.sep + 'assets' + path.sep) ? 'public, max-age=31536000, immutable' : 'no-cache' });
    return res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    try {
      const body = await readFile(path.join(dist, 'index.html'));
      res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-cache' });
      return res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      return send(res, 500, 'Frontend build is missing. Run npm run build first.');
    }
  }
});

server.listen(port, '0.0.0.0', () => console.log(`Meetroom + ECLIPSE dashboard listening on :${port}`));
