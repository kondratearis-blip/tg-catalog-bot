// Оформление заказа по шагам: получение → оплата → имя → телефон → адрес → комментарий → проверка.
// Шаг хранится в session.checkout, ответы — там же; заказ создаётся только после «Подтвердить».
import { cleanInput, escapeHtml, formatMoney, normalizePhone, truncate } from './format.mjs';
import { deliveryPrice, orderLimitReached } from './orders.mjs';
import { deliveryOptionLabel, fitOrderText, mainKeyboard, orderBody, orderDetails } from './screens.mjs';
import { cartLines, cartSummary, clearCart } from './sessions.mjs';

export const cancelText = '✖ Отменить';
export const noCommentText = 'Без комментария';
const shareContactText = '📱 Отправить мой номер';
const shareLocationText = '📍 Отправить геопозицию';

const limits = { name: 60, address: 300, comment: 500 };
export const checkoutLifetimeMs = 60 * 60 * 1000;

// Брошенное оформление (час без ответа) больше не перехватывает сообщения
export function checkoutExpired(checkout, now = Date.now()) {
  return Boolean(checkout) && now - (checkout.updatedAt ?? checkout.startedAt ?? 0) > checkoutLifetimeMs;
}

// Тексты кнопок-подсказок не принимаем как ответ (их могли напечатать или нажать на старой клавиатуре)
const buttonTexts = new Set([cancelText, noCommentText, shareContactText, shareLocationText]);
const button = (text, data) => ({ text, callback_data: data });
const cancelRow = [{ text: cancelText }];
const replyKeyboard = (rows) => ({ keyboard: [...rows, cancelRow], resize_keyboard: true, one_time_keyboard: true, input_field_placeholder: 'Напишите ответ' });

function selectedDelivery(shop, checkout) {
  return shop.delivery.find((option) => option.id === checkout.deliveryId) ?? null;
}

function selectedPayment(shop, checkout) {
  return shop.payment.find((option) => option.id === checkout.paymentId) ?? null;
}

// Список шагов зависит от настроек магазина и выбранного способа получения
export function checkoutSteps(shop, checkout) {
  const steps = [];
  if (shop.delivery.length > 1) steps.push('delivery');
  if (shop.payment.length > 1) steps.push('payment');
  steps.push('name', 'phone');
  if (selectedDelivery(shop, checkout)?.needsAddress) steps.push('address');
  steps.push('comment');
  return steps;
}

function nextStep(shop, checkout) {
  const filled = {
    delivery: Boolean(selectedDelivery(shop, checkout)),
    payment: Boolean(selectedPayment(shop, checkout)),
    name: Boolean(checkout.name),
    phone: Boolean(checkout.phone),
    address: Boolean(checkout.address || checkout.location),
    comment: checkout.comment !== null && checkout.comment !== undefined,
  };
  return checkoutSteps(shop, checkout).find((step) => !filled[step]) ?? 'confirm';
}

// Состав будущего заказа из корзины: только товары в наличии, цены — текущие из каталога
export function draftOrder(ctx) {
  const { shop, catalog, session, user, chatId } = ctx;
  const checkout = session.checkout ?? {};
  const lines = cartLines(session, catalog).filter((line) => line.available);
  const itemsTotal = lines.reduce((sum, line) => sum + line.sum, 0);
  const delivery = selectedDelivery(shop, checkout);
  const payment = selectedPayment(shop, checkout);
  const price = deliveryPrice(delivery, itemsTotal);
  return {
    userId: user.id,
    chatId,
    username: user.username ?? null,
    telegramName: [user.first_name, user.last_name].filter(Boolean).join(' '),
    name: checkout.name ?? '',
    phone: checkout.phone ?? '',
    delivery: delivery ? { id: delivery.id, title: delivery.title, needsAddress: delivery.needsAddress, price } : null,
    address: delivery?.needsAddress ? checkout.address ?? '' : '',
    location: delivery?.needsAddress ? checkout.location ?? null : null,
    payment: payment ? { id: payment.id, title: payment.title, details: payment.details } : null,
    comment: checkout.comment ?? '',
    items: lines.map((line) => ({
      productId: line.product.id,
      variantId: line.variant.id,
      title: line.product.title,
      variantTitle: line.product.variants.length > 1 || line.variant.title !== '1 шт.' ? line.variant.title : '',
      price: line.variant.price,
      quantity: line.quantity,
      sum: line.sum,
    })),
    itemsTotal,
    deliveryPrice: price,
    total: itemsTotal + price,
    currency: shop.currency,
  };
}

