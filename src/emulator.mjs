// Эмулятор: настоящая логика бота на поддельном Telegram. Покупатель и владелец — два «телефона» на странице.
// Данные отдельно от настоящего бота: <data>/emulator/.
import { join } from 'node:path';
import { FakeTelegram } from './fake-telegram.mjs';
import { createBot } from './handlers.mjs';
import { sendFile } from './local-server.mjs';
import { createOrders } from './orders.mjs';
import { createPhotos } from './photos.mjs';
import { createSessions } from './sessions.mjs';

const users = {
  customer: { id: 2, first_name: 'Айгерим', username: 'aigerim_demo' },
  owner: { id: 1, first_name: 'Владелец' },
};
const demoPhone = '+996 555 123 456';
const demoLocation = { latitude: 42.8746, longitude: 74.6122 };

export function createEmulator({ store, dataDir, log }) {
  const emulatorDir = join(dataDir, 'emulator');
  const api = new FakeTelegram({ botUsername: 'demo_shop_bot', botName: store.shop().name });
  const sessions = createSessions(emulatorDir, { log });
  const orders = createOrders(emulatorDir);
  const photos = createPhotos({ store, dataDir: emulatorDir, persist: false });
  const state = { ownerId: users.owner.id, ownerName: 'Владелец', pairingCode: null, pairingCodeCreatedAt: null };
  const bot = createBot({ api, store, sessions, orders, photos, state, saveState: () => {}, log });

  function photoUrl(sizes) {
    const fileId = sizes?.at(-1)?.file_id;
    const file = fileId ? api.photoFile(fileId) : null;
    if (!file) return null;
    return file.url ?? `/emulator/photo/${encodeURIComponent(fileId)}`;
  }

  function view(user) {
    const chat = api.chat(user.id);
    return {
      user: { name: user.first_name },
      messages: api.visible(user.id).map((message) => ({
        id: message.message_id,
        outgoing: Boolean(message.outgoing),
        date: message.date,
        text: message.text ?? null,
        caption: message.caption ?? null,
        html: message.parse_mode === 'HTML',
        photo: message.photo ? photoUrl(message.photo) : null,
        buttons: message.reply_markup?.inline_keyboard ?? [],
        contact: message.contact?.phone_number ?? null,
        location: message.location ? `${message.location.latitude}, ${message.location.longitude}` : null,
        edited: Boolean(message.edited),
      })),
      keyboard: chat.replyKeyboard ? { rows: chat.replyKeyboard.keyboard, collapsed: chat.keyboardCollapsed, placeholder: chat.replyKeyboard.input_field_placeholder ?? '' } : null,
      toast: chat.toast,
    };
  }

  const snapshot = () => ({
    ok: true,
    version: api.version,
    shopName: store.shop().name,
    botUsername: api.bot.username,
    customer: view(users.customer),
    owner: view(users.owner),
  });

  // Долгий опрос: ждём изменений до 25 секунд
  function waitForChange(since) {
    if (api.version > since) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        api.listeners.delete(done);
        resolve();
      };
      const timer = setTimeout(done, 25_000);
      api.listeners.add(done);
    });
  }

  const pickUser = (who) => (who === 'owner' ? users.owner : users.customer);

  const routes = {
    'GET /api/emulator/state': async ({ url }) => {
      await waitForChange(Number(url.searchParams.get('since') ?? -1));
      return snapshot();
    },
    'POST /api/emulator/send': async ({ body }) => {
      const user = pickUser(body.who);
      let fields;
      if (body.contact) fields = { contact: { phone_number: demoPhone, first_name: user.first_name, user_id: user.id } };
      else if (body.location) fields = { location: demoLocation };
      else {
        const text = String(body.text ?? '').slice(0, 4096);
        if (!text.trim()) return { ok: false, message: 'Пустое сообщение' };
        fields = { text };
      }
      await bot.handleUpdate(api.userMessage(user, fields));
      return snapshot();
    },
    'POST /api/emulator/press': async ({ body }) => {
      const update = api.userCallback(pickUser(body.who), Number(body.messageId), String(body.data ?? '').slice(0, 64));
      if (!update) return { ok: false, message: 'Сообщение уже удалено' };
      await bot.handleUpdate(update);
      return snapshot();
    },
    'POST /api/emulator/keyboard': ({ body }) => {
      const chat = api.chat(pickUser(body.who).id);
      chat.keyboardCollapsed = !chat.keyboardCollapsed;
      api.changed();
      return snapshot();
    },
    'POST /api/emulator/reset': () => {
      api.reset();
      sessions.reset();
      orders.reset();
      log.info('Эмулятор сброшен');
      return snapshot();
    },
  };

  async function serve({ url, response }) {
    const match = url.pathname.match(/^\/emulator\/photo\/([A-Za-z0-9_-]{1,40})$/);
    if (!match) return false;
    const file = api.photoFile(decodeURIComponent(match[1]));
    if (!file?.path) return false;
    await sendFile(response, file.path, { cache: 'private, max-age=3600' });
    return true;
  }

  return { routes, serve };
}
