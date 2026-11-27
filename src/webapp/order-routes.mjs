// API корзины и заказов Mini App: корзина общая с чат-ботом (sessions.mjs), налоги и доставка — по правилам
// провинции, заказ сохраняется в базу до уведомлений и уходит владельцу через бота.
import { createHash } from 'node:crypto';
import { canSellTo, deliveryOptions, featureEnabled, isRegulated, minAge, paymentOptions, productAllowed, taxLines } from '../compliance/rules.mjs';
import { cleanInput, escapeHtml, normalizePhone } from '../format.mjs';
import { chatText } from '../i18n.mjs';
import { deliveryPrice, orderLimitReached } from '../orders.mjs';
import { addToCart, cartLines, changeQuantity, clearCart, maxQuantity } from '../sessions.mjs';
import { photoUrl, shopLocale } from './app-routes.mjs';
import { HttpError } from './public-server.mjs';

const limits = { name: 80, address: 200, city: 60, comment: 300 };

// Первая буква канадского почтового индекса → провинция (Canada Post)
const postalProvinces = { A: 'NL', B: 'NS', C: 'PE', E: 'NB', G: 'QC', H: 'QC', J: 'QC', K: 'ON', L: 'ON', M: 'ON', N: 'ON', P: 'ON', R: 'MB', S: 'SK', T: 'AB', V: 'BC', X: 'NT', Y: 'YT' };
const postalPattern = /^([ABCEGHJ-NPRSTVXY])\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d$/i;

export function normalizePostalCode(value) {
  const compact = String(value ?? '').toUpperCase().replace(/\s+/g, '');
  if (!postalPattern.test(compact)) return null;
  return `${compact.slice(0, 3)} ${compact.slice(3)}`;
}

export function postalCodeProvince(postalCode) {
  return postalProvinces[String(postalCode ?? '').charAt(0).toUpperCase()] ?? null;
}

// Публичный вид заказа для покупателя — без служебных полей
export function publicOrder(order) {
  return {
    number: order.number,
    status: order.status,
    createdAt: order.createdAt,
    items: order.items,
    itemsTotal: order.itemsTotal,
    deliveryPrice: order.deliveryPrice,
    taxLines: order.taxLines ?? [],
    total: order.total,
    currency: order.currency,
    delivery: order.delivery,
    payment: order.payment ? { id: order.payment.id, title: order.payment.title, details: order.payment.details } : null,
    name: order.name,
    phone: order.phone,
    address: order.address,
    city: order.city,
    postalCode: order.postalCode,
    province: order.province,
    comment: order.comment,
    source: order.source ?? 'bot',
    // Без поля by: Telegram-id владельца покупателю знать незачем
    history: (order.history ?? []).map(({ status, at }) => ({ status, at })),
  };
}

