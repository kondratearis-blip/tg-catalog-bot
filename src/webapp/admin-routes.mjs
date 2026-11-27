// API владельца в Mini App (/api/app/admin/*): только для Telegram-id, привязанного к боту как владелец.
// Заказы и статусы, проверка документов, каталог и фото, настройки режима регулируемых товаров, чек-лист запуска.
import { join } from 'node:path';
import { checkProduct } from '../compliance/catalog-check.mjs';
import { checklistItems, checklistKey, checklistState } from '../compliance/checklist.mjs';
import { provinceCodes, province as provinceRules } from '../compliance/provinces.mjs';
import { canSellTo, isRegulated, productBlockReason } from '../compliance/rules.mjs';
import { escapeHtml } from '../format.mjs';
import { chatText } from '../i18n.mjs';
import { nextStatuses, statuses } from '../orders.mjs';
import { savePhoto } from '../photo-upload.mjs';
import { shopLocale } from './app-routes.mjs';
import { HttpError } from './public-server.mjs';

const listLimit = 100;
// Админка — с подписью Telegram не старше часа (покупателю хватает суток): украденная initData владельца быстро стареет
export const ownerSessionMaxAgeSec = 60 * 60;

export function createAdminRoutes({ store, orders, customers, ageChecks, database, getBot, getApi, log, now = () => Date.now() }) {
  const photosDir = join(store.catalogDir, 'photos');

  function requireOwner(auth) {
    if (!auth.isOwner) throw new HttpError(403, 'owner-only');
    if (!Number.isInteger(auth.authDate) || now() / 1000 - auth.authDate > ownerSessionMaxAgeSec) {
      throw new HttpError(401, 'session-expired', 'Сессия устарела — закройте и снова откройте админку из бота');
    }
  }

  const checklist = () => checklistState(database.getSetting(checklistKey, {}));

  async function sendToCustomer(chatId, text) {
    const api = getApi();
    if (!api) return;
    await api.sendMessage(chatId, text, { parse_mode: 'HTML' }).catch((error) => log.warn('Админка: покупатель не получил сообщение', error.message));
  }

  // Для владельца — полный заказ с контактами и допустимыми следующими статусами
  const ownerOrder = (order) => ({ ...order, next: nextStatuses(order) });

  return {
    'GET /api/app/admin/summary': ({ auth }) => {
      requireOwner(auth);
      const shop = store.shop();
      const catalog = store.catalog();
      const seller = shop.regulated?.province;
      const hidden = isRegulated(shop) ? catalog.products.filter((product) => productBlockReason(product, seller, shop)).length : 0;
      return {
        ok: true,
        stats: orders.stats(),
        pendingAgeChecks: ageChecks.pending().length,
        storageReady: ageChecks.ready(),
        checklist: { complete: checklist().complete, missing: checklist().missing.length, total: checklistItems.length },
        flags: shop.regulated?.flags ?? null,
        regulated: isRegulated(shop),
        products: catalog.products.length,
        hiddenProducts: hidden,
        botConnected: Boolean(getBot()),
      };
    },

    'GET /api/app/admin/orders': ({ auth, url }) => {
      requireOwner(auth);
      const filter = url.searchParams.get('status') ?? 'active';
      const list = filter === 'active' ? orders.active() : orders.all();
      const filtered = ['active', 'all'].includes(filter) ? list : list.filter((order) => order.status === filter);
      return { ok: true, orders: filtered.slice(-listLimit).reverse().map(ownerOrder), statuses };
    },

    'GET /api/app/admin/orders/:number': ({ auth, params }) => {
      requireOwner(auth);
      const order = orders.byNumber(params.number);
      if (!order) throw new HttpError(404, 'not-found');
      return { ok: true, order: ownerOrder(order) };
    },

    // Смена статуса — через бота: обновится карточка владельца в чате и покупатель получит сообщение
    'POST /api/app/admin/orders/:number/status': async ({ auth, params, body }) => {
      requireOwner(auth);
      const status = String(body.status ?? '');
      const bot = getBot();
      const result = bot
        ? await bot.setOrderStatus(Number(params.number), status, null, { actor: auth.user.id })
        : orders.setStatus(Number(params.number), status, Date.now(), { actor: auth.user.id });
      if (!result.ok) throw new HttpError(result.reason === 'not-found' ? 404 : 409, result.reason);
      database.audit(auth.user.id, `order:${status}`, params.number);
      return { ok: true, order: ownerOrder(result.order), customerNotified: Boolean(bot) };
    },

    'GET /api/app/admin/age-checks': ({ auth }) => {
      requireOwner(auth);
      return { ok: true, checks: ageChecks.pending(), storageReady: ageChecks.ready() };
    },

    // Фото документа отдаётся только владельцу и не кэшируется
    'GET /api/app/admin/age-checks/:id/image': ({ auth, params, response }) => {
      requireOwner(auth);
      const image = ageChecks.readImage(params.id);
      if (!image) throw new HttpError(404, 'not-found');
      database.audit(auth.user.id, 'age-check:viewed', params.id);
      response.writeHead(200, {
        'content-type': image.mime,
        'cache-control': 'no-store, private',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        'content-disposition': 'inline',
      });
      response.end(image.buffer);
      return undefined;
    },

    // Решение по документу: подтверждён — заказы «ждут проверки» уходят в работу и владельцу; отклонён — отменяются
    'POST /api/app/admin/age-checks/:id/decide': async ({ auth, params, body }) => {
      requireOwner(auth);
      const status = body.status === 'verified' ? 'verified' : body.status === 'rejected' ? 'rejected' : null;
      if (!status) throw new HttpError(400, 'bad-status');
      const reason = String(body.reason ?? '').trim().slice(0, 200);
      if (status === 'rejected' && reason.length < 3) throw new HttpError(422, 'reason-required');
      const result = ageChecks.decide(params.id, status, reason, auth.user.id);
      if (!result.ok) throw new HttpError(result.reason === 'not-found' ? 404 : 409, result.reason);

      const shop = store.shop();
      const locale = shopLocale(shop);
      const waiting = orders.forUser(result.telegramId, 50).filter((order) => order.status === 'awaiting-age-check');
      const bot = getBot();
      for (const order of waiting) {
        const moved = orders.setStatus(order.number, status === 'verified' ? 'new' : 'cancelled', Date.now(), { system: true, actor: auth.user.id });
        if (moved.ok && status === 'verified' && bot) await bot.notifyOwner(moved.order).catch((error) => log.warn('Админка: заказ не отправлен владельцу', error.message));
      }
      // Причину пишет владелец — экранируем: сообщение уходит с HTML-разметкой
      await sendToCustomer(result.telegramId, status === 'verified'
        ? chatText(locale, 'age.verified')
        : chatText(locale, 'age.rejected', { reason: escapeHtml(reason), cancelled: waiting.length }));
      log.info(`Проверка документа: ${status}, заказов обновлено: ${waiting.length}`);
      return { ok: true, status, ordersUpdated: waiting.length };
    },

    // Каталог для правки: проблемы соответствия по каждому товару и видимость в провинции продавца
    'GET /api/app/admin/catalog': ({ auth }) => {
      requireOwner(auth);
      const shop = store.shop();
      const catalog = store.catalog();
      const seller = shop.regulated?.province;
      return {
        ok: true,
        catalog: store.rawCatalog(),
        version: store.catalogVersion(),
        errors: store.errors().catalog,
        regulated: isRegulated(shop),
        currency: shop.currency,
        review: Object.fromEntries(catalog.products.map((product) => [product.id, {
          problems: isRegulated(shop) ? checkProduct(product) : [],
          hiddenReason: isRegulated(shop) ? productBlockReason(product, seller, shop) : null,
        }])),
      };
    },

    'POST /api/app/admin/catalog': ({ auth, body }) => {
      requireOwner(auth);
      const result = store.saveCatalog(body.catalog, { baseVersion: typeof body.version === 'string' ? body.version : null });
      if (result.conflict) throw new HttpError(409, 'conflict', 'Каталог уже изменили — загрузите свежую версию');
      if (!result.ok) throw new HttpError(422, 'invalid', 'Проверьте каталог', result.errors);
      database.audit(auth.user.id, 'catalog:saved', null);
      log.info('Каталог сохранён из админки Mini App');
      return { ok: true, catalog: result.value, version: result.version };
    },

    'POST /api/app/admin/photo': ({ auth, body, url }) => {
      requireOwner(auth);
      const result = savePhoto(photosDir, body, url.searchParams.get('name'));
      if (!result.ok) throw new HttpError(422, 'bad-photo', result.message);
      return { ok: true, path: result.path, url: `/app/${result.path}` };
    },

    'GET /api/app/admin/compliance': ({ auth }) => {
      requireOwner(auth);
      const shop = store.shop();
      return {
        ok: true,
        regulated: shop.regulated,
        delivery: shop.delivery,
        payment: shop.payment,
        checklist: checklist(),
        provinces: provinceCodes.map((code) => {
          const rules = provinceRules(code);
          return { code, name: rules.name, nameRu: rules.nameRu, minAge: rules.minAge, onlineSales: rules.onlineSales, reason: rules.reason ?? null, verifiedAt: rules.verifiedAt ?? null, served: canSellTo(code, shop).allowed };
        }),
      };
    },

    // Настройки режима: оформление и доставку нельзя включить, пока чек-лист запуска не подтверждён полностью
    'POST /api/app/admin/compliance': ({ auth, body }) => {
      requireOwner(auth);
      const shop = store.shop();
      if (!shop.regulated) throw new HttpError(409, 'not-regulated');
      const patch = body.regulated && typeof body.regulated === 'object' ? body.regulated : {};
      const regulated = { ...shop.regulated, ...patch, flags: { ...shop.regulated.flags, ...(patch.flags ?? {}) } };
      const list = checklist();
      const enabling = ['checkout', 'delivery'].filter((flag) => regulated.flags[flag] && !shop.regulated.flags[flag]);
      if (enabling.length && !list.complete) throw new HttpError(409, 'checklist-incomplete', 'Сначала подтвердите все пункты чек-листа', list.missing);
      if (regulated.flags.onlinePayment) throw new HttpError(409, 'online-payment-locked', 'Онлайн-оплата недоступна для вейп-товаров');
      const result = store.saveShop({ ...shop, regulated });
      if (!result.ok) throw new HttpError(422, 'invalid', 'Проверьте настройки', result.errors);
      database.audit(auth.user.id, 'compliance:saved', JSON.stringify(regulated.flags));
      return { ok: true, regulated: result.value.regulated };
    },

    'GET /api/app/admin/checklist': ({ auth }) => {
      requireOwner(auth);
      return { ok: true, checklist: checklist() };
    },

    'POST /api/app/admin/checklist': ({ auth, body }) => {
      requireOwner(auth);
      const item = checklistItems.find((entry) => entry.id === body.id);
      if (!item) throw new HttpError(404, 'not-found');
      const marks = database.getSetting(checklistKey, {});
      marks[item.id] = { confirmed: Boolean(body.confirmed), at: Date.now(), by: auth.user.id, note: String(body.note ?? '').slice(0, 300) };
      database.setSetting(checklistKey, marks);
      database.audit(auth.user.id, `checklist:${body.confirmed ? 'confirmed' : 'unconfirmed'}`, item.id);
      return { ok: true, checklist: checklist() };
    },
  };
}
