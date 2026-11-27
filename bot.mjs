// Бот-каталог — универсальный Telegram-магазин. Запуск: node bot.mjs (или start-bot.cmd / start-bot-hidden.vbs)
// Страница настройки и эмулятор: http://localhost:8805
// Mini App: поднимается, если задан PUBLIC_URL в .env или передан флаг --webapp (проверка на этом компьютере)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createAdminRoutes } from './src/admin-routes.mjs';
import { createStateStore, loadConfig, projectDir, updateEnv } from './src/config.mjs';
import { openDatabase } from './src/db/database.mjs';
import { createEmulator } from './src/emulator.mjs';
import { createBot } from './src/handlers.mjs';
import { sendFile, startLocalServer } from './src/local-server.mjs';
import { createLog, registerSecret } from './src/log.mjs';
import { createOrders } from './src/orders.mjs';
import { newPairingCode, pairingCodeValid, pairingLink } from './src/owner.mjs';
import { createPhotos } from './src/photos.mjs';
import { applyProfile } from './src/profile.mjs';
import { createSessions } from './src/sessions.mjs';
import { createStore } from './src/store.mjs';
import { TelegramApi } from './src/telegram.mjs';
import { startMiniApp } from './src/webapp/index.mjs';

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
let config = loadConfig();
// Папка магазина (shop.json, catalog/) и его данные; SHOP_DIR в .env позволяет запустить другой магазин тем же кодом
const { shopDir, dataDir } = config;
mkdirSync(dataDir, { recursive: true });

const log = createLog(dataDir);
registerSecret(config.botToken);
registerSecret(config.devInitDataToken);
registerSecret(config.dataKey);
const { state, save: saveState } = createStateStore(dataDir);
const store = createStore({
  shopPath: join(shopDir, 'shop.json'),
  catalogPath: join(shopDir, 'catalog', 'catalog.json'),
  backupsDir: join(dataDir, 'backups'),
  log,
});
const database = openDatabase(dataDir);
const sessions = createSessions(dataDir, { log });
const orders = createOrders(dataDir, { database });
const photos = createPhotos({ store, dataDir });

const setupUrl = `http://localhost:${config.setupPort}`;
let api = null;
let bot = null;
let pollingGeneration = 0;
let botRunning = false;
let botError = null;

function ensurePairingCode() {
  if (state.ownerId === null && !pairingCodeValid(state)) {
    newPairingCode(state);
    saveState();
  }
}

async function refreshProfile() {
  if (!api || !botRunning) return;
  if (await applyProfile(api, state, store.shop(), log, { publicUrl: config.publicUrl })) saveState();
}

