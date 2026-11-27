// API покупателя Mini App (/api/app/*): профиль и шлюз возраста, магазин, каталог по правилам провинции.
// Корзина и заказы — src/webapp/order-routes.mjs, админка — src/webapp/admin-routes.mjs.
import { checklistKey, checklistState } from '../compliance/checklist.mjs';
import { productWarning, storeWarning } from '../compliance/health-warnings.mjs';
import { provinceCodes, province as provinceRules } from '../compliance/provinces.mjs';
import { canSellTo, deliveryOptions, featureEnabled, isRegulated, minAge, paymentOptions, productAllowed } from '../compliance/rules.mjs';
import { ageOn } from './customers.mjs';
import { HttpError } from './public-server.mjs';

const urlPattern = /^https:\/\//i;

// photos/x.jpg → /app/photos/x.jpg; https-ссылки — как есть
export function photoUrl(source) {
  if (!source) return null;
  if (urlPattern.test(source)) return source;
  return `/app/${source}`;
}

export function shopLocale(shop) {
  return shop.locale === 'en' ? 'en' : 'ru';
}

export function createAppContext({ store, customers, database }) {
  const checklist = () => checklistState(database.getSetting(checklistKey, {}));

  // Шлюз пройден: провинция обслуживается и возраст подтверждён (для обычного магазина — всегда)
  function gateStatus(customer, shop) {
    if (!isRegulated(shop)) return { confirmed: true, province: null, minAge: null };
    const sell = customer?.province ? canSellTo(customer.province, shop) : { allowed: false, reason: 'no-province' };
    return {
      confirmed: Boolean(customer?.gateConfirmedAt) && sell.allowed,
      province: customer?.province ?? null,
      minAge: customer?.province ? minAge(customer.province) : null,
      deniedUntil: customer?.gateDeniedUntil && customer.gateDeniedUntil > Date.now() ? customer.gateDeniedUntil : null,
    };
  }

  function requireGate(auth) {
    const shop = store.shop();
    const customer = customers.get(auth.user.id) ?? customers.touch(auth.user);
    const gate = gateStatus(customer, shop);
    if (!gate.confirmed) throw new HttpError(403, 'gate-required');
    return { shop, customer, gate };
  }

  // Каталог, который видит покупатель из провинции: только разрешённые товары и непустые разделы
  function visibleCatalog(shop, provinceCode) {
    const catalog = store.catalog();
    const products = isRegulated(shop) ? catalog.products.filter((product) => productAllowed(product, provinceCode, shop)) : catalog.products;
    const counts = new Map();
    for (const product of products) counts.set(product.category, (counts.get(product.category) ?? 0) + 1);
    const categories = catalog.categories.filter((category) => counts.has(category.id));
    return { catalog, products, categories, counts };
  }

  return { checklist, gateStatus, requireGate, visibleCatalog };
}

