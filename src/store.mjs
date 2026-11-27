// Данные магазина: shop.json (настройки) и catalog/catalog.json (разделы и товары).
// Файлы перечитываются при изменении, неверный файл не ломает бота — остаётся последняя рабочая версия.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { checkProduct, parseRegulatedFacts, parseVariantNicotine } from './compliance/catalog-check.mjs';
import { province as provinceRules } from './compliance/provinces.mjs';
import { writeFileAtomic } from './config.mjs';

const idPattern = /^[a-z0-9-]{1,24}$/;
const variantIdPattern = /^[a-z0-9-]{1,12}$/;
const photoPattern = /^photos\/[A-Za-z0-9._-]{1,80}\.(jpe?g|png|webp)$/i;
const urlPattern = /^https:\/\/[^\s"'<>]{4,500}$/i;
const maxPrice = 10_000_000;

const locales = ['ru', 'en'];
// on-delivery — при получении, e-transfer — перевод по реквизитам, online — онлайн-оплата (в режиме regulated выключена)
export const paymentKinds = ['on-delivery', 'e-transfer', 'online', 'other'];

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const integer = (value) => (Number.isInteger(value) ? value : Number.isInteger(Number(value)) && String(value).trim() !== '' ? Number(value) : NaN);
const validPhoto = (value) => value === '' || photoPattern.test(value) || urlPattern.test(value);

// Режим регулируемых товаров (вейп-продукция): юрисдикция продавца, зоны доставки и флаги функций.
// Флаги checkout и delivery дополнительно требуют полного чек-листа запуска (src/compliance/rules.mjs).
function validateRegulated(raw, errors) {
  if (!raw || typeof raw !== 'object') return null;
  const flags = raw.flags && typeof raw.flags === 'object' ? raw.flags : {};
  const shipProvinces = [...new Set((Array.isArray(raw.shipProvinces) ? raw.shipProvinces : [])
    .map((code) => String(code ?? '').trim().toUpperCase()).filter(Boolean))].slice(0, 13);
  const value = {
    kind: 'vaping',
    country: text(raw.country, 2).toUpperCase() || 'CA',
    province: text(raw.province, 2).toUpperCase(),
    sellerLegalName: text(raw.sellerLegalName, 120),
    businessNumber: text(raw.businessNumber, 20),
    sellerAddress: text(raw.sellerAddress, 200),
    supportEmail: text(raw.supportEmail, 120),
    specialtyVapeStore: Boolean(raw.specialtyVapeStore),
    phuConfirmedOnlineFlavours: Boolean(raw.phuConfirmedOnlineFlavours),
    shipProvinces,
    flags: { checkout: Boolean(flags.checkout), delivery: Boolean(flags.delivery), onlinePayment: Boolean(flags.onlinePayment) },
  };
  if (raw.kind && raw.kind !== 'vaping') errors.push('Режим регулируемых товаров: поддерживается только kind «vaping»');
  if (value.country !== 'CA') errors.push('Режим регулируемых товаров пока поддерживает только Канаду (country: CA)');
  const seller = provinceRules(value.province);
  if (!seller) errors.push('Режим регулируемых товаров: укажите провинцию продавца (например, ON)');
  else if (seller.onlineSales !== 'allowed') errors.push(`Провинция продавца ${seller.name}: онлайн-продажа не подтверждена — см. docs/legal/canada-vaping.md`);
  for (const code of shipProvinces) {
    const rules = provinceRules(code);
    if (!rules) errors.push(`Зона доставки «${code}»: неизвестная провинция`);
    else if (rules.onlineSales !== 'allowed') errors.push(`Зона доставки ${rules.name}: онлайн-продажа не подтверждена — доставку туда включать нельзя`);
  }
  if (value.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.supportEmail)) errors.push('Почта для обращений: неверный адрес');
  return value;
}

