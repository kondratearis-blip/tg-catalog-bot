// Маршрутизация апдейтов: команды, кнопки меню, инлайн-кнопки, поиск, оформление, действия владельца.
// Апдейты одного пользователя обрабатываются строго по очереди, разных — параллельно.
import { cancelText, checkoutExpired, createCheckout, noCommentText } from './checkout.mjs';
import { storeWarning } from './compliance/health-warnings.mjs';
import { province as provinceRules } from './compliance/provinces.mjs';
import { cleanInput, escapeHtml } from './format.mjs';
import { chatText } from './i18n.mjs';
import { customerStatusText, statuses } from './orders.mjs';
import { displayName, isOwner, tryPair } from './owner.mjs';
import { webAppUrl } from './profile.mjs';
import { createRenderer } from './renderer.mjs';
import {
  aboutScreen,
  adminScreen,
  cartScreen,
  catalogScreen,
  categoryScreen,
  mainKeyboard,
  menuButtons,
  myOrdersScreen,
  ownerOrderScreen,
  productScreen,
  searchScreen,
} from './screens.mjs';
import { addToCart, changeQuantity, clearCart } from './sessions.mjs';

const helpText = [
  '<b>Как пользоваться</b>',
  '',
  '🛍 <b>Каталог</b> — разделы и карточки товаров с фото. Листайте стрелками ◀ ▶, выбирайте вариант и количество.',
  '🛒 <b>Корзина</b> — проверьте состав и нажмите «Оформить».',
  '📦 <b>Мои заказы</b> — статусы ваших заказов.',
  '🔎 <b>Поиск</b> — просто напишите название, например «эспрессо».',
].join('\n');

const checkoutBusyText = 'Сейчас идёт оформление заказа. Завершите его или нажмите «✖ Отменить» — потом корзину можно менять.';
const notificationWindowMs = 3 * 24 * 60 * 60 * 1000;

