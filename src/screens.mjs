// Экраны бота: подпись (HTML), кнопки и список фото-кандидатов. Чистые функции — без Telegram.
import { escapeHtml, formatDateTime, formatMoney, normalizeSearch, plural, truncate, visibleLength } from './format.mjs';
import { deliveryPrice, nextStatuses, statuses } from './orders.mjs';
import { cartLines, cartSummary, maxQuantity, quantityInCart } from './sessions.mjs';

export const pageSize = 8;
export const captionLimit = 1024;
export const textLimit = 4096;

export const menuButtons = {
  catalog: '🛍 Каталог',
  cart: '🛒 Корзина',
  orders: '📦 Мои заказы',
  about: 'ℹ️ О магазине',
};

export const mainKeyboard = {
  keyboard: [
    [{ text: menuButtons.catalog }, { text: menuButtons.cart }],
    [{ text: menuButtons.orders }, { text: menuButtons.about }],
  ],
  resize_keyboard: true,
  is_persistent: true,
};

const button = (text, data) => ({ text, callback_data: data });
const money = (ctx, amount) => formatMoney(amount, ctx.shop.currency);

function cartButton(ctx) {
  const { count } = cartSummary(cartLines(ctx.session, ctx.catalog));
  return button(count ? `🛒 Корзина · ${count}` : '🛒 Корзина', 'k');
}

function priceFrom(ctx, product) {
  const prices = product.variants.map((variant) => variant.price);
  const minimum = Math.min(...prices);
  return prices.length > 1 && prices.some((price) => price !== minimum) ? `от ${money(ctx, minimum)}` : money(ctx, minimum);
}

function categoryLabel(category) {
  return category ? `${category.emoji ? `${category.emoji} ` : ''}${category.title}` : '';
}

// Подсказка про доставку для каталога и корзины
function deliveryHint(ctx, itemsTotal = null) {
  const courier = ctx.shop.delivery.find((option) => option.needsAddress) ?? ctx.shop.delivery[0];
  if (!courier) return '';
  if (courier.price === 0) return `🚚 ${courier.title} — бесплатно`;
  if (!courier.freeFrom) return `🚚 ${courier.title} — ${money(ctx, courier.price)}`;
  if (itemsTotal !== null && itemsTotal >= courier.freeFrom) return `🚚 ${courier.title} — бесплатно`;
  const rest = itemsTotal ? ` (ещё ${money(ctx, courier.freeFrom - itemsTotal)})` : '';
  return `🚚 ${courier.title} — ${money(ctx, courier.price)}, бесплатно от ${money(ctx, courier.freeFrom)}${rest}`;
}

export function catalogScreen(ctx) {
  const { shop, catalog } = ctx;
  const lines = [`<b>${escapeHtml(shop.name)}</b>${shop.tagline ? ` · ${escapeHtml(shop.tagline)}` : ''}`, ''];
  if (!catalog.categories.length) {
    lines.push('Каталог пока пуст — загляните чуть позже.');
  } else {
    lines.push('Выберите раздел 👇');
    const hint = deliveryHint(ctx);
    if (hint) lines.push('', escapeHtml(hint));
  }
  const labels = catalog.categories.map((category) => {
    const count = catalog.productsByCategory.get(category.id)?.length ?? 0;
    return button(`${categoryLabel(category)} · ${count}`, `c:${category.id}:0`);
  });
  // Короткие названия — по два в ряд, длинные — по одному
  const pairs = labels.every((item) => item.text.length <= 18);
  const keyboard = [];
  for (let index = 0; index < labels.length; index += pairs ? 2 : 1) keyboard.push(labels.slice(index, index + (pairs ? 2 : 1)));
  keyboard.push([button('🔎 Поиск', 'f'), cartButton(ctx)]);
  return { photos: [catalog.cover], text: lines.join('\n'), keyboard };
}