export function validateShop(raw) {
  const errors = [];
  const source = raw && typeof raw === 'object' ? raw : {};
  const shop = {
    name: text(source.name, 64),
    tagline: text(source.tagline, 80),
    greeting: text(source.greeting, 1000),
    about: text(source.about, 1000),
    address: text(source.address, 200),
    hours: text(source.hours, 100),
    phone: text(source.phone, 30),
    managerUsername: text(source.managerUsername, 40).replace(/^@/, ''),
    links: [],
    currency: text(source.currency, 8) || 'сом',
    locale: locales.includes(source.locale) ? source.locale : 'ru',
    minOrder: integer(source.minOrder ?? 0),
    delivery: [],
    payment: [],
    regulated: null,
  };
  if (!shop.name) errors.push('Укажите название магазина');
  if (shop.managerUsername && !/^[A-Za-z0-9_]{4,32}$/.test(shop.managerUsername)) errors.push('Ник менеджера: латиница, цифры и _, 4–32 символа');
  if (!Number.isInteger(shop.minOrder) || shop.minOrder < 0 || shop.minOrder > maxPrice) errors.push('Минимальная сумма заказа — целое число от 0');

  for (const [index, link] of (Array.isArray(source.links) ? source.links : []).slice(0, 5).entries()) {
    const item = { title: text(link?.title, 30), url: text(link?.url, 500) };
    if (!item.title && !item.url) continue;
    if (!item.title || !/^https?:\/\/\S+$/i.test(item.url)) errors.push(`Ссылка ${index + 1}: нужны название и адрес https://…`);
    shop.links.push(item);
  }

  const deliveryIds = new Set();
  for (const [index, option] of (Array.isArray(source.delivery) ? source.delivery : []).slice(0, 5).entries()) {
    const item = {
      id: text(option?.id, 24) || `delivery-${index + 1}`,
      title: text(option?.title, 40),
      price: integer(option?.price ?? 0),
      freeFrom: integer(option?.freeFrom ?? 0),
      needsAddress: Boolean(option?.needsAddress),
      // Вручение только совершеннолетнему с проверкой документа (курьер или Canada Post Proof of Age)
      ageCheck: Boolean(option?.ageCheck),
      note: text(option?.note, 120),
    };
    if (!item.title) errors.push(`Способ получения ${index + 1}: укажите название`);
    if (!Number.isInteger(item.price) || item.price < 0 || item.price > maxPrice) errors.push(`«${item.title}»: цена — целое число от 0`);
    if (!Number.isInteger(item.freeFrom) || item.freeFrom < 0 || item.freeFrom > maxPrice) errors.push(`«${item.title}»: «бесплатно от» — целое число от 0`);
    if (deliveryIds.has(item.id)) item.id = `${item.id}-${index + 1}`;
    deliveryIds.add(item.id);
    shop.delivery.push(item);
  }
  if (!shop.delivery.length) errors.push('Нужен хотя бы один способ получения');

  const paymentIds = new Set();
  for (const [index, option] of (Array.isArray(source.payment) ? source.payment : []).slice(0, 5).entries()) {
    const item = {
      id: text(option?.id, 24) || `payment-${index + 1}`,
      title: text(option?.title, 60),
      details: text(option?.details, 200),
      kind: paymentKinds.includes(option?.kind) ? option.kind : 'other',
    };
    if (!item.title) errors.push(`Способ оплаты ${index + 1}: укажите название`);
    if (paymentIds.has(item.id)) item.id = `${item.id}-${index + 1}`;
    paymentIds.add(item.id);
    shop.payment.push(item);
  }
  if (!shop.payment.length) errors.push('Нужен хотя бы один способ оплаты');

  shop.regulated = validateRegulated(source.regulated, errors);
  if (shop.regulated) {
    if (!shop.delivery.some((option) => option.ageCheck)) errors.push('Регулируемые товары: нужен способ получения с проверкой документа (ageCheck)');
    if (shop.payment.some((option) => option.kind === 'online') && !shop.regulated.flags.onlinePayment) {
      errors.push('Регулируемые товары: онлайн-оплата выключена — уберите способ оплаты типа online');
    }
  }

  return { value: shop, errors };
}

