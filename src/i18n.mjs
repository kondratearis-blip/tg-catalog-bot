// Тексты сообщений в чат (статусы заказа, решения по документу, приглашение в Mini App) — русский и английский.
// Язык: shop.locale; для английского магазина покупатель с русским Telegram всё равно получает английский —
// так тексты совпадают с витриной Mini App.

const texts = {
  ru: {
    'status.accepted': ({ number, payment }) => `✅ Заказ №${number} подтверждён — уже собираем.${payment ? `\n\n💳 ${payment}` : ''}`,
    'status.delivering': ({ number, ageCheck, minAge }) => `🚚 Заказ №${number} передан курьеру — скоро будет у вас.${ageCheck ? `\nПри получении понадобится документ с фото: вручаем только лицам ${minAge}+.` : ''}`,
    'status.ready': ({ number, place, ageCheck, minAge }) => `📦 Заказ №${number} готов к выдаче.${place ? `\nЖдём вас: ${place}` : ''}${ageCheck ? `\nВозьмите документ с фото: выдаём только лицам ${minAge}+.` : ''}`,
    'status.done': ({ number, shopName }) => `✔️ Заказ №${number} выполнен. Спасибо, что выбрали «${shopName}»!`,
    'status.cancelled': ({ number }) => `✖️ Заказ №${number} отменён. Если это ошибка — напишите нам, разберёмся.`,
    'status.new': ({ number }) => `🆕 Заказ №${number} принят в работу.`,
    'status.awaiting-age-check': ({ number }) => `🪪 Заказ №${number} ждёт проверки документа. Как только проверим — сообщим.`,
    'status.other': ({ number, label }) => `Заказ №${number}: ${label}`,
    'order.placed': ({ number, phone, payment }) => `🎉 Спасибо! Заказ <b>№${number}</b> получен.\n\nСкоро подтвердим его и свяжемся с вами по номеру ${phone}. Статус заказа придёт сюда же.${payment ? `\n\n💳 ${payment}` : ''}`,
    'order.placedAwaitingAge': ({ number }) => `🎉 Заказ <b>№${number}</b> получен.\n\n🪪 Сначала проверим ваш документ — обычно в течение рабочего дня. Статус придёт сюда же.`,
    'age.verified': () => '✅ Возраст подтверждён. Заказы теперь уходят в работу сразу.',
    'age.rejected': ({ reason, cancelled }) => `✖️ Документ не принят${reason ? `: ${reason}` : ''}.${cancelled ? ` Заказы, ждавшие проверки (${cancelled}), отменены.` : ''} Загрузите другой документ в приложении магазина${cancelled ? ' и оформите заказ снова' : ''}.`,
    'age.expired': ({ cancelled }) => `⌛ Документ не проверили за 30 дней — фото удалено.${cancelled ? ` Заказы, ждавшие проверки (${cancelled}), отменены.` : ''} Загрузите документ заново в приложении магазина.`,
    'age.newRequest': () => '🪪 Новая заявка на проверку возраста — откройте админку магазина.',
    'app.open': () => '🛍 Открыть магазин',
    'app.openAdmin': () => '🔧 Открыть админку',
    'app.regulatedGreeting': ({ shopName, minAge, warning }) => `<b>${shopName}</b>\n\nМагазин работает в приложении — там каталог, корзина и заказ. Только для лиц ${minAge}+.\n\n<b>${warning}</b>`,
  },
  en: {
    'status.accepted': ({ number, payment }) => `✅ Order #${number} is confirmed — we are packing it.${payment ? `\n\n💳 ${payment}` : ''}`,
    'status.delivering': ({ number, ageCheck, minAge }) => `🚚 Order #${number} is out for delivery.${ageCheck ? `\nPlease have government-issued photo ID ready: we deliver only to adults ${minAge}+.` : ''}`,
    'status.ready': ({ number, place, ageCheck, minAge }) => `📦 Order #${number} is ready for pickup.${place ? `\nSee you at: ${place}` : ''}${ageCheck ? `\nPlease bring government-issued photo ID: adults ${minAge}+ only.` : ''}`,
    'status.done': ({ number, shopName }) => `✔️ Order #${number} is complete. Thank you for choosing ${shopName}!`,
    'status.cancelled': ({ number }) => `✖️ Order #${number} was cancelled. If this is a mistake, message us and we will sort it out.`,
    'status.new': ({ number }) => `🆕 Order #${number} is in the queue.`,
    'status.awaiting-age-check': ({ number }) => `🪪 Order #${number} is waiting for ID verification. We will message you once it is checked.`,
    'status.other': ({ number, label }) => `Order #${number}: ${label}`,
    'order.placed': ({ number, phone, payment }) => `🎉 Thank you! Order <b>#${number}</b> is received.\n\nWe will confirm it soon and may call you at ${phone}. Status updates will arrive here.${payment ? `\n\n💳 ${payment}` : ''}`,
    'order.placedAwaitingAge': ({ number }) => `🎉 Order <b>#${number}</b> is received.\n\n🪪 We will verify your ID first — usually within one business day. Status updates will arrive here.`,
    'age.verified': () => '✅ Your age is verified. New orders now go straight to processing.',
    'age.rejected': ({ reason, cancelled }) => `✖️ Your ID was not accepted${reason ? `: ${reason}` : ''}.${cancelled ? ` Orders waiting for the check (${cancelled}) were cancelled.` : ''} Please upload another ID in the store app${cancelled ? ' and place the order again' : ''}.`,
    'age.expired': ({ cancelled }) => `⌛ Your ID was not checked within 30 days, so the photo was deleted.${cancelled ? ` Orders waiting for the check (${cancelled}) were cancelled.` : ''} Please upload your ID again in the store app.`,
    'age.newRequest': () => '🪪 New ID verification request — open the store admin.',
    'app.open': () => '🛍 Open store',
    'app.openAdmin': () => '🔧 Open admin',
    'app.regulatedGreeting': ({ shopName, minAge, warning }) => `<b>${shopName}</b>\n\nThe store works in the app: catalogue, cart and checkout. Adults ${minAge}+ only.\n\n<b>${warning}</b>`,
  },
};

export function chatText(locale, key, params = {}) {
  const table = texts[locale] ?? texts.ru;
  const entry = table[key] ?? texts.ru[key];
  return entry ? entry(params) : key;
}
