// Публичный сервер Mini App (за обратным прокси с HTTPS): статика webapp/dist под /app/, фото каталога,
// API /api/app/* с проверкой initData. Всё остальное — 404. Локальная страница настройки сюда не попадает.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

// Mini App открывается внутри Telegram: в iframe на web.telegram.org или в WebView приложений
export const pageCsp = [
  "default-src 'self'",
  "script-src 'self' https://telegram.org",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ');

export class HttpError extends Error {
  constructor(status, code, message = code, details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const baseHeaders = (secure) => ({
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'geolocation=(), microphone=(), payment=(), usb=()',
  'cross-origin-resource-policy': 'same-origin',
  ...(secure ? { 'strict-transport-security': 'max-age=31536000' } : {}),
});

// 'POST /api/app/admin/orders/:number/status' → { method, pattern, keys }
export function compileRoutes(routes) {
  return Object.entries(routes).map(([key, handler]) => {
    const [method, path] = key.split(' ');
    const keys = [];
    const source = path.split('/').map((part) => {
      if (!part.startsWith(':')) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      keys.push(part.slice(1));
      return '([A-Za-z0-9_-]{1,64})';
    }).join('/');
    return { method, path, keys, handler, pattern: new RegExp(`^${source}$`) };
  });
}

function matchRoute(compiled, method, pathname) {
  let pathMatched = false;
  for (const route of compiled) {
    const match = route.pattern.exec(pathname);
    if (!match) continue;
    pathMatched = true;
    if (route.method !== method) continue;
    const params = Object.fromEntries(route.keys.map((key, index) => [key, match[index + 1]]));
    return { route, params };
  }
  return pathMatched ? { methodNotAllowed: true } : null;
}

function readBody(request, maxBytes) {
  return new Promise((resolvePromise, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => (tooLarge ? reject(new HttpError(413, 'too-large')) : resolvePromise(Buffer.concat(chunks))));
    request.on('error', reject);
  });
}

// routes — { 'GET /api/app/me': ({ auth, body, params, url, request, response }) => payload }
// publicRoutes — маршруты без авторизации (например, проверка живости)
// binaryRoutes — POST-маршруты, принимающие картинку (тело — Buffer)
export function startPublicServer({
  port,
  host = '0.0.0.0',
  publicUrl = '',
  distDir,
  routes,
  publicRoutes = new Set(),
  binaryRoutes = new Set(),
  authenticate,
  photoPath,
  log,
  maxJsonBytes = 512 * 1024,
  maxBinaryBytes = 5 * 1024 * 1024,
}) {
  const compiled = compileRoutes(routes);
  const secure = publicUrl.startsWith('https://');
  const publicHost = publicUrl ? new URL(publicUrl).host : null;
  // Порт 0 (тесты) становится известен только после запуска — список хостов обновляется в listen
  const hostsFor = (actualPort) => new Set([`localhost:${actualPort}`, `127.0.0.1:${actualPort}`, `[::1]:${actualPort}`, ...(publicHost ? [publicHost] : [])]);
  let allowedHosts = hostsFor(port);
  const distRoot = resolve(distDir);

  const sendJson = (response, status, payload) => {
    response.writeHead(status, { ...baseHeaders(secure), 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    response.end(JSON.stringify(payload));
  };

  async function sendStatic(response, path, { cache, csp = false }) {
    const content = await readFile(path);
    response.writeHead(200, {
      ...baseHeaders(secure),
      'content-type': contentTypes[extname(path).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': cache,
      ...(csp ? { 'content-security-policy': pageCsp } : {}),
    });
    response.end(content);
  }

  async function fileExists(path) {
    try {
      return (await stat(path)).isFile();
    } catch {
      return false;
    }
  }

  async function serveApp(url, response) {
    // Фото каталога раздаются и без сборки (в разработке приложение отдаёт Vite)
    const photo = url.pathname.match(/^\/app\/(photos\/[A-Za-z0-9._-]{1,80}\.(?:jpe?g|png|webp))$/i);
    if (photo) {
      const path = photoPath(photo[1]);
      if (!path) return sendJson(response, 404, { ok: false, error: 'not-found' });
      return sendStatic(response, path, { cache: 'public, max-age=3600' });
    }
    const indexPath = join(distRoot, 'index.html');
    if (!(await fileExists(indexPath))) {
      response.writeHead(503, { ...baseHeaders(secure), 'content-type': 'text/plain; charset=utf-8' });
      response.end('Mini App is not built yet: run "npm run webapp:build" in the bot folder.');
      return;
    }
    let relative;
    try {
      relative = decodeURIComponent(url.pathname.slice('/app/'.length));
    } catch {
      // Битая %-последовательность — ответ 400 без записи в журнал (иначе журнал можно забить мусором)
      return sendJson(response, 400, { ok: false, error: 'bad-path' });
    }
    if (relative && !relative.includes('\0')) {
      const candidate = resolve(distRoot, relative);
      if (candidate.startsWith(distRoot + sep) && (await fileExists(candidate))) {
        const immutable = relative.startsWith('assets/');
        return sendStatic(response, candidate, { cache: immutable ? 'public, max-age=31536000, immutable' : 'no-cache', csp: candidate.endsWith('.html') });
      }
      // Файл с расширением, которого нет, — 404; путь без расширения — экран приложения
      if (extname(relative)) return sendJson(response, 404, { ok: false, error: 'not-found' });
    }
    return sendStatic(response, indexPath, { cache: 'no-cache', csp: true });
  }

  const handler = async (request, response) => {
    try {
      if (!allowedHosts.has(String(request.headers.host ?? ''))) {
        response.writeHead(421).end();
        return;
      }
      let url;
      try {
        url = new URL(request.url, `http://${request.headers.host}`);
      } catch {
        return sendJson(response, 400, { ok: false, error: 'bad-path' });
      }
      if (url.pathname === '/' || url.pathname === '/app') {
        response.writeHead(302, { ...baseHeaders(secure), location: '/app/' });
        response.end();
        return;
      }
      if (url.pathname.startsWith('/app/')) {
        if (request.method !== 'GET' && request.method !== 'HEAD') return sendJson(response, 405, { ok: false, error: 'method' });
        await serveApp(url, response);
        return;
      }
      if (!url.pathname.startsWith('/api/app/')) return sendJson(response, 404, { ok: false, error: 'not-found' });

      const found = matchRoute(compiled, request.method, url.pathname);
      if (!found) return sendJson(response, 404, { ok: false, error: 'not-found' });
      if (found.methodNotAllowed) return sendJson(response, 405, { ok: false, error: 'method' });
      const { route, params } = found;
      const key = `${route.method} ${route.path}`;

      let auth = null;
      if (!publicRoutes.has(key)) {
        auth = authenticate(request);
        if (!auth.ok) return sendJson(response, auth.status, { ok: false, error: auth.reason === 'rate-limit' ? 'rate-limit' : 'unauthorized' });
      }

      let body = null;
      if (request.method === 'POST' || request.method === 'PUT') {
        const type = String(request.headers['content-type'] ?? '');
        const isBinary = binaryRoutes.has(key);
        const typeAllowed = isBinary ? /^image\/(jpeg|png|webp)$/.test(type) : type.startsWith('application/json');
        if (!typeAllowed) return sendJson(response, 415, { ok: false, error: 'content-type' });
        const raw = await readBody(request, isBinary ? maxBinaryBytes : maxJsonBytes);
        if (isBinary) body = raw;
        else {
          body = raw.length ? JSON.parse(raw.toString('utf8')) : {};
          if (body === null || typeof body !== 'object' || Array.isArray(body)) return sendJson(response, 400, { ok: false, error: 'bad-json' });
        }
      }

      const result = await route.handler({ auth, body, params, url, request, response });
      if (!response.headersSent) sendJson(response, 200, result ?? { ok: true });
    } catch (error) {
      if (response.headersSent) return;
      if (error instanceof HttpError) return sendJson(response, error.status, { ok: false, error: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) });
      if (error instanceof SyntaxError) return sendJson(response, 400, { ok: false, error: 'bad-json' });
      log.error('Mini App: ошибка запроса', error);
      sendJson(response, 500, { ok: false, error: 'internal' });
    }
  };

  return new Promise((resolvePromise, reject) => {
    const server = createServer(handler);
    server.headersTimeout = 20_000;
    server.requestTimeout = 60_000;
    server.once('error', reject);
    server.listen(port, host, () => {
      allowedHosts = hostsFor(server.address().port);
      resolvePromise(server);
    });
  });
}