// regulated — магазин в режиме регулируемых товаров: факты о товаре обязательны и проходят проверку соответствия
export function validateCatalog(raw, { regulated = false } = {}) {
  const errors = [];
  const source = raw && typeof raw === 'object' ? raw : {};
  const catalog = { cover: text(source.cover, 500), categories: [], products: [] };
  if (!validPhoto(catalog.cover)) errors.push('Обложка магазина: файл из папки photos/ (jpg, png, webp) или ссылка https://');

  const categoryIds = new Set();
  for (const [index, category] of (Array.isArray(source.categories) ? source.categories : []).entries()) {
    const item = {
      id: text(category?.id, 24),
      title: text(category?.title, 40),
      emoji: text(category?.emoji, 8),
      photo: text(category?.photo, 500),
      description: text(category?.description, 200),
    };
    const label = item.title || `№${index + 1}`;
    if (!idPattern.test(item.id)) errors.push(`Раздел «${label}»: код — латиница в нижнем регистре, цифры и дефис, до 24 символов`);
    else if (categoryIds.has(item.id)) errors.push(`Раздел «${label}»: код «${item.id}» уже занят`);
    if (!item.title) errors.push(`Раздел ${index + 1}: укажите название`);
    if (!validPhoto(item.photo)) errors.push(`Раздел «${label}»: фото — файл из photos/ или ссылка https://`);
    categoryIds.add(item.id);
    catalog.categories.push(item);
  }

  const productIds = new Set();
  for (const [index, product] of (Array.isArray(source.products) ? source.products : []).entries()) {
    const item = {
      id: text(product?.id, 24),
      category: text(product?.category, 24),
      title: text(product?.title, 64),
      brand: text(product?.brand, 40),
      description: text(product?.description, 700),
      photo: text(product?.photo, 500),
      available: product?.available !== false,
      variants: [],
    };
    // Факты о товаре храним всегда, если они есть, — чтобы не потерять их при выключении режима
    if (regulated || (product?.regulated && typeof product.regulated === 'object')) item.regulated = parseRegulatedFacts(product?.regulated);
    const label = item.title || `№${index + 1}`;
    if (!idPattern.test(item.id)) errors.push(`Товар «${label}»: код — латиница в нижнем регистре, цифры и дефис, до 24 символов`);
    else if (productIds.has(item.id)) errors.push(`Товар «${label}»: код «${item.id}» уже занят`);
    if (!item.title) errors.push(`Товар ${index + 1}: укажите название`);
    if (!categoryIds.has(item.category)) errors.push(`Товар «${label}»: раздел «${item.category}» не найден`);
    if (!validPhoto(item.photo)) errors.push(`Товар «${label}»: фото — файл из photos/ или ссылка https://`);
    productIds.add(item.id);

    const variantIds = new Set();
    for (const [variantIndex, variant] of (Array.isArray(product?.variants) ? product.variants : []).slice(0, 6).entries()) {
      const entry = { id: text(variant?.id, 12) || String(variantIndex + 1), title: text(variant?.title, 24), price: integer(variant?.price) };
      // Крепость варианта (мг/мл), если варианты одного товара различаются по никотину
      const nicotine = item.regulated ? parseVariantNicotine(variant?.nicotineMgPerMl) : undefined;
      if (nicotine !== undefined) entry.nicotineMgPerMl = nicotine;
      if (!variantIdPattern.test(entry.id)) errors.push(`Товар «${label}»: код варианта «${entry.id}» — латиница, цифры, дефис`);
      if (variantIds.has(entry.id)) errors.push(`Товар «${label}»: вариант «${entry.id}» повторяется`);
      if (!entry.title) errors.push(`Товар «${label}»: у варианта ${variantIndex + 1} нет названия`);
      if (!Number.isInteger(entry.price) || entry.price < 0 || entry.price > maxPrice) errors.push(`Товар «${label}»: цена варианта «${entry.title}» — целое число от 0`);
      variantIds.add(entry.id);
      item.variants.push(entry);
    }
    if (!item.variants.length) errors.push(`Товар «${label}»: нужна хотя бы одна цена`);
    if (regulated) for (const problem of checkProduct(item)) errors.push(`Товар «${label}»: ${problem}`);
    catalog.products.push(item);
  }
  return { value: catalog, errors };
}

// Индексы для быстрого поиска: товар по id, товары раздела по порядку
function indexCatalog(catalog) {
  const productsById = new Map(catalog.products.map((product) => [product.id, product]));
  const categoriesById = new Map(catalog.categories.map((category) => [category.id, category]));
  const productsByCategory = new Map(catalog.categories.map((category) => [category.id, []]));
  for (const product of catalog.products) productsByCategory.get(product.category)?.push(product);
  return { ...catalog, productsById, categoriesById, productsByCategory };
}

const emptyShop = validateShop({ name: 'Магазин', delivery: [{ title: 'Самовывоз' }], payment: [{ title: 'При получении' }] }).value;
const emptyCatalog = indexCatalog({ cover: '', categories: [], products: [] });