export function createCheckout({ api, orders, sessions, notifyOwner, log }) {
  const money = (ctx, amount) => formatMoney(amount, ctx.shop.currency);

  function stepTitle(ctx, step) {
    const index = checkoutSteps(ctx.shop, ctx.session.checkout).indexOf(step);
    return `<b>Оформление заказа</b> · шаг ${index + 1}`;
  }

  async function ask(ctx) {
    const { shop, session, chatId, user } = ctx;
    const checkout = session.checkout;
    const step = nextStep(shop, checkout);
    checkout.step = step;
    checkout.updatedAt = Date.now();
    sessions.save();
    const profile = session.profile ?? {};

    if (step === 'delivery') {
      const { total } = cartSummary(cartLines(session, ctx.catalog));
      const keyboard = shop.delivery.map((option, index) => [button(deliveryOptionLabel(ctx, option, total), `od:${index}`)]);
      keyboard.push([button(cancelText, 'ox')]);
      return api.sendMessage(chatId, `${stepTitle(ctx, step)}\n\nКак получить заказ?`, { parse_mode: 'HTML', reply_markup: { inline_keyboard: keyboard } });
    }
    if (step === 'payment') {
      const keyboard = shop.payment.map((option, index) => [button(`💳 ${option.title}`, `op:${index}`)]);
      keyboard.push([button(cancelText, 'ox')]);
      return api.sendMessage(chatId, `${stepTitle(ctx, step)}\n\nКак удобнее оплатить?`, { parse_mode: 'HTML', reply_markup: { inline_keyboard: keyboard } });
    }
    if (step === 'name') {
      const suggestions = [...new Set([profile.name, user.first_name].filter(Boolean).map((name) => truncate(name, limits.name)))];
      return api.sendMessage(chatId, `${stepTitle(ctx, step)}\n\nКак к вам обращаться?`, {
        parse_mode: 'HTML',
        reply_markup: replyKeyboard(suggestions.length ? [suggestions.map((text) => ({ text }))] : []),
      });
    }
    if (step === 'phone') {
      const rows = [[{ text: shareContactText, request_contact: true }]];
      if (profile.phone) rows.push([{ text: profile.phone }]);
      return api.sendMessage(chatId, `${stepTitle(ctx, step)}\n\nВаш номер телефона — по нему подтвердим заказ.\nНажмите кнопку или напишите номер, например +996 555 123 456.`, {
        parse_mode: 'HTML',
        reply_markup: replyKeyboard(rows),
      });
    }
    if (step === 'address') {
      const rows = [[{ text: shareLocationText, request_location: true }]];
      if (profile.address && profile.address.length <= 60) rows.push([{ text: profile.address }]);
      return api.sendMessage(chatId, `${stepTitle(ctx, step)}\n\nАдрес доставки: улица, дом, квартира, ориентир. Можно отправить геопозицию кнопкой.`, {
        parse_mode: 'HTML',
        reply_markup: replyKeyboard(rows),
      });
    }
    if (step === 'comment') {
      return api.sendMessage(chatId, `${stepTitle(ctx, step)}\n\nКомментарий к заказу? Например, удобное время или текст открытки.`, {
        parse_mode: 'HTML',
        reply_markup: replyKeyboard([[{ text: noCommentText }]]),
      });
    }
    return sendSummary(ctx);
  }

  function summaryText(ctx, draft, header) {
    return fitOrderText((items) => [
      header, '', ...orderBody(draft, ctx.shop.currency, items), '',
      ...orderDetails(draft),
      `👤 ${escapeHtml(draft.name)}, ${escapeHtml(draft.phone)}`,
    ].join('\n'), draft.items.length);
  }

  const signature = (draft) => JSON.stringify([draft.items.map((item) => [item.productId, item.variantId, item.quantity, item.price]), draft.total]);

  async function sendSummary(ctx) {
    const draft = draftOrder(ctx);
    ctx.session.checkout.summarySignature = signature(draft);
    const message = await api.sendMessage(ctx.chatId, summaryText(ctx, draft, '<b>Проверьте заказ</b>'), {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [button(`✅ Подтвердить · ${money(ctx, draft.total)}`, 'ok')],
          [button('✏️ Изменить данные', 'or'), button(cancelText, 'ox')],
        ],
      },
    });
    ctx.session.checkout.summaryMessageId = message.message_id;
    sessions.save();
    return message;
  }

  // Проверки перед началом и перед подтверждением; null — всё в порядке
  function blockReason(ctx) {
    const summary = cartSummary(cartLines(ctx.session, ctx.catalog));
    if (!summary.count) return 'Корзина пуста — добавьте товары из каталога.';
    if (summary.total < ctx.shop.minOrder) return `Минимальный заказ — ${money(ctx, ctx.shop.minOrder)}. Добавьте ещё на ${money(ctx, ctx.shop.minOrder - summary.total)}.`;
    if (orderLimitReached(ctx.session.orderTimes)) return 'Слишком много заказов за час. Напишите нам — оформим вручную.';
    return null;
  }

  async function cancel(ctx, text = 'Оформление отменено. Корзина сохранена — вернуться к ней можно в любой момент.') {
    ctx.session.checkout = null;
    sessions.save();
    await api.sendMessage(ctx.chatId, text, { reply_markup: mainKeyboard });
  }

  async function confirm(ctx, callbackMessage) {
    const reason = blockReason(ctx);
    if (reason) {
      await cancel(ctx, `Не получилось оформить: ${reason}`);
      return;
    }
    const draft = draftOrder(ctx);
    if (signature(draft) !== ctx.session.checkout.summarySignature) {
      if (callbackMessage) await api.editMessageReplyMarkup(ctx.chatId, callbackMessage.message_id, { inline_keyboard: [] }).catch(() => {});
      await api.sendMessage(ctx.chatId, 'Состав или цены изменились — проверьте заказ ещё раз 👇');
      await sendSummary(ctx);
      return;
    }
    const order = orders.create(draft);
    const { session } = ctx;
    session.profile = { name: draft.name, phone: draft.phone, address: draft.address || session.profile?.address || '' };
    session.orderTimes = [...session.orderTimes.filter((time) => Date.now() - time < 60 * 60 * 1000), Date.now()];
    session.checkout = null;
    clearCart(session);
    sessions.save();
    log.info(`Новый заказ №${order.number} на ${order.total}`);

    if (callbackMessage) {
      await api.editMessageText(ctx.chatId, callbackMessage.message_id, summaryText(ctx, order, `✅ <b>Заказ №${order.number} оформлен</b>`), { parse_mode: 'HTML' })
        .catch((error) => log.warn('Не обновил сводку заказа', error.message));
    }
    const lines = [`🎉 Спасибо! Заказ <b>№${order.number}</b> получен.`, '', `Скоро подтвердим его и свяжемся с вами по номеру ${escapeHtml(order.phone)}. Статус заказа придёт сюда же.`];
    if (order.payment?.details) lines.push('', `💳 ${escapeHtml(order.payment.details)}`);
    await api.sendMessage(ctx.chatId, lines.join('\n'), { parse_mode: 'HTML', reply_markup: mainKeyboard });
    await notifyOwner(order);
  }

  return {
    blockReason,
    cancel,

    async start(ctx) {
      ctx.session.checkout = {
        step: null,
        deliveryId: ctx.shop.delivery.length === 1 ? ctx.shop.delivery[0].id : null,
        paymentId: ctx.shop.payment.length === 1 ? ctx.shop.payment[0].id : null,
        name: '',
        phone: '',
        address: '',
        location: null,
        comment: null,
        startedAt: Date.now(),
      };
      return ask(ctx);
    },

    // Сообщение во время оформления; true — сообщение обработано здесь
    async handleMessage(ctx, message) {
      const checkout = ctx.session.checkout;
      const text = typeof message.text === 'string' ? message.text.trim() : '';
      if (text === cancelText) {
        await cancel(ctx);
        return true;
      }
      const step = checkout.step ?? nextStep(ctx.shop, checkout);

      if (buttonTexts.has(text) && !(step === 'comment' && text === noCommentText)) {
        await api.sendMessage(ctx.chatId, step === 'address' ? 'Нажмите кнопку «📍 Отправить геопозицию» или напишите адрес текстом.' : 'Ответьте на вопрос выше 👆 или нажмите «✖ Отменить».');
        return true;
      }
      if (step === 'name' && text) {
        const name = cleanInput(text, limits.name);
        if (name.length < 2) return api.sendMessage(ctx.chatId, 'Напишите имя — хотя бы две буквы.').then(() => true);
        checkout.name = name;
      } else if (step === 'phone' && (message.contact || text)) {
        const phone = normalizePhone(message.contact?.phone_number ?? text);
        if (!phone) return api.sendMessage(ctx.chatId, 'Не похоже на номер телефона. Пример: +996 555 123 456').then(() => true);
        checkout.phone = phone;
      } else if (step === 'address' && (message.location || text)) {
        if (message.location) {
          checkout.location = { latitude: message.location.latitude, longitude: message.location.longitude };
          checkout.address = '';
        } else {
          const address = cleanInput(text, limits.address);
          if (address.length < 5) return api.sendMessage(ctx.chatId, 'Напишите адрес подробнее: улица, дом, квартира.').then(() => true);
          checkout.address = address;
          checkout.location = null;
        }
      } else if (step === 'comment' && text) {
        checkout.comment = text === noCommentText ? '' : cleanInput(text, limits.comment);
      } else if (step === 'delivery' || step === 'payment' || step === 'confirm') {
        await api.sendMessage(ctx.chatId, 'Выберите вариант кнопкой в сообщении выше 👆 или нажмите «✖ Отменить».');
        return true;
      } else {
        const hints = {
          name: 'Напишите, как к вам обращаться.',
          phone: 'Пришлите номер кнопкой «📱 Отправить мой номер» или напишите его.',
          address: 'Напишите адрес или отправьте геопозицию кнопкой.',
          comment: 'Напишите комментарий или нажмите «Без комментария».',
        };
        await api.sendMessage(ctx.chatId, `${hints[step] ?? 'Ответьте на вопрос выше.'} Передумали — «✖ Отменить».`);
        return true;
      }
      sessions.save();
      await ask(ctx);
      return true;
    },

    // Кнопки оформления; возвращает текст всплывающей подсказки (или пусто)
    async handleCallback(ctx, data, callbackMessage) {
      const checkout = ctx.session.checkout;
      if (!checkout) return { text: 'Это оформление уже закрыто. Откройте корзину заново.', alert: true };
      if (data === 'ox') {
        await api.editMessageReplyMarkup(ctx.chatId, callbackMessage.message_id, { inline_keyboard: [] }).catch(() => {});
        await cancel(ctx);
        return {};
      }
      if (data === 'or') {
        await api.editMessageReplyMarkup(ctx.chatId, callbackMessage.message_id, { inline_keyboard: [] }).catch(() => {});
        Object.assign(checkout, {
          deliveryId: ctx.shop.delivery.length === 1 ? ctx.shop.delivery[0].id : null,
          paymentId: ctx.shop.payment.length === 1 ? ctx.shop.payment[0].id : null,
          name: '',
          phone: '',
          address: '',
          location: null,
          comment: null,
        });
        await ask(ctx);
        return {};
      }
      if (data === 'ok') {
        if (checkout.step !== 'confirm' || checkout.summaryMessageId !== callbackMessage.message_id) {
          return { text: 'Эта сводка устарела — подтвердите последнюю.', alert: true };
        }
        await confirm(ctx, callbackMessage);
        return {};
      }
      const [kind, rawIndex] = data.split(':');
      const index = Number(rawIndex);
      if (kind === 'od' && checkout.step === 'delivery' && ctx.shop.delivery[index]) {
        checkout.deliveryId = ctx.shop.delivery[index].id;
        await api.editMessageText(ctx.chatId, callbackMessage.message_id, `Получение: <b>${escapeHtml(ctx.shop.delivery[index].title)}</b>`, { parse_mode: 'HTML' }).catch(() => {});
      } else if (kind === 'op' && checkout.step === 'payment' && ctx.shop.payment[index]) {
        checkout.paymentId = ctx.shop.payment[index].id;
        await api.editMessageText(ctx.chatId, callbackMessage.message_id, `Оплата: <b>${escapeHtml(ctx.shop.payment[index].title)}</b>`, { parse_mode: 'HTML' }).catch(() => {});
      } else {
        return { text: 'Этот вопрос уже позади.' };
      }
      sessions.save();
      await ask(ctx);
      return {};
    },
  };
}
