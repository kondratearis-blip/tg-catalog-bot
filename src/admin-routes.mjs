// API страницы настройки: магазин, каталог, загрузка фото, заказы.
import { join } from "node:path";
import { sendFile } from "./local-server.mjs";
import { savePhoto } from "./photo-upload.mjs";

// Проверка картинок переехала в photo-upload.mjs — экспорт оставлен для совместимости
export { imageSize, photoProblem, slugify } from "./photo-upload.mjs";

export function createAdminRoutes({ store, orders, setOrderStatus, onShopSaved, log }) {
  const photosDir = join(store.catalogDir, 'photos');

  const routes = {
    'GET /api/shop': () => ({ ok: true, shop: store.shop(), errors: store.errors().shop }),
    'POST /api/shop': ({ body }) => {
      const result = store.saveShop(body);
      if (!result.ok) return { ok: false, message: 'Проверьте поля', errors: result.errors };
      log.info('Настройки магазина сохранены со страницы');
      onShopSaved?.();
      return { ok: true, message: 'Сохранено. Бот уже показывает новые данные.', shop: result.value };
    },

    'GET /api/catalog': () => ({ ok: true, catalog: store.rawCatalog(), version: store.catalogVersion(), errors: store.errors().catalog }),
    // Тело: { catalog, version } — version из последней загрузки страницы, чтобы не затереть правки из Telegram
    'POST /api/catalog': ({ body }) => {
      const result = store.saveCatalog(body.catalog, { baseVersion: typeof body.version === 'string' ? body.version : null });
      if (result.conflict) {
        return { ok: false, conflict: true, message: 'Каталог уже изменили (например, в Telegram сняли товар с продажи). Загрузите свежую версию и повторите правку.' };
      }
      if (!result.ok) return { ok: false, message: 'Проверьте каталог', errors: result.errors };
      log.info('Каталог сохранён со страницы');
      return { ok: true, message: 'Каталог сохранён. Бот уже показывает новые данные.', catalog: result.value, version: result.version };
    },

    // Фото с компьютера: тело — сама картинка, имя — в ?name=
    'POST /api/photo': ({ url, body }) => {
      const result = savePhoto(photosDir, body, url.searchParams.get('name'));
      if (!result.ok) return result;
      log.info(`Загружено фото ${result.fileName} (${Math.round(result.bytes / 1024)} КБ)`);
      return { ok: true, path: result.path };
    },

    'GET /api/orders': () => ({ ok: true, orders: orders.all().slice(-50).reverse(), stats: orders.stats() }),
    'POST /api/orders/status': async ({ body }) => {
      const result = await setOrderStatus(Number(body.number), String(body.status ?? ''));
      if (!result.ok) return { ok: false, message: result.message ?? (result.reason === 'not-found' ? 'Заказ не найден' : 'Такой переход статуса невозможен') };
      return { ok: true, order: result.order };
    },
  };

  // Картинки каталога для превью на странице: /photos/<имя>
  async function servePhoto({ url, response }) {
    const match = url.pathname.match(/^\/(photos\/[A-Za-z0-9._-]{1,80}\.(?:jpe?g|png|webp))$/i);
    if (!match) return false;
    const path = store.photoPath(match[1]);
    if (!path) return false;
    await sendFile(response, path);
    return true;
  }

  return { routes, servePhoto };
}