export function categoryScreen(ctx, categoryId, page = 0) {
  const { catalog } = ctx;
  const category = catalog.categoriesById.get(categoryId);
  if (!category) return catalogScreen(ctx);
  const products = catalog.productsByCategory.get(categoryId) ?? [];
  const pages = Math.max(1, Math.ceil(products.length / pageSize));
  const current = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  const slice = products.slice(current * pageSize, current * pageSize + pageSize);

  const lines = [`<b>${escapeHtml(categoryLabel(category))}</b>`];
  if (category.description) lines.push(`<i>${escapeHtml(category.description)}</i>`);
  lines.push('', products.length ? `${products.length} ${plural(products.length, 'товар', 'товара', 'товаров')} · выберите 👇` : 'Здесь пока пусто.');

  const keyboard = slice.map((product) => {
    const label = product.available ? `${product.title} · ${priceFrom(ctx, product)}` : `${product.title} · нет в наличии`;
    return [button(truncate(label, 60), `p:${product.id}:0:1`)];
  });
  if (pages > 1) {
    keyboard.push([
      button('◀', `c:${category.id}:${(current - 1 + pages) % pages}`),
      button(`${current + 1} / ${pages}`, 'x'),
      button('▶', `c:${category.id}:${(current + 1) % pages}`),
    ]);
  }
  keyboard.push([button('⬅ Каталог', 'm'), cartButton(ctx)]);
  return { photos: [category.photo, catalog.cover], text: lines.join('\n'), keyboard };
}

// Карточка товара. Выбранный вариант и количество живут в callback-данных — карточке не нужна память
export function productScreen(ctx, productId, variantIndex = 0, quantity = 1) {
  const { catalog } = ctx;
  const product = catalog.productsById.get(productId);
  if (!product) return null;
  const category = catalog.categoriesById.get(product.category);
  const siblings = catalog.productsByCategory.get(product.category) ?? [product];
  const position = Math.max(0, siblings.indexOf(product));
  const index = Math.min(Math.max(0, Number(variantIndex) || 0), product.variants.length - 1);
  const variant = product.variants[index];
  const amount = Math.min(maxQuantity, Math.max(1, Number(quantity) || 1));
  const inCart = quantityInCart(ctx.session, product.id);

  const lines = [`<b>${escapeHtml(product.title)}</b>`];
  if (category) lines.push(escapeHtml(categoryLabel(category)));
  if (product.description) lines.push('', escapeHtml(product.description));
  lines.push('');
  if (product.available) {
    lines.push(`<b>${money(ctx, variant.price)}</b>${product.variants.length > 1 || variant.title !== '1 шт.' ? ` · ${escapeHtml(variant.title)}` : ''}`);
  } else {
    lines.push('⛔ <b>Нет в наличии</b> — скоро вернётся');
  }
  if (inCart) lines.push(`🛒 В корзине: ${inCart} шт.`);

  const keyboard = [];
  const card = (variantAt, amountAt) => `p:${product.id}:${variantAt}:${amountAt}`;
  if (product.variants.length > 1) {
    const row = [];
    product.variants.forEach((entry, entryIndex) => {
      row.push(button(entryIndex === index ? `✓ ${entry.title}` : entry.title, card(entryIndex, amount)));
    });
    for (let start = 0; start < row.length; start += 3) keyboard.push(row.slice(start, start + 3));
  }
  if (product.available) {
    keyboard.push([
      button('−', card(index, Math.max(1, amount - 1))),
      button(`${amount} шт.`, 'x'),
      button('+', card(index, Math.min(maxQuantity, amount + 1))),
    ]);
    keyboard.push([button(`🛒 В корзину · ${money(ctx, variant.price * amount)}`, `a:${product.id}:${index}:${amount}`)]);
  } else {
    keyboard.push([button('⛔ Нет в наличии', 'x')]);
  }
  if (siblings.length > 1) {
    const previous = siblings[(position - 1 + siblings.length) % siblings.length];
    const next = siblings[(position + 1) % siblings.length];
    keyboard.push([
      button('◀', `p:${previous.id}:0:1`),
      button(`${position + 1} / ${siblings.length}`, 'x'),
      button('▶', `p:${next.id}:0:1`),
    ]);
  }
  keyboard.push([button('⬅ К разделу', `c:${product.category}:${Math.floor(position / pageSize)}`), cartButton(ctx)]);
  if (ctx.isOwner) {
    keyboard.push([button(product.available ? '🔧 Снять с продажи' : '🔧 Вернуть в продажу', `av:${product.id}:${index}:${amount}`)]);
  }
  return { photos: [product.photo, category?.photo, catalog.cover], text: lines.join('\n'), keyboard };
}

