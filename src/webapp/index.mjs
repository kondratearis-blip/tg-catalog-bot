// Mini App магазина: сборка маршрутов покупателя и владельца, авторизация по initData, запуск публичного сервера.
import { join } from 'node:path';
import { createAgeChecks } from '../compliance/age-verification.mjs';
import { projectDir } from '../config.mjs';
import { chatText } from '../i18n.mjs';
import { createAccountRoutes } from './account-routes.mjs';
import { createAdminRoutes } from './admin-routes.mjs';
import { createAppContext, createAppRoutes } from './app-routes.mjs';
import { createAuth } from './auth.mjs';
import { createCustomers } from './customers.mjs';
import { createOrderRoutes } from './order-routes.mjs';
import { startPublicServer } from './public-server.mjs';

export const distDir = join(projectDir, 'webapp', 'dist');

// Документ не проверили за 30 дней: заказы покупателя «ждёт проверки» отменяются, ему уходит сообщение
export function expireWaitingOrders({ orders, store, getApi, log }, telegramId) {
  const waiting = orders.forUser(telegramId, 50).filter((order) => order.status === 'awaiting-age-check');
  for (const order of waiting) orders.setStatus(order.number, 'cancelled', Date.now(), { system: true });
  const api = getApi?.();
  if (api) {
    const locale = store.shop().locale === 'en' ? 'en' : 'ru';
    api.sendMessage(telegramId, chatText(locale, 'age.expired', { cancelled: waiting.length }))
      .catch((error) => log.warn('Покупатель не получил сообщение об истёкшей проверке', error.message));
  }
  return waiting.length;
}

// Маршруты и зависимости без сервера — для тестов и для startMiniApp
export function createMiniApp({ getConfig, store, sessions, orders, database, state, dataDir, getBot = () => null, getApi = () => null, log }) {
  const customers = createCustomers(database);
  const ageChecks = createAgeChecks({ database, customers, dataDir, getDataKey: () => getConfig().dataKey });
  const context = createAppContext({ store, customers, database });
  const routes = {
    ...createAppRoutes({ store, customers, context }),
    ...createOrderRoutes({ store, sessions, orders, customers, context, getBot, getApi, log }),
    ...createAccountRoutes({ customers, orders, sessions, ageChecks, database, state, context, getApi, getConfig, log }),
    ...createAdminRoutes({ store, orders, customers, ageChecks, database, getBot, getApi, log }),
  };
  const authenticate = createAuth({
    getBotToken: () => getConfig().botToken,
    getDevToken: () => getConfig().devInitDataToken,
    getPublicUrl: () => getConfig().publicUrl,
    state,
  });
  const binaryRoutes = new Set(['POST /api/app/verify', 'POST /api/app/admin/photo']);
  return { routes, authenticate, customers, ageChecks, context, binaryRoutes, publicRoutes: new Set() };
}

export async function startMiniApp(options) {
  const { getConfig, store, log } = options;
  const app = createMiniApp(options);
  const config = getConfig();
  if (config.publicUrl && config.devInitDataToken) {
    log.warn('Mini App: задан и PUBLIC_URL, и DEV_INIT_DATA_TOKEN — тестовая подпись отключена; уберите DEV_INIT_DATA_TOKEN из .env на сервере');
  }
  if (store.shop().regulated && !app.ageChecks.ready()) {
    log.warn('Mini App: DATA_KEY не задан — загрузка документов покупателей недоступна. Ключ: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"');
  }
  // Нерассмотренные документы старше 30 дней удаляются при запуске и раз в сутки;
  // заказы, ждавшие такой проверки, отменяются, покупатель получает сообщение
  const purge = () => {
    try {
      const removed = app.ageChecks.purgeExpired(Date.now(), { onExpired: (telegramId) => expireWaitingOrders(options, telegramId) });
      if (removed) log.info(`Удалено просроченных заявок на проверку документа: ${removed}`);
    } catch (error) {
      log.warn('Очистка заявок не удалась', error.message);
    }
  };
  purge();
  setInterval(purge, 24 * 60 * 60 * 1000).unref();

  const server = await startPublicServer({
    port: config.publicPort,
    host: process.env.PUBLIC_HOST || '127.0.0.1',
    publicUrl: config.publicUrl,
    distDir,
    routes: app.routes,
    publicRoutes: app.publicRoutes,
    binaryRoutes: app.binaryRoutes,
    authenticate: app.authenticate,
    photoPath: (relative) => store.photoPath(relative),
    log,
  });
  log.info(`Mini App: http://localhost:${config.publicPort}/app/${config.publicUrl ? ` · публичный адрес ${config.publicUrl}/app/` : ''}`);
  return { ...app, server };
}