async function runPolling() {
  const generation = ++pollingGeneration;
  config = loadConfig();
  if (!config.botToken) {
    botRunning = false;
    log.info(`Жду токен бота — откройте ${setupUrl}`);
    return;
  }

  api = new TelegramApi(config.botToken);
  try {
    const me = await api.getMe();
    state.botUsername = me.username;
    state.botId = me.id;
    photos.useBot(me.id);
    saveState();
  } catch (error) {
    botRunning = false;
    if (error.code === 401) {
      botError = 'Telegram не принимает токен бота — вставьте новый.';
      log.error(botError);
      return;
    }
    botError = `Нет связи с Telegram: ${error.message}. Повторю через 30 секунд.`;
    log.warn(botError);
    await sleep(30_000);
    if (generation === pollingGeneration) runPolling();
    return;
  }

  // Вебхук от прошлого хозяина токена мешает опросу (409) — снимаем, накопленные сообщения сохраняются
  await api.call('deleteWebhook', { drop_pending_updates: false }).catch((error) => log.warn('Вебхук не снят', error.message));
  ensurePairingCode();
  bot = createBot({ api, store, sessions, orders, photos, state, saveState, log, getPublicUrl: () => config.publicUrl });
  botRunning = true;
  botError = null;
  refreshProfile().catch((error) => log.warn('Профиль не обновлён', error.message));
  log.info(`Бот @${state.botUsername} запущен`);
  if (state.ownerId === null) log.info('Владелец не привязан — ссылка на странице настройки');
  bot.retryOwnerNotifications().catch((error) => log.warn('Доотправка заказов не удалась', error.message));

  let backoffSeconds = 5;
  let lastOwner = state.ownerId;
  let lastRetry = Date.now();
  while (generation === pollingGeneration) {
    try {
      const updates = await api.getUpdates(state.updateOffset);
      if (generation !== pollingGeneration) break;
      botRunning = true;
      botError = null;
      backoffSeconds = 5;
      for (const update of updates) {
        state.updateOffset = update.update_id + 1;
        bot.handleUpdate(update);
      }
      if (updates.length) saveState();
      // Заказы, о которых владелец не узнал из-за сбоя связи, — доотправляем раз в минуту
      if (Date.now() - lastRetry > 60_000) {
        lastRetry = Date.now();
        bot.retryOwnerNotifications().catch((error) => log.warn('Доотправка заказов не удалась', error.message));
      }
      // Привязали владельца — добавим ему команду /admin
      if (state.ownerId !== lastOwner) {
        lastOwner = state.ownerId;
        refreshProfile().catch((error) => log.warn('Профиль не обновлён', error.message));
      }
    } catch (error) {
      if (generation !== pollingGeneration) break;
      botRunning = false;
      if (error.code === 401) {
        botError = 'Telegram больше не принимает токен бота — вставьте новый.';
        log.error(botError);
        break;
      }
      if (error.code === 409 && /webhook/i.test(String(error.description))) {
        await api.call('deleteWebhook', { drop_pending_updates: false }).catch(() => {});
      }
      botError = error.code === 409
        ? 'Этот бот уже получает сообщения в другом месте (ошибка 409): закройте второй запуск бота или другую программу с этим токеном.'
        : `Нет связи с Telegram: ${error.message}`;
      log.warn(botError);
      await sleep(backoffSeconds * 1000);
      backoffSeconds = Math.min(backoffSeconds * 2, 60);
    }
  }
}

function restartPolling() {
  pollingGeneration += 1;
  api?.abortPolling();
  setTimeout(() => runPolling().catch((error) => log.error('Опрос Telegram упал', error)), 300);
}

function status() {
  // Просроченная ссылка привязки на странице заменяется новой
  if (botRunning) ensurePairingCode();
  const catalog = store.catalog();
  const errors = store.errors();
  return {
    ok: true,
    botTokenSet: Boolean(config.botToken),
    botUsername: state.botUsername,
    botRunning,
    botError,
    ownerLinked: state.ownerId !== null,
    ownerName: state.ownerName,
    pairingLink: pairingLink(state),
    pairingCommand: state.pairingCode ? `/start ${state.pairingCode}` : null,
    shopName: store.shop().name,
    categories: catalog.categories.length,
    products: catalog.products.length,
    dataErrors: [...errors.shop, ...errors.catalog],
  };
}

const admin = createAdminRoutes({
  store,
  orders,
  log,
  setOrderStatus: (number, newStatus) => (bot
    ? bot.setOrderStatus(number, newStatus)
    : { ok: false, message: 'Бот не подключён к Telegram — покупатель не узнает о статусе. Сначала вставьте токен.' }),
  onShopSaved: () => refreshProfile().catch((error) => log.warn('Профиль не обновлён', error.message)),
});
const emulator = createEmulator({ store, dataDir, log });

const pageCsp = "default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