export function cartScreen(ctx) {
  const lines = cartLines(ctx.session, ctx.catalog);
  if (!lines.length) {
    return {
      photos: [ctx.catalog.cover],
      text: '<b>🛒 Корзина пуста</b>\n\nЗагляните в каталог — добавьте то, что понравилось 👇',
      keyboard: [[button('🛍 В каталог', 'm')]],
    };
  }
  const summary = cartSummary(lines);
  const header = ['<b>🛒 Корзина</b>', ''];
  const footer = [''];
  footer.push(`Сумма: <b>${money(ctx, summary.total)}</b>`);
  const hint = deliveryHint(ctx, summary.total);
  if (hint) footer.push(escapeHtml(hint));
  const minOrder = ctx.shop.minOrder;
  const enough = summary.count > 0 && summary.total >= minOrder;
  if (summary.count && !enough) footer.push(`Минимальный заказ — ${money(ctx, minOrder)}, добавьте ещё на ${money(ctx, minOrder - summary.total)}`);
  if (summary.unavailableCount) footer.push('⛔ Товары без наличия в заказ не войдут');

  // Подпись не длиннее 1024 символов: лишние позиции сворачиваются в «…и ещё N», кнопки остаются у всех
  const body = [];
  let hidden = 0;
  lines.forEach((line, index) => {
    const entry = line.available
      ? `${index + 1}. ${escapeHtml(line.product.title)}, ${escapeHtml(line.variant.title)}\n      ${line.quantity} × ${money(ctx, line.variant.price)} = ${money(ctx, line.sum)}`
      : `${index + 1}. <s>${escapeHtml(line.product.title)}, ${escapeHtml(line.variant.title)}</s> — нет в наличии`;
    const candidate = [...header, ...body, entry, `…и ещё ${lines.length} поз.`, ...footer].join('\n');
    if (visibleLength(candidate) > captionLimit - 10) hidden += 1;
    else body.push(entry);
  });
  if (hidden) body.push(`…и ещё ${hidden} ${plural(hidden, 'позиция', 'позиции', 'позиций')}`);

  const keyboard = lines.map((line) => {
    const variantIndex = line.product.variants.indexOf(line.variant);
    const title = truncate(`${line.product.title}${line.product.variants.length > 1 ? `, ${line.variant.title}` : ''}`, 26);
    return [
      button('−', `q:${line.product.id}:${line.variant.id}:-`),
      button(`${title} × ${line.quantity}`, `p:${line.product.id}:${variantIndex}:1`),
      button('+', `q:${line.product.id}:${line.variant.id}:+`),
    ];
  });
  keyboard.push([
    button('🧹 Очистить', 'kx'),
    button(enough ? `✅ Оформить · ${money(ctx, summary.total)}` : '✅ Оформить', 'o'),
  ]);
  keyboard.push([button('⬅ В каталог', 'm')]);
  return { photos: [ctx.catalog.cover], text: [...header, ...body, ...footer].join('\n'), keyboard };
}

// Поиск по названию, описанию и разделу; совпадения в названии — выше
export function searchProducts(catalog, query, limit = 8) {
  const words = normalizeSearch(query).split(' ').filter((word) => word.length >= 2);
  if (!words.length) return [];
  const results = [];
  for (const product of catalog.products) {
    const title = normalizeSearch(product.title);
    const haystack = `${title} ${normalizeSearch(product.description)} ${normalizeSearch(catalog.categoriesById.get(product.category)?.title)}`;
    if (!words.every((word) => haystack.includes(word))) continue;
    const score = words.filter((word) => title.includes(word)).length * 2 + (product.available ? 1 : 0);
    results.push({ product, score });
  }
  return results.sort((a, b) => b.score - a.score).slice(0, limit).map((item) => item.product);
}

export function searchScreen(ctx, query) {
  const found = searchProducts(ctx.catalog, query);
  const shown = escapeHtml(truncate(query, 40));
  if (!found.length) {
    return {
      photos: [],
      text: `🔎 По запросу «${shown}» ничего не нашлось.\n\nПопробуйте другое слово или откройте каталог 👇`,
      keyboard: [[button('🛍 Каталог', 'm')]],
    };
  }
  return {
    photos: [],
    text: `🔎 Нашлось по запросу «${shown}»: ${found.length}`,
    keyboard: [
      ...found.map((product) => [button(truncate(`${product.title} · ${product.available ? priceFrom(ctx, product) : 'нет в наличии'}`, 60), `p:${product.id}:0:1`)]),
      [button('🛍 Весь каталог', 'm')],
    ],
  };
}