export function createAppRoutes({ store, customers, context }) {
  const { checklist, gateStatus, requireGate, visibleCatalog } = context;

  const productView = (product, catalog, shop) => {
    const category = catalog.categoriesById.get(product.category);
    return {
      id: product.id,
      category: product.category,
      title: product.title,
      brand: product.brand || '',
      description: product.description,
      photo: photoUrl(product.photo) ?? photoUrl(category?.photo) ?? photoUrl(catalog.cover),
      available: product.available,
      facts: product.regulated ? {
        type: product.regulated.type,
        nicotineMgPerMl: product.regulated.nicotineMgPerMl,
        volumeMl: product.regulated.volumeMl,
        flavourClass: product.regulated.flavourClass,
        exciseStamp: product.regulated.exciseStamp,
        hasLithiumBattery: product.regulated.hasLithiumBattery,
      } : null,
      variants: product.variants.map((variant) => ({ id: variant.id, title: variant.title, price: variant.price, ...(variant.nicotineMgPerMl !== undefined ? { nicotineMgPerMl: variant.nicotineMgPerMl } : {}) })),
      warning: isRegulated(shop) ? productWarning(product, 'en') : null,
    };
  };

  return {
    'GET /api/app/me': ({ auth }) => {
      const shop = store.shop();
      const customer = customers.touch(auth.user);
      return {
        ok: true,
        user: { id: auth.user.id, firstName: auth.user.first_name ?? '', username: auth.user.username ?? null, languageCode: auth.user.language_code ?? null },
        isOwner: auth.isOwner,
        regulated: isRegulated(shop),
        gate: gateStatus(customer, shop),
        ageStatus: customer.ageStatus,
        ageReason: customer.ageReason,
        contacts: { name: customer.name, phone: customer.phone, address: customer.address, city: customer.city, postalCode: customer.postalCode },
        startParam: auth.startParam,
      };
    },

    // Шлюз: провинция проживания и дата рождения. Дата не сохраняется — только результат
    'POST /api/app/gate': ({ auth, body }) => {
      const shop = store.shop();
      const customer = customers.touch(auth.user);
      if (!isRegulated(shop)) return { ok: true, allowed: true, gate: gateStatus(customer, shop) };
      const code = String(body.province ?? '').toUpperCase();
      const rules = provinceRules(code);
      if (!rules) throw new HttpError(400, 'bad-province');
      if (customer.gateDeniedUntil && customer.gateDeniedUntil > Date.now()) {
        return { ok: true, allowed: false, reason: 'denied-recently', gate: gateStatus(customer, shop) };
      }
      const sell = canSellTo(code, shop);
      if (!sell.allowed) {
        const updated = customers.resetGate(auth.user.id, code);
        return { ok: true, allowed: false, reason: sell.reason, gate: gateStatus(updated, shop) };
      }
      const age = ageOn(body.birthDate);
      if (age === null) throw new HttpError(400, 'bad-birth-date');
      if (age < rules.minAge) {
        const updated = customers.denyGate(auth.user.id, code);
        return { ok: true, allowed: false, reason: 'under-age', minAge: rules.minAge, gate: gateStatus(updated, shop) };
      }
      const updated = customers.confirmGate(auth.user.id, code);
      return { ok: true, allowed: true, gate: gateStatus(updated, shop) };
    },

    // Магазин: доступен до шлюза (без товаров) — название, предупреждение, список провинций для шлюза
    'GET /api/app/shop': () => {
      const shop = store.shop();
      const catalog = store.catalog();
      const regulated = isRegulated(shop);
      const list = checklist();
      return {
        ok: true,
        shop: {
          name: shop.name,
          tagline: shop.tagline,
          about: shop.about,
          address: shop.address,
          hours: shop.hours,
          phone: shop.phone,
          managerUsername: shop.managerUsername,
          links: shop.links,
          currency: shop.currency,
          locale: shopLocale(shop),
          minOrder: shop.minOrder,
          cover: photoUrl(catalog.cover),
          delivery: deliveryOptions(shop).map((option) => ({ id: option.id, title: option.title, note: option.note, price: option.price, freeFrom: option.freeFrom, needsAddress: option.needsAddress, ageCheck: option.ageCheck })),
          payment: paymentOptions(shop).map((option) => ({ id: option.id, title: option.title, kind: option.kind })),
          checkoutEnabled: featureEnabled(shop, list, 'checkout') && featureEnabled(shop, list, 'delivery'),
          regulated: regulated ? {
            sellerLegalName: shop.regulated.sellerLegalName,
            supportEmail: shop.regulated.supportEmail,
            sellerProvince: shop.regulated.province,
            warning: storeWarning(catalog.products, 'en'),
            warningAttribution: 'Health Canada',
            provinces: provinceCodes.map((code) => {
              const rules = provinceRules(code);
              return { code, name: rules.name, minAge: rules.minAge, allowed: canSellTo(code, shop).allowed };
            }),
          } : null,
        },
      };
    },

    'GET /api/app/catalog': ({ auth }) => {
      const { shop, gate } = requireGate(auth);
      const { catalog, products, categories, counts } = visibleCatalog(shop, gate.province);
      return {
        ok: true,
        cover: photoUrl(catalog.cover),
        categories: categories.map((category) => ({
          id: category.id,
          title: category.title,
          emoji: category.emoji,
          description: category.description,
          photo: photoUrl(category.photo),
          count: counts.get(category.id) ?? 0,
        })),
        products: products.map((product) => productView(product, catalog, shop)),
      };
    },
  };
}