export function createOrderRoutes({ store, sessions, orders, customers, context, getBot, getApi, log }) {
  const { checklist, requireGate } = context;

  // Позиции корзины с ценами из каталога; товары, которые нельзя продать в провинцию, считаются недоступными
  function cartState(session, shop, provinceCode) {
    const catalog = store.catalog();
    const lines = cartLines(session, catalog).map((line) => ({
      ...line,
      available: line.available && (!isRegulated(shop) || productAllowed(line.product, provinceCode, shop)),
    }));
    const sellable = lines.filter((line) => line.available);
    return {
      catalog,
      lines,
      sellable,
      count: sellable.reduce((sum, line) => sum + line.quantity, 0),
      itemsTotal: sellable.reduce((sum, line) => sum + line.sum, 0),
    };
  }

  const cartView = (state, shop) => ({
    ok: true,
    lines: state.lines.map((line) => ({
      productId: line.product.id,
      variantId: line.variant.id,
      title: line.product.title,
      variantTitle: line.product.variants.length > 1 ? line.variant.title : '',
      photo: photoUrl(line.product.photo),
      price: line.variant.price,
      quantity: line.quantity,
      sum: line.sum,
      available: line.available,
    })),
    count: state.count,
    itemsTotal: state.itemsTotal,
    minOrder: shop.minOrder,
    unavailableCount: state.lines.length - state.sellable.length,
  });

  function quoteFor(state, shop, provinceCode, deliveryId) {
    const option = deliveryOptions(shop).find((item) => item.id === deliveryId) ?? null;
    const price = option ? deliveryPrice(option, state.itemsTotal) : 0;
    const taxes = taxLines(state.itemsTotal, price, provinceCode, shop);
    const total = state.itemsTotal + price + taxes.reduce((sum, tax) => sum + tax.amount, 0);
    const signature = createHash('sha1')
      .update(JSON.stringify([state.sellable.map((line) => [line.product.id, line.variant.id, line.quantity, line.variant.price]), deliveryId ?? null, price, taxes.map((tax) => tax.amount), total]))
      .digest('hex')
      .slice(0, 20);
    return { option, deliveryPrice: price, taxLines: taxes, total, signature };
  }

  function sessionFor(auth) {
    const session = sessions.get(auth.user.id);
    return session;
  }

  // Товар, который можно положить в корзину: есть в каталоге, в наличии, разрешён в провинции
  function sellableVariant(catalog, shop, provinceCode, productId, variantId) {
    const product = catalog.productsById.get(String(productId ?? ''));
    const variant = product?.variants.find((item) => item.id === String(variantId ?? ''));
    if (!product || !variant) throw new HttpError(404, 'product-not-found');
    if (isRegulated(shop) && !productAllowed(product, provinceCode, shop)) throw new HttpError(404, 'product-not-found');
    if (!product.available) throw new HttpError(409, 'out-of-stock');
    return { product, variant };
  }

  async function sendToCustomer(chatId, text, extra = {}) {
    const api = getApi();
    if (!api) return;
    await api.sendMessage(chatId, text, { parse_mode: 'HTML', ...extra }).catch((error) => log.warn('Mini App: покупатель не получил сообщение', error.message));
  }

  return {
    'GET /api/app/cart': ({ auth }) => {
      const { shop, gate } = requireGate(auth);
      return cartView(cartState(sessionFor(auth), shop, gate.province), shop);
    },

    'POST /api/app/cart/add': ({ auth, body }) => {
      const { shop, gate } = requireGate(auth);
      const session = sessionFor(auth);
      const { product, variant } = sellableVariant(store.catalog(), shop, gate.province, body.productId, body.variantId);
      const quantity = Math.max(1, Math.min(maxQuantity, Math.floor(Number(body.quantity) || 1)));
      const result = addToCart(session, product.id, variant.id, quantity);
      if (!result.ok) throw new HttpError(409, result.reason);
      sessions.save();
      return cartView(cartState(session, shop, gate.province), shop);
    },

    // Точное количество позиции; 0 — убрать
    'POST /api/app/cart/set': ({ auth, body }) => {
      const { shop, gate } = requireGate(auth);
      const session = sessionFor(auth);
      const target = Math.max(0, Math.min(maxQuantity, Math.floor(Number(body.quantity) || 0)));
      const line = session.cart.find((item) => item.productId === String(body.productId) && item.variantId === String(body.variantId));
      if (!line && target > 0) sellableVariant(store.catalog(), shop, gate.province, body.productId, body.variantId);
      if (line) changeQuantity(session, line.productId, line.variantId, target - line.quantity);
      else if (target > 0) addToCart(session, String(body.productId), String(body.variantId), target);
      sessions.save();
      return cartView(cartState(session, shop, gate.province), shop);
    },

    'POST /api/app/cart/clear': ({ auth }) => {
      const { shop, gate } = requireGate(auth);
      const session = sessionFor(auth);
      clearCart(session);
      sessions.save();
      return cartView(cartState(session, shop, gate.province), shop);
    },

    // Расчёт заказа перед подтверждением: доставка, налоги, итог и подпись состава
    'POST /api/app/checkout/quote': ({ auth, body }) => {
      const { shop, gate } = requireGate(auth);
      const state = cartState(sessionFor(auth), shop, gate.province);
      const quote = quoteFor(state, shop, gate.province, String(body.deliveryId ?? ''));
      return { ok: true, itemsTotal: state.itemsTotal, deliveryPrice: quote.deliveryPrice, taxLines: quote.taxLines, total: quote.total, signature: quote.signature };
    },

    'POST /api/app/orders': async ({ auth, body }) => {
      const { shop, gate, customer } = requireGate(auth);
      const list = checklist();
      if (!featureEnabled(shop, list, 'checkout') || !featureEnabled(shop, list, 'delivery')) throw new HttpError(403, 'checkout-disabled');
      const regulated = isRegulated(shop);

      // Проверка документа: без загруженного документа заказ не принимаем; на проверке — заказ ждёт решения
      if (regulated && customer.ageStatus === 'rejected') throw new HttpError(403, 'age-rejected');
      if (regulated && customer.ageStatus === 'unverified') throw new HttpError(403, 'age-verification-required');

      const session = sessionFor(auth);
      if (orderLimitReached(session.orderTimes)) throw new HttpError(429, 'order-limit');
      const state = cartState(session, shop, gate.province);
      if (!state.sellable.length) throw new HttpError(409, 'cart-empty');
      if (state.itemsTotal < shop.minOrder) throw new HttpError(409, 'min-order');

      const delivery = deliveryOptions(shop).find((item) => item.id === String(body.deliveryId ?? ''));
      const payment = paymentOptions(shop).find((item) => item.id === String(body.paymentId ?? ''));
      const errors = {};
      if (!delivery) errors.deliveryId = 'required';
      if (!payment) errors.paymentId = 'required';
      const name = cleanInput(body.name, limits.name);
      if (name.length < 3) errors.name = 'invalid';
      const phone = normalizePhone(body.phone, { nanp: regulated && shop.regulated.country === 'CA' });
      if (!phone) errors.phone = 'invalid';
      let address = '';
      let city = '';
      let postalCode = '';
      let provinceCode = gate.province ?? '';
      if (delivery?.needsAddress) {
        address = cleanInput(body.address, limits.address);
        city = cleanInput(body.city, limits.city);
        if (address.length < 5) errors.address = 'invalid';
        if (city.length < 2) errors.city = 'invalid';
        if (regulated) {
          postalCode = normalizePostalCode(body.postalCode);
          provinceCode = String(body.province ?? gate.province ?? '').toUpperCase();
          if (!postalCode) errors.postalCode = 'invalid';
          else if (postalCodeProvince(postalCode) !== provinceCode) errors.postalCode = 'province-mismatch';
          if (provinceCode !== gate.province || !canSellTo(provinceCode, shop).allowed) errors.province = 'out-of-area';
        } else {
          postalCode = cleanInput(body.postalCode, 12);
        }
      }
      if (Object.keys(errors).length) throw new HttpError(422, 'invalid', 'Проверьте поля заказа', errors);

      const quote = quoteFor(state, shop, gate.province, delivery.id);
      if (body.signature !== quote.signature) {
        throw new HttpError(409, 'changed', 'Состав или цены изменились', { itemsTotal: state.itemsTotal, deliveryPrice: quote.deliveryPrice, taxLines: quote.taxLines, total: quote.total, signature: quote.signature });
      }

      const awaitingAgeCheck = regulated && customer.ageStatus !== 'verified';
      const user = auth.user;
      const draft = {
        source: 'miniapp',
        userId: user.id,
        chatId: user.id,
        username: user.username ?? null,
        telegramName: [user.first_name, user.last_name].filter(Boolean).join(' '),
        name,
        phone,
        delivery: { id: delivery.id, title: delivery.title, needsAddress: delivery.needsAddress, price: quote.deliveryPrice },
        deliveryAgeCheck: regulated ? Boolean(delivery.ageCheck) : false,
        minAge: regulated ? minAge(provinceCode) : null,
        address,
        city,
        postalCode,
        province: regulated ? provinceCode : null,
        location: null,
        payment: { id: payment.id, title: payment.title, details: payment.details, kind: payment.kind },
        comment: cleanInput(body.comment, limits.comment),
        items: state.sellable.map((line) => ({
          productId: line.product.id,
          variantId: line.variant.id,
          title: line.product.title,
          variantTitle: line.product.variants.length > 1 ? line.variant.title : '',
          price: line.variant.price,
          quantity: line.quantity,
          sum: line.sum,
        })),
        itemsTotal: state.itemsTotal,
        deliveryPrice: quote.deliveryPrice,
        taxLines: quote.taxLines,
        total: quote.total,
        currency: shop.currency,
        ageStatusAtOrder: regulated ? customer.ageStatus : null,
      };
      const order = orders.create(draft, Date.now(), { status: awaitingAgeCheck ? 'awaiting-age-check' : 'new' });

      session.profile = { name, phone, address: address || session.profile?.address || '' };
      session.orderTimes = [...session.orderTimes.filter((time) => Date.now() - time < 60 * 60 * 1000), Date.now()];
      clearCart(session);
      sessions.save();
      customers.saveContacts(user.id, { name, phone, address, city, postalCode });
      log.info(`Mini App: заказ №${order.number} на ${order.total}${awaitingAgeCheck ? ' (ждёт проверки документа)' : ''}`);

      // Владельцу — сразу, если документ уже подтверждён (иначе — после решения по документу), и раньше,
      // чем покупателю: пока заказ «новый» без карточки, его не должна подхватить минутная доотправка
      const bot = getBot();
      if (!awaitingAgeCheck && bot) await bot.notifyOwner(order).catch((error) => log.warn('Mini App: владелец не получил заказ', error.message));
      const locale = shopLocale(shop);
      await sendToCustomer(user.id, awaitingAgeCheck
        ? chatText(locale, 'order.placedAwaitingAge', { number: order.number })
        : chatText(locale, 'order.placed', { number: order.number, phone: escapeHtml(phone), payment: '' }));
      return { ok: true, order: publicOrder(order), awaitingAgeCheck };
    },

    'GET /api/app/orders': ({ auth }) => ({ ok: true, orders: orders.forUser(auth.user.id, 20).map(publicOrder) }),
  };
}