export function aboutScreen(ctx) {
  const { shop } = ctx;
  const lines = [`<b>${escapeHtml(shop.name)}</b>${shop.tagline ? ` · ${escapeHtml(shop.tagline)}` : ''}`];
  if (shop.about) lines.push('', escapeHtml(shop.about));
  lines.push('');
  if (shop.address) lines.push(`📍 ${escapeHtml(shop.address)}`);
  if (shop.hours) lines.push(`🕘 ${escapeHtml(shop.hours)}`);
  if (shop.phone) lines.push(`📞 ${escapeHtml(shop.phone)}`);
  if (shop.delivery.length) {
    lines.push('', '<b>Как получить</b>');
    for (const option of shop.delivery) {
      const price = option.price === 0 ? 'бесплатно' : option.freeFrom ? `${money(ctx, option.price)}, бесплатно от ${money(ctx, option.freeFrom)}` : money(ctx, option.price);
      lines.push(`• ${escapeHtml(option.title)} — ${price}${option.note ? `. ${escapeHtml(option.note)}` : ''}`);
    }
  }
  if (shop.payment.length) {
    lines.push('', '<b>Оплата</b>');
    for (const option of shop.payment) lines.push(`• ${escapeHtml(option.title)}`);
  }
  const keyboard = [];
  if (shop.managerUsername) keyboard.push([{ text: '✉️ Написать нам', url: `https://t.me/${shop.managerUsername}` }]);
  for (const link of shop.links) keyboard.push([{ text: link.title, url: link.url }]);
  keyboard.push([button('🛍 Каталог', 'm')]);
  return { photos: [], text: lines.join('\n'), keyboard };
}

export function myOrdersScreen(ctx, orders) {
  if (!orders.length) {
    return { photos: [], text: '📦 У вас пока нет заказов.\n\nКаталог — по кнопке ниже 👇', keyboard: [[button('🛍 Каталог', 'm')]] };
  }
  const lines = ['<b>📦 Ваши заказы</b>'];
  for (const order of orders) {
    const status = statuses[order.status] ?? { icon: '•', label: order.status };
    const items = order.items.map((item) => `${escapeHtml(item.title)} × ${item.quantity}`).join(', ');
    lines.push('', `<b>№${order.number}</b> · ${formatDateTime(order.createdAt)} · ${money(ctx, order.total)}`, `${status.icon} ${status.label}`, truncate(items, 200));
  }
  return { photos: [], text: lines.join('\n'), keyboard: [[button('🛍 Каталог', 'm')]] };
}

// Строки состава заказа и итогов — общие для подтверждения, владельца и покупателя.
// shownItems — сколько позиций расписать (остальные — строкой «…и ещё N»), чтобы влезть в лимит Telegram
export function orderBody(order, currency, shownItems = order.items.length) {
  const lines = order.items.slice(0, shownItems).map((item, index) => `${index + 1}. ${escapeHtml(item.title)}${item.variantTitle ? `, ${escapeHtml(item.variantTitle)}` : ''} × ${item.quantity} — ${formatMoney(item.sum, currency)}`);
  const hidden = order.items.length - shownItems;
  if (hidden > 0) lines.push(`…и ещё ${hidden} ${plural(hidden, 'позиция', 'позиции', 'позиций')}`);
  lines.push('', `Товары: ${formatMoney(order.itemsTotal, currency)}`);
  if (order.delivery) lines.push(`${escapeHtml(order.delivery.title)}: ${order.deliveryPrice ? formatMoney(order.deliveryPrice, currency) : 'бесплатно'}`);
  for (const tax of order.taxLines ?? []) lines.push(`${escapeHtml(tax.label)}: ${formatMoney(tax.amount, currency)}`);
  lines.push(`<b>Итого: ${formatMoney(order.total, currency)}</b>`);
  return lines;
}

