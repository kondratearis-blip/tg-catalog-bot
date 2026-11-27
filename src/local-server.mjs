// Локальный HTTP-сервер для страницы настройки и эмулятора: только 127.0.0.1,
// защита от DNS-rebinding (Host) и чужих сайтов (Origin), JSON API и раздача файлов.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

export function contentTypeFor(path) {
  return contentTypes[extname(path).toLowerCase()] ?? 'application/octet-stream';
}

export function sendJson(response, status, payload) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify(payload));
}

export async function sendFile(response, path, { cache = 'no-cache', csp } = {}) {
  const content = await readFile(path);
  const headers = {
    'content-type': contentTypeFor(path),
    'cache-control': cache,
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
  };
  if (csp) headers['content-security-policy'] = csp;
  response.writeHead(200, headers);
  response.end(content);
}

// Слишком большое тело дочитываем впустую, чтобы успеть ответить 413, а не рвать соединение
function readBody(request, maxBytes) {
  return new Promise((resolve, reject) => {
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
      if (!tooLarge) chunks.push(chunk);
    });
    request.on('end', () => {
      if (tooLarge) reject(Object.assign(new Error('Слишком большой запрос'), { status: 413 }));
      else resolve(Buffer.concat(chunks));
    });
    request.on('error', reject);
  });
}

// routes: { 'GET /api/status': async ({ url, body, request, response }) => payload | undefined }
// Если обработчик сам ответил (response.headersSent) — ничего не отправляем; иначе возвращённое уходит JSON-ом.
// binaryRoutes — POST-маршруты, принимающие картинку (тело — Buffer), остальные POST — только JSON.
export function startLocalServer({ port, routes, binaryRoutes = new Set(), fallback, log, maxJsonBytes = 512 * 1024, maxBinaryBytes = 5 * 1024 * 1024 }) {
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]);
  const allowedOrigins = new Set([...allowedHosts].map((host) => `http://${host}`));

  const handler = async (request, response) => {
    try {
      if (!allowedHosts.has(request.headers.host ?? '')) {
        response.writeHead(403).end();
        return;
      }
      const url = new URL(request.url, `http://127.0.0.1:${port}`);
      const key = `${request.method} ${url.pathname}`;
      const route = routes[key];

      if (request.method === 'POST') {
        const origin = request.headers.origin;
        const type = String(request.headers['content-type'] ?? '');
        const isBinary = binaryRoutes.has(url.pathname);
        const typeAllowed = isBinary ? /^image\/(jpeg|png|webp)$/.test(type) : type.startsWith('application/json');
        if ((origin && !allowedOrigins.has(origin)) || !typeAllowed) {
          sendJson(response, 403, { ok: false, message: 'Запрос отклонён' });
          return;
        }
        if (!route) {
          response.writeHead(404).end();
          return;
        }
        const raw = await readBody(request, isBinary ? maxBinaryBytes : maxJsonBytes);
        const body = isBinary ? raw : raw.length ? JSON.parse(raw.toString('utf8')) : {};
        if (!isBinary && (body === null || typeof body !== 'object' || Array.isArray(body))) {
          sendJson(response, 400, { ok: false, message: 'Ожидался JSON-объект' });
          return;
        }
        const result = await route({ url, body, request, response });
        if (!response.headersSent) sendJson(response, 200, result ?? { ok: true });
        return;
      }

      if (request.method === 'GET' && route) {
        const result = await route({ url, request, response });
        if (!response.headersSent) sendJson(response, 200, result ?? { ok: true });
        return;
      }
      if (request.method === 'GET' && fallback && (await fallback({ url, request, response }))) return;
      response.writeHead(404).end();
    } catch (error) {
      if (error.status === 413) {
        sendJson(response, 413, { ok: false, message: 'Файл больше 5 МБ — уменьшите картинку' });
        return;
      }
      if (error instanceof SyntaxError) {
        sendJson(response, 400, { ok: false, message: 'Неверный JSON' });
        return;
      }
      log.error('Локальная страница: ошибка', error);
      if (!response.headersSent) sendJson(response, 500, { ok: false, message: 'Внутренняя ошибка — подробности в data/logs' });
    }
  };

  return new Promise((resolve, reject) => {
    const primary = createServer(handler);
    primary.once('error', reject);
    primary.listen(port, '127.0.0.1', () => {
      const secondary = createServer(handler);
      secondary.on('error', () => {});
      secondary.listen(port, '::1');
      resolve(primary);
    });
  });
}