export function createBot({ api, store, sessions, orders, photos, state, saveState, log, getPublicUrl = () => '' }) {
  const renderer = createRenderer({ api, photos, log });
  const queues = new Map();

  // Кнопка Mini App под сообщением (только при публичном https-адресе)
  function appButton(shop, screen = '') {
    const url = webAppUrl(getPublicUrl(), screen);
    if (!url) return null;
    return { inline_keyboard: [[{ text: chatText(shop.locale === 'en' ? 'en' : 'ru', 'app.open'), web_app: { url } }]] };
  }

  // Регулируемые товары: витрина только в Mini App за возрастным шлюзом — в чате приветствие,
  // предупреждение Health Canada и кнопка «Открыть магазин»; каталога в чате нет
  async function sendRegulatedGreeting(ctx) {
    const { shop } = ctx;
    const locale = shop.locale === 'en' ? 'en' : 'ru';
    const minAge = provinceRules(shop.regulated.province)?.minAge ?? 19;
    const text = chatText(locale, 'app.regulatedGreeting', {
      shopName: escapeHtml(shop.name),
      minAge,
      warning: escapeHtml(storeWarning(ctx.catalog.products, locale)),
    });
    const markup = appButton(shop);
    await api.sendMessage(ctx.chatId, text, { parse_mode: 'HTML', reply_markup: markup ?? { remove_keyboard: true } });
  }

  const context = (user, chatId) => {
    const session = sessions.get(user.id);
    // Брошенное оформление сгорает через час — дальше текст снова идёт в поиск
    if (checkoutExpired(session.checkout)) {
      session.checkout = null;
      sessions.save();
    }
    return {
      user,
      chatId,
      shop: store.shop(),
      catalog: store.catalog(),
      session,
      isOwner: isOwner(state, user.id),
    };
  };

  const show = (ctx, screen, message = null) => renderer.show(ctx.chatId, screen, message);

  // Заказы, карточка которых сейчас уходит владельцу: Mini App и минутная доотправка не шлют её дважды
  const notifying = new Set();

  async function notifyOwner(order) {
    if (state.ownerId === null || state.ownerId === undefined) {
      log.warn(`Заказ №${order.number}: владелец не привязан — уведомлю, когда привяжется`);
      return false;
    }
    if (notifying.has(order.number)) return true;
    // Перечитываем заказ: карточку могли уже отправить, пока этот вызов ждал своей очереди
    const fresh = orders.byNumber(order.number) ?? order;
    if (fresh.ownerMessageId) return true;
    notifying.add(order.number);
    try {
      const screen = ownerOrderScreen(fresh, store.shop());
      const message = await api.sendMessage(state.ownerId, screen.text, { parse_mode: 'HTML', reply_markup: { inline_keyboard: screen.keyboard } });
      orders.setOwnerMessage(fresh.number, message.message_id);
      return true;
    } catch (error) {
      log.error(`Заказ №${order.number}: не смог уведомить владельца — повторю позже`, error.message);
      return false;
    } finally {
      notifying.delete(order.number);
    }
  }

  const checkout = createCheckout({ api, orders, sessions, notifyOwner, log });

  // Смена статуса — из Telegram или со страницы настройки. Покупателю уходит уведомление.
  // actor — Telegram-id того, кто сменил статус (для истории заказа; покупателю не показывается)
  async function setOrderStatus(number, status, ownerMessage = null, { actor = null } = {}) {
    const result = orders.setStatus(number, status, Date.now(), { actor });
    if (!result.ok) return result;
    const { order } = result;
    const shop = store.shop();
    const screen = ownerOrderScreen(order, shop);
    const messageId = ownerMessage?.message_id ?? order.ownerMessageId;
    if (state.ownerId && messageId) {
      await api.editMessageText(state.ownerId, messageId, screen.text, { parse_mode: 'HTML', reply_markup: { inline_keyboard: screen.keyboard } })
        .catch((error) => log.warn(`Заказ №${number}: карточка владельца не обновлена`, error.message));
    }
    // Если покупатель как раз оформляет новый заказ — не сбиваем ему клавиатуру шага.
    // Регулируемые товары: кнопок чат-каталога нет — к статусу ничего не прикладываем
    const busy = Boolean(sessions.get(order.userId).checkout);
    const extra = shop.regulated || busy ? {} : { reply_markup: mainKeyboard };
    if (order.chatId) {
      await api.sendMessage(order.chatId, customerStatusText(order, shop), extra)
        .catch((error) => log.warn(`Заказ №${number}: покупатель не получил статус`, error.message));
    }
    log.info(`Заказ №${number}: ${status}`);
    return result;
  }

  // Заказы, о которых владелец ещё не узнал (не было связи или владелец не был привязан)
  async function retryOwnerNotifications(now = Date.now()) {
    if (state.ownerId === null || state.ownerId === undefined) return 0;
    let sent = 0;
    for (const order of orders.all()) {
      // Окно — от последней смены статуса: заказ, долго ждавший проверки документа, тоже доотправляется
      const since = order.history?.at(-1)?.at ?? order.createdAt;
      if (order.ownerMessageId || order.status !== 'new' || now - since > notificationWindowMs) continue;
      if (await notifyOwner(order)) sent += 1;
      else break;
    }
    if (sent) log.info(`Владельцу доотправлено заказов: ${sent}`);
    return sent;
  }

  // «Мои заказы»; в режиме регулируемых товаров вместо кнопки чат-каталога — кнопка Mini App
  function ordersScreen(ctx) {
    const screen = myOrdersScreen(ctx, orders.forUser(ctx.user.id));
    if (!ctx.shop.regulated || ctx.isOwner) return screen;
    const markup = appButton(ctx.shop, 'orders');
    return { ...screen, keyboard: markup ? markup.inline_keyboard : [] };
  }

  async function sendGreeting(ctx) {
    if (ctx.shop.regulated) return sendRegulatedGreeting(ctx);
    const greeting = ctx.shop.greeting || `Здравствуйте! Это «${ctx.shop.name}».`;
    await api.sendMessage(ctx.chatId, escapeHtml(greeting), { parse_mode: 'HTML', reply_markup: mainKeyboard });
    // Есть Mini App — кнопка открыть его; чат-каталог остаётся запасным вариантом
    const markup = appButton(ctx.shop);
    if (markup) await api.sendMessage(ctx.chatId, '🛍 Магазин в приложении — с фото, поиском и корзиной:', { reply_markup: markup });
    await show(ctx, catalogScreen(ctx));
  }

  // Прерывание оформления командой или кнопкой меню: корзина остаётся, клавиатура — основная
  async function interruptCheckout(ctx) {
    if (!ctx.session.checkout) return;
    ctx.session.checkout = null;
    sessions.save();
    await api.sendMessage(ctx.chatId, 'Оформление прервано — корзина сохранена.', { reply_markup: mainKeyboard });
  }

  async function handleCommand(ctx, command, payload, message) {
    if (command === '/start') {
      if (payload && !ctx.isOwner) {
        if (tryPair(state, payload, message.from)) {
          saveState();
          ctx.isOwner = true;
          log.info(`Владелец привязан: ${state.ownerName}`);
          await api.sendMessage(ctx.chatId, [
            `✅ Готово, ${escapeHtml(displayName(message.from))}! Вы — владелец магазина.`,
            '',
            'Сюда будут приходить новые заказы с кнопками статусов. /admin — заказы в работе и статистика. В карточке товара появилась кнопка «🔧 Снять с продажи».',
          ].join('\n'), { parse_mode: 'HTML', reply_markup: mainKeyboard });
          retryOwnerNotifications().catch((error) => log.warn('Доотправка заказов не удалась', error.message));
          return;
        }
        if (state.ownerId === null || state.ownerId === undefined) {
          await api.sendMessage(ctx.chatId, 'Ссылка для привязки владельца устарела или неверна. Откройте новую на странице настройки бота.');
        }
      }
      await sendGreeting(ctx);
      return;
    }
    if (command === '/shop') {
      if (ctx.shop.regulated) return sendRegulatedGreeting(ctx);
      const markup = appButton(ctx.shop);
      return markup ? api.sendMessage(ctx.chatId, '🛍 Магазин в приложении:', { reply_markup: markup }) : show(ctx, catalogScreen(ctx));
    }
    // Регулируемые товары: покупателю — только заказы и приглашение в Mini App, владельцу — всё
    if (ctx.shop.regulated && !ctx.isOwner && command !== '/orders') return sendRegulatedGreeting(ctx);
    if (command === '/catalog') return show(ctx, catalogScreen(ctx));
    if (command === '/cart') return show(ctx, cartScreen(ctx));
    if (command === '/orders') return show(ctx, ordersScreen(ctx));
    if (command === '/about') return show(ctx, aboutScreen(ctx));
    if (command === '/help') return api.sendMessage(ctx.chatId, helpText, { parse_mode: 'HTML', reply_markup: mainKeyboard });
    if (command === '/admin' && ctx.isOwner) return show(ctx, adminScreen(ctx, orders.stats(), orders.active()));
    return api.sendMessage(ctx.chatId, 'Такой команды нет. Откройте каталог кнопкой внизу или напишите, что ищете.', { reply_markup: mainKeyboard });
  }

  async function handleMenuButton(ctx, text) {
    if (text === menuButtons.catalog) return show(ctx, catalogScreen(ctx));
    if (text === menuButtons.cart) return show(ctx, cartScreen(ctx));
    if (text === menuButtons.orders) return show(ctx, ordersScreen(ctx));
    return show(ctx, aboutScreen(ctx));
  }

  async function handleMessage(message) {
    const user = message.from;
    const ctx = context(user, message.chat.id);
    const text = typeof message.text === 'string' ? message.text.trim() : '';
    const isMenuButton = Object.values(menuButtons).includes(text);

    if (text.startsWith('/')) {
      const [rawCommand, ...rest] = text.split(/\s+/);
      const command = rawCommand.split('@')[0].toLowerCase();
      // /start сам присылает основную клавиатуру, остальным командам предупреждение нужно
      if (command === '/start') ctx.session.checkout = null;
      else await interruptCheckout(ctx);
      await handleCommand(ctx, command, rest.join(' ').trim(), message);
      return;
    }
    // Регулируемые товары: поиска и оформления в чате нет — только приглашение в Mini App
    if (ctx.shop.regulated && !ctx.isOwner) {
      ctx.session.checkout = null;
      await sendRegulatedGreeting(ctx);
      return;
    }
    if (ctx.session.checkout && isMenuButton) {
      await interruptCheckout(ctx);
      await handleMenuButton(ctx, text);
      return;
    }
    if (ctx.session.checkout) {
      await checkout.handleMessage(ctx, message);
      return;
    }
    if (isMenuButton) return handleMenuButton(ctx, text);
    // Кнопки старой клавиатуры оформления, когда оформления уже нет
    if (text === cancelText || text === noCommentText) {
      await api.sendMessage(ctx.chatId, 'Оформление уже закрыто. Корзина — кнопкой внизу.', { reply_markup: mainKeyboard });
      return;
    }
    if (text) {
      const query = cleanInput(text, 60);
      if (query.length >= 2) return show(ctx, searchScreen(ctx, query));
    }
    await api.sendMessage(ctx.chatId, 'Напишите название товара — найду его в каталоге. Или откройте каталог кнопкой внизу 👇', { reply_markup: mainKeyboard });
  }

  // ack(text, alert) отвечает на нажатие сразу — до долгой правки сообщения (загрузка фото, паузы 429)
  async function routeCallback(ctx, data, message, ack) {
    const [kind, ...parts] = data.split(':');

    // Регулируемые товары: кнопки чат-каталога покупателю недоступны
    if (ctx.shop.regulated && !ctx.isOwner) {
      await ack();
      return sendRegulatedGreeting(ctx);
    }

    if (kind === 'x') return ack();
    if (kind === 'f') return ack('Напишите название в чат — например, «эспрессо» или «подарок».', true);
    if (kind === 'm') {
      await ack();
      return show(ctx, catalogScreen(ctx), message);
    }
    if (kind === 'c') {
      await ack();
      return show(ctx, categoryScreen(ctx, parts[0], Number(parts[1]) || 0), message);
    }
    if (kind === 'p') {
      const screen = productScreen(ctx, parts[0], Number(parts[1]) || 0, Number(parts[2]) || 1);
      if (!screen) {
        await ack('Этого товара уже нет в каталоге.');
        return show(ctx, catalogScreen(ctx), message);
      }
      await ack();
      return show(ctx, screen, message);
    }
    if (kind === 'k') {
      await ack();
      return show(ctx, cartScreen(ctx), message);
    }
    // Пока идёт оформление, состав корзины не меняем — иначе заказ разойдётся со сводкой
    if (['a', 'q', 'kx'].includes(kind) && ctx.session.checkout) return ack(checkoutBusyText, true);
    if (kind === 'a') {
      const product = ctx.catalog.productsById.get(parts[0]);
      const variant = product?.variants[Number(parts[1]) || 0];
      if (!product || !variant) return ack('Этого товара уже нет в каталоге.', true);
      if (!product.available) return ack('Товара сейчас нет в наличии.', true);
      const quantity = Number(parts[2]) || 1;
      const result = addToCart(ctx.session, product.id, variant.id, quantity);
      if (!result.ok) {
        return ack(result.reason === 'max-lines' ? 'В корзине уже 30 позиций — оформите заказ или уберите лишнее.' : 'Больше 99 штук одной позиции не добавить.', true);
      }
      sessions.save();
      const variantText = product.variants.length > 1 ? `, ${variant.title}` : '';
      await ack(`✅ В корзине: ${product.title}${variantText} × ${quantity}`);
      return show(ctx, productScreen(ctx, product.id, Number(parts[1]) || 0, 1), message);
    }
    if (kind === 'q') {
      changeQuantity(ctx.session, parts[0], parts[1], parts[2] === '+' ? 1 : -1);
      sessions.save();
      await ack();
      return show(ctx, cartScreen(ctx), message);
    }
    if (kind === 'kx') {
      clearCart(ctx.session);
      sessions.save();
      await ack('Корзина очищена');
      return show(ctx, cartScreen(ctx), message);
    }
    if (kind === 'o') {
      if (ctx.session.checkout) return ack('Оформление уже идёт — ответьте на вопрос ниже или нажмите «✖ Отменить».', true);
      const reason = checkout.blockReason(ctx);
      if (reason) return ack(reason, true);
      await ack();
      return checkout.start(ctx);
    }
    if (['od', 'op', 'ok', 'or', 'ox'].includes(kind)) {
      const answer = await checkout.handleCallback(ctx, data, message);
      return ack(answer?.text, answer?.alert);
    }

    // Дальше — только владелец
    if (['s', 'av', 'ad', 'oo'].includes(kind) && !ctx.isOwner) return ack('Недоступно', true);
    if (kind === 's') {
      const result = await setOrderStatus(Number(parts[0]), parts[1], message, { actor: ctx.user.id });
      if (!result.ok) return ack(result.reason === 'not-found' ? 'Заказ не найден' : 'Статус уже изменён', true);
      return ack(`${statuses[parts[1]]?.icon ?? ''} Заказ №${parts[0]}: ${statuses[parts[1]]?.label ?? parts[1]}`);
    }
    if (kind === 'av') {
      const product = ctx.catalog.productsById.get(parts[0]);
      if (!product) return ack('Товар не найден', true);
      if (!store.setAvailable(product.id, !product.available)) return ack('Не удалось сохранить каталог — подробности в журнале', true);
      await ack(product.available ? 'Снят с продажи' : 'Снова в продаже');
      const fresh = context(ctx.user, ctx.chatId);
      return show(fresh, productScreen(fresh, product.id, Number(parts[1]) || 0, Number(parts[2]) || 1), message);
    }
    if (kind === 'ad') {
      await ack('Обновлено');
      return show(ctx, adminScreen(ctx, orders.stats(), orders.active()), message);
    }
    if (kind === 'oo') {
      const order = orders.byNumber(parts[0]);
      if (!order) return ack('Заказ не найден', true);
      await ack();
      const screen = ownerOrderScreen(order, ctx.shop);
      const sent = await api.sendMessage(ctx.chatId, screen.text, { parse_mode: 'HTML', reply_markup: { inline_keyboard: screen.keyboard } });
      orders.setOwnerMessage(order.number, sent.message_id);
      return undefined;
    }
    return ack('Кнопка устарела — откройте каталог заново.');
  }

  async function handleCallback(query) {
    const ctx = context(query.from, query.message?.chat?.id ?? query.from.id);
    let answered = false;
    const ack = async (text, alert = false) => {
      if (answered) return;
      answered = true;
      await api.answerCallbackQuery(query.id, text, alert).catch(() => {});
    };
    try {
      if (!query.message) await ack('Сообщение устарело — откройте каталог заново.');
      else await routeCallback(ctx, String(query.data ?? ''), query.message, ack);
    } catch (error) {
      await ack('Не получилось — попробуйте ещё раз через минуту.');
      throw error;
    } finally {
      await ack();
    }
  }

  async function processUpdate(update) {
    if (update.message) {
      if (update.message.chat?.type !== 'private' || !update.message.from || update.message.from.is_bot) return;
      await handleMessage(update.message);
    } else if (update.callback_query) {
      const chatType = update.callback_query.message?.chat?.type;
      if (chatType && chatType !== 'private') return;
      await handleCallback(update.callback_query);
    }
  }

  return {
    setOrderStatus,
    retryOwnerNotifications,
    // Mini App создаёт заказы сам и просит бота сообщить владельцу
    notifyOwner,

    handleUpdate(update) {
      const userId = update.message?.from?.id ?? update.callback_query?.from?.id ?? 'unknown';
      const previous = queues.get(userId) ?? Promise.resolve();
      const run = previous.then(() => processUpdate(update)).catch((error) => log.error('Ошибка обработки апдейта', error));
      queues.set(userId, run);
      run.finally(() => {
        if (queues.get(userId) === run) queues.delete(userId);
      });
      return run;
    },
  };
}
