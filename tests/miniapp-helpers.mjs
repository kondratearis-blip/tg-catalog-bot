// Тестовое окружение Mini App: копия демо-магазина Онтарио во временной папке, база, поддельный Telegram,
// бот (для уведомлений владельцу) и публичный сервер на свободном порту. Запросы подписываются тестовым токеном.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projectDir } from '../src/config.mjs';
import { openDatabase } from '../src/db/database.mjs';
import { FakeTelegram } from '../src/fake-telegram.mjs';
import { createBot } from '../src/handlers.mjs';
import { silentLog } from '../src/log.mjs';
import { createOrders } from '../src/orders.mjs';
import { createPhotos } from '../src/photos.mjs';
import { createSessions } from '../src/sessions.mjs';
import { createStore } from '../src/store.mjs';
import { createMiniApp } from '../src/webapp/index.mjs';
import { signInitData } from '../src/webapp/init-data.mjs';
import { startPublicServer } from '../src/webapp/public-server.mjs';

export const botToken = '123456789:TEST-token-for-mini-app-signatures_xx';
export const buyer = { id: 5001, first_name: 'Alex', language_code: 'en' };
export const otherBuyer = { id: 5002, first_name: 'Sam', language_code: 'en' };
export const owner = { id: 777, first_name: 'Owner', language_code: 'ru' };

const exampleDir = join(projectDir, 'examples', 'ontario-vape');

export function initDataFor(user, { token = botToken, authDate = Math.floor(Date.now() / 1000) } = {}) {
  return signInitData({ user, auth_date: authDate, query_id: 'test' }, token);
}

export async function makeMiniAppEnvironment({ shopPatch = null, regulatedPatch = null, catalogTransform = null, withPhotos = true, publicUrl = 'https://shop.example.test' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'miniapp-test-'));
  mkdirSync(join(root, 'catalog', 'photos'), { recursive: true });
  const shop = JSON.parse(readFileSync(join(exampleDir, 'shop.json'), 'utf8'));
  if (shopPatch) Object.assign(shop, shopPatch);
  if (regulatedPatch && shop.regulated) Object.assign(shop.regulated, regulatedPatch);
  writeFileSync(join(root, 'shop.json'), JSON.stringify(shop));
  let catalog = JSON.parse(readFileSync(join(exampleDir, 'catalog', 'catalog.json'), 'utf8'));
  if (catalogTransform) catalog = catalogTransform(catalog) ?? catalog;
  writeFileSync(join(root, 'catalog', 'catalog.json'), JSON.stringify(catalog));
  if (withPhotos) {
    const sources = [catalog.cover, ...catalog.categories.map((item) => item.photo), ...catalog.products.map((item) => item.photo)];
    for (const photo of sources.filter(Boolean)) {
      const realPath = join(exampleDir, 'catalog', photo);
      try {
        copyFileSync(realPath, join(root, 'catalog', photo));
      } catch {
        writeFileSync(join(root, 'catalog', photo), Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
      }
    }
  }

  const dataDir = join(root, 'data');
  const errors = [];
  const log = { ...silentLog, error: (message, details) => errors.push(`${message} ${details?.stack ?? details ?? ''}`) };
  const store = createStore({ shopPath: join(root, 'shop.json'), catalogPath: join(root, 'catalog', 'catalog.json'), backupsDir: join(dataDir, 'backups'), log });
  const database = openDatabase(dataDir);
  const sessions = createSessions(dataDir, { saveDelayMs: 1 });
  const orders = createOrders(dataDir, { database });
  const photos = createPhotos({ store, dataDir, persist: false });
  const api = new FakeTelegram({ botUsername: 'northline_test_bot' });
  const state = { ownerId: owner.id, ownerName: 'Owner', pairingCode: null, pairingCodeCreatedAt: null };
  const bot = createBot({ api, store, sessions, orders, photos, state, saveState: () => {}, log, getPublicUrl: () => publicUrl });
  const config = { botToken, devInitDataToken: '', publicUrl: '', dataKey: Buffer.alloc(32, 7).toString('base64'), publicPort: 0 };
  const app = createMiniApp({ getConfig: () => config, store, sessions, orders, database, state, getBot: () => bot, getApi: () => api, log, dataDir });
  const server = await startPublicServer({
    port: 0,
    host: '127.0.0.1',
    distDir: join(root, 'dist-missing'),
    routes: app.routes,
    publicRoutes: app.publicRoutes,
    binaryRoutes: app.binaryRoutes,
    authenticate: app.authenticate,
    photoPath: (relative) => store.photoPath(relative),
    log,
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  const env = {
    root, dataDir, store, database, sessions, orders, api, state, bot, app, server, base, errors, config,
    // Запрос к API от имени пользователя; user: null — без авторизации
    async request(path, { method = 'GET', body, user = buyer, headers = {}, raw = null, contentType } = {}) {
      const finalHeaders = { ...headers };
      if (user) finalHeaders.authorization = `tma ${initDataFor(user)}`;
      let payload;
      if (raw) {
        payload = raw;
        finalHeaders['content-type'] = contentType ?? 'image/jpeg';
      } else if (body !== undefined) {
        payload = JSON.stringify(body);
        finalHeaders['content-type'] = 'application/json';
      }
      const response = await fetch(`${base}${path}`, { method, headers: finalHeaders, body: payload });
      const text = await response.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
      return { status: response.status, headers: response.headers, json, text };
    },
    async passGate(user = buyer, province = 'ON', birthDate = '1990-05-01') {
      return env.request('/api/app/gate', { method: 'POST', body: { province, birthDate }, user });
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
  return env;
}
