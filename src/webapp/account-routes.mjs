// Покупатель: загрузка документа для проверки возраста и удаление своих данных (PIPEDA)
import { StorageNotConfigured } from '../compliance/age-verification.mjs';
import { chatText } from '../i18n.mjs';
import { imageKind } from '../photo-upload.mjs';
import { HttpError } from './public-server.mjs';

export function createAccountRoutes({ customers, orders, sessions, ageChecks, database, state, context, getApi, getConfig, log }) {
  // Владельцу — сообщение о новой заявке с кнопкой, открывающей очередь проверок в Mini App
  async function notifyOwner() {
    const api = getApi();
    if (!api || state.ownerId === null || state.ownerId === undefined) return;
    const publicUrl = getConfig().publicUrl;
    const extra = publicUrl.startsWith('https://')
      ? { reply_markup: { inline_keyboard: [[{ text: chatText('ru', 'app.openAdmin'), web_app: { url: `${publicUrl}/app/?screen=admin-checks` } }]] } }
      : {};
    await api.sendMessage(state.ownerId, chatText('ru', 'age.newRequest'), extra).catch((error) => log.warn('Владелец не получил уведомление о проверке', error.message));
  }

  return {
    'POST /api/app/verify': async ({ auth, body }) => {
      // Документ принимаем только у того, кого магазин может обслужить: шлюз пройден, провинция открыта
      const { customer } = context.requireGate(auth);
      if (customer.ageStatus === 'verified') return { ok: true, ageStatus: 'verified' };
      const kind = imageKind(body);
      if (!kind) throw new HttpError(415, 'bad-image');
      let result;
      try {
        result = ageChecks.submit(auth.user.id, body, kind);
      } catch (error) {
        if (error instanceof StorageNotConfigured) {
          log.error('Проверка документов недоступна: задайте DATA_KEY в .env');
          throw new HttpError(503, 'storage-not-configured');
        }
        throw error;
      }
      if (!result.ok && result.reason === 'queue-full') {
        log.warn('Очередь проверки документов переполнена — нужны решения владельца');
        throw new HttpError(503, 'queue-full');
      }
      if (!result.ok) throw new HttpError(429, 'upload-limit');
      log.info('Новая заявка на проверку документа');
      await notifyOwner();
      return { ok: true, ageStatus: 'pending' };
    },

    // Удаление данных: контакты и статус проверки стираются, заказы остаются для учёта без контактов
    'POST /api/app/me/delete': ({ auth }) => {
      const id = auth.user.id;
      // Пока есть заказы в работе, контакты нужны для доставки — сначала заказ завершается или отменяется
      const active = orders.activeForUser(id);
      if (active.length) throw new HttpError(409, 'active-orders', 'Есть заказы в работе', active.map((order) => order.number));
      for (const check of database.db.prepare("SELECT id FROM age_checks WHERE telegram_id = ? AND status = 'pending'").all(id)) {
        ageChecks.decide(check.id, 'rejected', 'withdrawn by customer', id);
      }
      customers.anonymize(id);
      const anonymized = orders.anonymizeUser(id);
      const session = sessions.get(id);
      session.profile = null;
      session.cart = [];
      sessions.save();
      database.audit(id, 'customer:deleted', null);
      log.info(`Покупатель удалил свои данные; обезличено заказов: ${anonymized}`);
      return { ok: true };
    },
  };
}