// Собирает текст заказа, сокращая список позиций, пока сообщение не влезет в 4096 символов
export function fitOrderText(build, itemsCount, limit = textLimit - 96) {
  let shown = itemsCount;
  let text = build(shown);
  while (visibleLength(text) > limit && shown > 1) {
    shown -= 1;
    text = build(shown);
  }
  return text;
}

export function orderDetails(order) {
  const lines = [];
  if (order.delivery?.needsAddress) {
    const fullAddress = [order.address, order.city, order.province, order.postalCode].filter(Boolean).join(', ');
    if (fullAddress) lines.push(`📍 ${escapeHtml(fullAddress)}`);
    if (order.location) lines.push(`📍 <a href="https://maps.google.com/?q=${order.location.latitude},${order.location.longitude}">Геопозиция на карте</a>`);
  } else if (order.delivery) {
    lines.push(`🏪 ${escapeHtml(order.delivery.title)}`);
  }
  if (order.payment) lines.push(`💳 ${escapeHtml(order.payment.title)}`);
  if (order.comment) lines.push(`💬 ${escapeHtml(order.comment)}`);
  // Регулируемые товары: вручать только совершеннолетнему после проверки документа
  if (order.deliveryAgeCheck) lines.push(`🪪 Вручать только лицу ${order.minAge ?? 19}+ с документом с фото`);
  return lines;
}

// Карточка заказа для владельца со ссылкой на покупателя и кнопками статусов
export function ownerOrderScreen(order, shop) {
  const status = statuses[order.status] ?? { icon: '•', label: order.status };
  const customer = `<a href="tg://user?id=${order.userId}">${escapeHtml(order.name || order.telegramName || 'Покупатель')}</a>${order.username ? ` (@${escapeHtml(order.username)})` : ''}`;
  const text = fitOrderText((items) => [
    `${status.icon} <b>Заказ №${order.number}</b> · ${status.label}`,
    `${formatDateTime(order.createdAt)} · ${formatMoney(order.total, order.currency ?? shop.currency)}${order.source === 'miniapp' ? ' · Mini App' : ''}`,
    '',
    `👤 ${customer}`,
    `📞 ${escapeHtml(order.phone)}`,
    ...orderDetails(order),
    '',
    ...orderBody(order, order.currency ?? shop.currency, items),
  ].join('\n'), order.items.length);
  const labels = {
    new: '🆕 В работу',
    accepted: '✅ Принять',
    delivering: '🚚 Передан курьеру',
    ready: '📦 Готов к выдаче',
    done: '✔️ Выполнен',
    cancelled: '✖️ Отменить',
  };
  const buttons = nextStatuses(order).map((next) => button(labels[next], `s:${order.number}:${next}`));
  return { photos: [], text, keyboard: buttons.length ? [buttons] : [] };
}

export function adminScreen(ctx, stats, activeOrders) {
  const lines = [
    '<b>🔧 Панель владельца</b>',
    '',
    `Сегодня: ${stats.today.count} ${plural(stats.today.count, 'заказ', 'заказа', 'заказов')} · ${money(ctx, stats.today.total)}`,
    `За 7 дней: ${stats.week.count} · ${money(ctx, stats.week.total)}`,
    `В работе: ${stats.active}`,
  ];
  if (stats.top.length) {
    lines.push('', '<b>Чаще всего берут (30 дней)</b>');
    stats.top.forEach((item, index) => lines.push(`${index + 1}. ${escapeHtml(item.title)} — ${item.quantity} шт.`));
  }
  if (!activeOrders.length) lines.push('', 'Активных заказов нет.');
  const keyboard = activeOrders.slice(-10).reverse().map((order) => {
    const status = statuses[order.status] ?? { icon: '•' };
    return [button(`${status.icon} №${order.number} · ${formatMoney(order.total, order.currency ?? ctx.shop.currency)} · ${truncate(order.name || '', 16)}`, `oo:${order.number}`)];
  });
  keyboard.push([button('🔄 Обновить', 'ad')]);
  return { photos: [], text: lines.join('\n'), keyboard };
}

export function deliveryOptionLabel(ctx, option, itemsTotal) {
  const price = deliveryPrice(option, itemsTotal);
  const icon = option.needsAddress ? '🚚' : '🏪';
  return `${icon} ${option.title} · ${price ? money(ctx, price) : 'бесплатно'}`;
}