export function createStore({ shopPath, catalogPath, backupsDir, log }) {
  const catalogDir = dirname(resolve(catalogPath));
  const cache = {
    shop: { mtime: null, value: emptyShop, errors: [], loaded: false },
    catalog: { mtime: null, value: emptyCatalog, errors: [], loaded: false },
  };

  // Первый запуск с испорченным файлом: берём самую свежую рабочую копию из data/backups
  function fromBackups(path, validate, transform) {
    if (!existsSync(backupsDir)) return null;
    const prefix = `${basename(path, '.json')}-`;
    const files = readdirSync(backupsDir).filter((name) => name.startsWith(prefix) && name.endsWith('.json')).sort().reverse();
    for (const name of files) {
      try {
        const { value, errors } = validate(JSON.parse(readFileSync(join(backupsDir, name), 'utf8')));
        if (!errors.length) {
          log.warn(`${basename(path)} с ошибками — работаю на копии ${name}`);
          return transform(value);
        }
      } catch {
        // Повреждённую копию пропускаем
      }
    }
    return null;
  }

  function load(kind, path, validate, transform) {
    const entry = cache[kind];
    let mtime = null;
    try {
      mtime = statSync(path).mtimeMs;
    } catch {
      if (entry.mtime !== 'missing') log.warn(`Нет файла ${path}`);
      entry.mtime = 'missing';
      return entry.value;
    }
    if (mtime === entry.mtime) return entry.value;
    entry.mtime = mtime;
    try {
      const { value, errors } = validate(JSON.parse(readFileSync(path, 'utf8')));
      entry.errors = errors;
      if (errors.length) {
        log.warn(`${basename(path)}: ошибки, оставляю прошлую версию`, errors.slice(0, 5));
      } else {
        entry.value = transform(value);
        entry.loaded = true;
        return entry.value;
      }
    } catch (error) {
      entry.errors = [`Файл не читается: ${error.message}`];
      log.warn(`${basename(path)} не читается — оставляю прошлую версию`, error.message);
    }
    if (!entry.loaded) {
      const restored = fromBackups(path, validate, transform);
      if (restored) {
        entry.value = restored;
        entry.loaded = true;
      }
    }
    return entry.value;
  }

  function backup(path) {
    if (!existsSync(path)) return;
    mkdirSync(backupsDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    copyFileSync(path, join(backupsDir, `${basename(path, '.json')}-${stamp}.json`));
  }

  // Каталог проверяется с учётом режима магазина: в режиме regulated факты о товаре обязательны
  const validateCatalogForShop = (raw) => validateCatalog(raw, { regulated: Boolean(store.shop().regulated) });

  const store = {
    catalogDir,
    shop: () => load('shop', shopPath, validateShop, (value) => value),
    catalog: () => load('catalog', catalogPath, validateCatalogForShop, indexCatalog),
    errors: () => ({ shop: cache.shop.errors, catalog: cache.catalog.errors }),

    // Версия файла каталога (время изменения): страница присылает её при сохранении,
    // чтобы не затереть то, что поменяли в Telegram («Снять с продажи») после открытия страницы
    catalogVersion() {
      store.catalog();
      return String(cache.catalog.mtime);
    },

    rawCatalog() {
      const catalog = store.catalog();
      return { cover: catalog.cover, categories: catalog.categories, products: catalog.products };
    },

    saveShop(raw) {
      const { value, errors } = validateShop(raw);
      if (errors.length) return { ok: false, errors };
      backup(shopPath);
      writeFileAtomic(shopPath, JSON.stringify(value, null, 2) + '\n');
      cache.shop.mtime = null;
      // Режим магазина мог измениться — каталог надо проверить заново
      cache.catalog.mtime = null;
      return { ok: true, value: store.shop() };
    },

    saveCatalog(raw, { baseVersion = null, keepBackup = true } = {}) {
      const { value, errors } = validateCatalogForShop(raw);
      if (errors.length) return { ok: false, errors };
      if (baseVersion !== null && baseVersion !== store.catalogVersion()) return { ok: false, conflict: true };
      if (keepBackup) backup(catalogPath);
      writeFileAtomic(catalogPath, JSON.stringify(value, null, 2) + '\n');
      cache.catalog.mtime = null;
      return { ok: true, value: store.rawCatalog(), version: store.catalogVersion() };
    },

    setAvailable(productId, available) {
      const raw = structuredClone(store.rawCatalog());
      const product = raw.products.find((item) => item.id === productId);
      if (!product) return false;
      product.available = available;
      // Переключение наличия — мелкая правка, копию каталога ради неё не плодим
      return store.saveCatalog(raw, { keepBackup: false }).ok;
    },

    // Абсолютный путь к фото внутри папки каталога или null (ссылки и выход за папку — null)
    photoPath(relativePath) {
      if (!relativePath || !photoPattern.test(relativePath)) return null;
      const absolute = resolve(catalogDir, relativePath);
      if (!absolute.startsWith(catalogDir + sep)) return null;
      return existsSync(absolute) ? absolute : null;
    },
  };
  return store;
}

export { photoPattern, idPattern };