const routes = {
  ...admin.routes,
  ...emulator.routes,
  'GET /api/status': () => status(),

  'POST /api/settings': async ({ body }) => {
    // Из браузера токен может скопироваться с пробелами и переносами — убираем их
    const botToken = String(body.botToken ?? '').replace(/\s+/g, '');
    if (!botToken) return { ok: false, message: 'Поле пустое — вставьте токен.', status: status() };
    if (!/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(botToken)) {
      return { ok: false, message: 'Это не похоже на токен бота. Он выглядит так: 1234567890:AAH… — скопируйте целиком из @BotFather.', status: status() };
    }
    try {
      await new TelegramApi(botToken).getMe();
    } catch (error) {
      return {
        ok: false,
        message: error.code === 401 ? 'Telegram не принял токен — проверьте, что скопировали его целиком.' : `Нет связи с Telegram: ${error.message}`,
        status: status(),
      };
    }
    updateEnv({ BOT_TOKEN: botToken });
    config = loadConfig();
    registerSecret(config.botToken);
    log.info('Токен бота сохранён');
    restartPolling();
    return { ok: true, message: 'Токен сохранён, бот запускается…', status: status() };
  },

  'POST /api/pairing': () => {
    newPairingCode(state);
    saveState();
    return { ok: true, status: status() };
  },

  'POST /api/stop': () => {
    log.info('Остановка со страницы настройки');
    setTimeout(() => {
      sessions.flush();
      saveState();
      process.exit(0);
    }, 300);
    return { ok: true, message: 'Бот остановлен' };
  },
};

async function fallback({ url, response }) {
  if (url.pathname === '/') {
    await sendFile(response, join(projectDir, 'setup', 'index.html'), { csp: pageCsp });
    return true;
  }
  if (url.pathname === '/emulator') {
    await sendFile(response, join(projectDir, 'emulator', 'index.html'), { csp: pageCsp });
    return true;
  }
  if (url.pathname === '/avatar.png') {
    await sendFile(response, join(projectDir, 'assets', 'avatar.png')).catch(() => response.writeHead(404).end());
    return true;
  }
  return (await admin.servePhoto({ url, response })) || emulator.serve({ url, response });
}

try {
  await startLocalServer({ port: config.setupPort, routes, binaryRoutes: new Set(['/api/photo']), fallback, log });
} catch (error) {
  if (error.code === 'EADDRINUSE') {
    log.warn(`Порт ${config.setupPort} занят — бот уже запущен. Настройка: ${setupUrl}`);
    process.exit(0);
  }
  throw error;
}
log.info(`Страница настройки: ${setupUrl}  ·  эмулятор: ${setupUrl}/emulator`);
if (shopDir !== projectDir) log.info(`Магазин из папки ${shopDir}`);

// Mini App: публичный сервер (за HTTPS-прокси) — при PUBLIC_URL; локальная проверка — флаг --webapp
if (config.publicUrl || process.argv.includes('--webapp')) {
  try {
    await startMiniApp({
      getConfig: () => config,
      store,
      sessions,
      orders,
      database,
      state,
      dataDir,
      getBot: () => bot,
      getApi: () => api,
      log,
    });
  } catch (error) {
    // Занятый порт или ошибка Mini App не должны останавливать бота
    log.error(error.code === 'EADDRINUSE' ? `Mini App: порт ${config.publicPort} занят` : 'Mini App не запустился', error.code === 'EADDRINUSE' ? undefined : error);
  }
}

// Первый запуск без токена — сразу открываем страницу настройки; --emulator — открыть эмулятор
const openUrl = process.argv.includes('--emulator') ? `${setupUrl}/emulator` : !config.botToken ? setupUrl : null;
if (openUrl && !process.argv.includes('--no-browser')) {
  spawn('cmd.exe', ['/c', 'start', '', openUrl], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

// Непредвиденная ошибка не должна останавливать магазин: пишем в журнал и работаем дальше
process.on('uncaughtException', (error) => log.error('Непредвиденная ошибка', error));
process.on('unhandledRejection', (error) => log.error('Необработанная ошибка', error));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    sessions.flush();
    saveState();
    process.exit(0);
  });
}

runPolling().catch((error) => log.error('Опрос Telegram упал', error));
