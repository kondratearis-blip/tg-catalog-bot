// Тестовое окружение: копия демо-данных во временной папке, поддельный Telegram, бот
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projectDir } from '../src/config.mjs';
import { FakeTelegram } from '../src/fake-telegram.mjs';
import { createBot } from '../src/handlers.mjs';
import { silentLog } from '../src/log.mjs';
import { createOrders } from '../src/orders.mjs';
import { createPhotos } from '../src/photos.mjs';
import { createSessions } from '../src/sessions.mjs';
import { createStore } from '../src/store.mjs';

export const customer = { id: 501, first_name: 'Айгерим', username: 'aigerim_test' };
export const owner = { id: 777, first_name: 'Владелец' };

// Копия shop.json и catalog.json + пустые «фото» (поддельному Telegram содержимое не важно)
export function makeTempShop({ shopPatch = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'catalog-bot-test-'));
  mkdirSync(join(root, 'catalog', 'photos'), { recursive: true });
  const shop = { ...JSON.parse(readFileSync(join(projectDir, 'shop.json'), 'utf8')), ...shopPatch };
  writeFileSync(join(root, 'shop.json'), JSON.stringify(shop));
  copyFileSync(join(projectDir, 'catalog', 'catalog.json'), join(root, 'catalog', 'catalog.json'));
  const catalog = JSON.parse(readFileSync(join(root, 'catalog', 'catalog.json'), 'utf8'));
  const photosList = [catalog.cover, ...catalog.categories.map((item) => item.photo), ...catalog.products.map((item) => item.photo)];
  for (const photo of photosList.filter(Boolean)) writeFileSync(join(root, 'catalog', photo), `photo:${photo}`);
  return root;
}

export function makeEnvironment(options = {}) {
  const root = makeTempShop(options);
  const dataDir = join(root, 'data');
  const store = createStore({
    shopPath: join(root, 'shop.json'),
    catalogPath: join(root, 'catalog', 'catalog.json'),
    backupsDir: join(dataDir, 'backups'),
    log: silentLog,
  });
  const api = new FakeTelegram();
  const sessions = createSessions(dataDir, { saveDelayMs: 1 });
  const orders = createOrders(dataDir);
  const photos = createPhotos({ store, dataDir });
  const state = { ownerId: options.withOwner === false ? null : owner.id, ownerName: 'Владелец', pairingCode: null, pairingCodeCreatedAt: null };
  const errors = [];
  const log = { ...silentLog, error: (message, details) => errors.push(`${message} ${details?.stack ?? details ?? ''}`) };
  const bot = createBot({ api, store, sessions, orders, photos, state, saveState: () => {}, log });

  const env = {
    root, dataDir, store, api, sessions, orders, photos, state, bot, errors,
    async send(user, fields) {
      const update = api.userMessage(user, typeof fields === 'string' ? { text: fields } : fields);
      await bot.handleUpdate(update);
    },
    async press(user, messageId, data) {
      const update = api.userCallback(user, messageId, data);
      if (!update) throw new Error(`Нет сообщения ${messageId}`);
      await bot.handleUpdate(update);
    },
    last: (user) => api.lastBotMessage(user.id),
    toast: (user) => api.chat(user.id).toast,
    buttons: (message) => (message?.reply_markup?.inline_keyboard ?? []).flat(),
    findButton(message, predicate) {
      return env.buttons(message).find((item) => (typeof predicate === 'string' ? item.text.includes(predicate) : predicate(item)));
    },
  };
  return env;
}
