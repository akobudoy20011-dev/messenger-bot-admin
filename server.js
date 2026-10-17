import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const DIST = resolve(ROOT, 'dist');
const PORT = Number(process.env.PORT || 10000);
const BODY_LIMIT = 2 * 1024 * 1024;
const API_TIMEOUT_MS = 20_000;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

function apiBaseFor(botId) {
  const key = 'VITE_BOT_' + botId + '_API';
  const configured = process.env[key] || (botId === 'A' ? 'https://mess-bot-volq.onrender.com' : '');
  if (!configured) return null;
  let url;
  try { url = new URL(configured); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname) return null;
  return url;
}

function json(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(payload));
}

async function proxyApi(req, res, url) {
  const match = /^\/bot-api\/(A|B)(\/.*)?$/i.exec(url.pathname);
  if (!match) return false;
  const botId = match[1].toUpperCase();
  const targetBase = apiBaseFor(botId);
  if (!targetBase) {
    json(res, 503, { ok: false, error: 'Bot ' + botId + ' API URL is not configured on the dashboard service.' });
    return true;
  }
  const suffix = match[2] || '/';
  if (suffix !== '/health' && !suffix.startsWith('/api/dashboard/')) {
    json(res, 404, { ok: false, error: 'This dashboard proxy route is not available.' });
    return true;
  }
  if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(req.method || 'GET')) {
    json(res, 405, { ok: false, error: 'Method not allowed.' });
    return true;
  }

  let body;
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method || 'GET')) {
    const chunks = [];
    let size = 0;
    try {
      for await (const chunk of req) {
        size += chunk.length;
        if (size > BODY_LIMIT) {
          json(res, 413, { ok: false, error: 'Request body exceeds the 2 MB dashboard limit.' });
          return true;
        }
        chunks.push(chunk);
      }
      body = Buffer.concat(chunks);
    } catch {
      json(res, 400, { ok: false, error: 'Could not read the dashboard request body.' });
      return true;
    }
  }

  const target = new URL(suffix + url.search, targetBase);
  const headers = new Headers();
  const contentType = req.headers['content-type'];
  const accept = req.headers.accept;
  const dashboardKey = req.headers['x-eclipse-dashboard-key'];
  if (typeof contentType === 'string') headers.set('content-type', contentType);
  if (typeof accept === 'string') headers.set('accept', accept);
  if (typeof dashboardKey === 'string' && dashboardKey.length <= 4096) headers.set('x-eclipse-dashboard-key', dashboardKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    // Do not forward browser Origin, cookies, or arbitrary headers.
    // The upstream API still validates the user's dashboard key.
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body: body && body.length ? body : undefined,
      redirect: 'manual',
      signal: controller.signal,
    });
    const responseHeaders = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    const upstreamType = upstream.headers.get('content-type');
    if (upstreamType) responseHeaders['content-type'] = upstreamType;
    res.writeHead(upstream.status, responseHeaders);
    if (req.method === 'HEAD' || upstream.status === 204 || upstream.status === 304) res.end();
    else res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    const code = String(error?.cause?.code || error?.code || error?.name || 'UPSTREAM_ERROR');
    const safeCode = /^(AbortError|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|TypeError)$/.test(code)
      ? code
      : 'UPSTREAM_ERROR';
    console.error('[dashboard-proxy] Bot ' + botId + ' upstream request failed: ' + safeCode);
    json(res, 502, {
      ok: false,
      error: safeCode === 'AbortError' || safeCode === 'ETIMEDOUT' || safeCode === 'UND_ERR_CONNECT_TIMEOUT' || safeCode === 'UND_ERR_HEADERS_TIMEOUT'
        ? 'The selected bot API timed out (' + safeCode + '). Check the service status and try again.'
        : 'The dashboard could not reach the selected bot API (' + safeCode + ').',
    });
  } finally {
    clearTimeout(timeout);
  }
  return true;
}

async function serveStatic(req, res, url) {
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch {
    json(res, 400, { ok: false, error: 'Invalid URL path.' });
    return;
  }
  const candidate = resolve(DIST, '.' + pathname);
  if (candidate !== DIST && !candidate.startsWith(DIST + sep)) {
    json(res, 403, { ok: false, error: 'Forbidden.' });
    return;
  }
  let file = candidate;
  try {
    const info = await stat(file);
    if (info.isDirectory()) file = resolve(file, 'index.html');
  } catch {
    file = resolve(DIST, 'index.html');
  }
  try {
    const content = await readFile(file);
    const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'content-type': type,
      'cache-control': extname(file).toLowerCase() === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
    });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch {
    json(res, 404, { ok: false, error: 'Dashboard asset not found.' });
  }
}

const server = createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url || '/', 'http://localhost'); } catch {
    json(res, 400, { ok: false, error: 'Invalid request URL.' });
    return;
  }
  if (req.method === 'OPTIONS' && url.pathname.startsWith('/bot-api/')) {
    res.writeHead(204, { 'cache-control': 'no-store', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS', 'access-control-allow-headers': 'Content-Type, X-ECLIPSE-DASHBOARD-KEY' });
    res.end();
    return;
  }
  if (await proxyApi(req, res, url)) return;
  if (!['GET', 'HEAD'].includes(req.method || 'GET')) {
    json(res, 405, { ok: false, error: 'Method not allowed.' });
    return;
  }
  await serveStatic(req, res, url);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('[dashboard] Listening on port ' + PORT + '; Bot A API ' + (apiBaseFor('A') ? 'configured' : 'missing') + '; Bot B API ' + (apiBaseFor('B') ? 'configured' : 'missing') + '.');
});
