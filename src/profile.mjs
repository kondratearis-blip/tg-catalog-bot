// Профиль бота в Telegram из shop.json: имя, описания, меню команд (у владельца — с /admin),
// кнопка меню: при публичном адресе Mini App — «Открыть магазин» (web_app), иначе — список команд.
// Применяется заново только когда что-то поменялось.
import { createHash } from 'node:crypto';
import { province as provinceRules } from './compliance/provinces.mjs';
import { truncate } from './format.mjs';

export const profileVersion = 2;

export const customerCommands = [
  { command: 'catalog', description: 'Каталог' },
  { command: 'cart', description: 'Корзина' },
  { command: 'orders', description: 'Мои заказы' },
  { command: 'about', description: 'О магазине' },
  { command: 'help', description: 'Как пользоваться' },
];

export const ownerCommands = [...customerCommands, { command: 'admin', description: 'Заказы и статистика' }];

// Регулируемые товары: чат-каталога нет, только магазин в Mini App за возрастным шлюзом
const regulatedCommands = {
  en: [
    { command: 'shop', description: 'Open the store' },
    { command: 'orders', description: 'My orders' },
    { command: 'help', description: 'How it works' },
  ],
  ru: [
    { command: 'shop', description: 'Открыть магазин' },
    { command: 'orders', description: 'Мои заказы' },
    { command: 'help', description: 'Как пользоваться' },
  ],
};

export function webAppUrl(publicUrl, screen = '') {
  if (!/^https:\/\//.test(publicUrl ?? '')) return null;
  return `${publicUrl}/app/${screen ? `?screen=${encodeURIComponent(screen)}` : ''}`;
}

export function commandsFor(shop, { owner = false, publicUrl = '' } = {}) {
  if (shop.regulated) {
    const base = regulatedCommands[shop.locale === 'en' ? 'en' : 'ru'];
    return owner ? [...base, { command: 'admin', description: shop.locale === 'en' ? 'Orders and stats' : 'Заказы и статистика' }] : base;
  }
  const base = owner ? ownerCommands : customerCommands;
  return webAppUrl(publicUrl) ? [{ command: 'shop', description: 'Магазин в приложении' }, ...base] : base;
}

export function profileTexts(shop) {
  if (shop.regulated) {
    // Без «продающих» строк: продвижение вейп-продукции ограничено (TVPA), магазин — за возрастным шлюзом
    const minAge = provinceRules(shop.regulated.province)?.minAge ?? 19;
    const english = shop.locale === 'en';
    const description = [
      shop.name,
      '',
      english ? `Adults ${minAge}+ only. Delivery within ${provinceRules(shop.regulated.province)?.name ?? 'the province'} with ID check at the door.` : `Только для лиц ${minAge}+. Доставка по провинции с проверкой документа.`,
      '',
      english ? 'Open the store with the button below.' : 'Магазин открывается кнопкой ниже.',
    ].join('\n');
    return {
      name: truncate(shop.name, 64),
      description: truncate(description, 512),
      shortDescription: truncate(english ? `${shop.name}. Adults ${minAge}+ only.` : `${shop.name}. Только ${minAge}+.`, 120),
    };
  }
  const description = [
    `${shop.name}${shop.tagline ? ` — ${shop.tagline}` : ''}`,
    '',
    shop.about ? truncate(shop.about, 250) : '',
    '',
    '🛍 Каталог с фото и ценами',
    '🛒 Корзина и заказ за минуту',
    '📦 Статус заказа придёт сюда же',
  ].join('\n').replace(/\n{3,}/g, '\n\n');
  return {
    name: truncate(shop.name, 64),
    description: truncate(description, 512),
    shortDescription: truncate(`${shop.name}${shop.tagline ? `: ${shop.tagline}` : ''}. Каталог, корзина и заказ прямо в Telegram.`, 120),
  };
}

function menuButton(shop, publicUrl) {
  const url = webAppUrl(publicUrl);
  if (!url) return { type: 'commands' };
  return { type: 'web_app', text: shop.locale === 'en' ? 'Store' : 'Магазин', web_app: { url } };
}

export async function applyProfile(api, state, shop, log, { publicUrl = '' } = {}) {
  const texts = profileTexts(shop);
  const menu = menuButton(shop, publicUrl);
  const key = createHash('sha1').update(JSON.stringify([profileVersion, state.botId, state.ownerId, texts, menu, Boolean(shop.regulated), shop.locale])).digest('hex').slice(0, 16);
  if (state.profileAppliedFor === key) return false;
  const steps = [
    ['setMyName', { name: texts.name }],
    ['setMyDescription', { description: texts.description }],
    ['setMyShortDescription', { short_description: texts.shortDescription }],
    ['setMyCommands', { commands: commandsFor(shop, { publicUrl }) }],
    ['setChatMenuButton', { menu_button: menu }],
  ];
  if (state.ownerId) steps.push(['setMyCommands', { commands: commandsFor(shop, { owner: true, publicUrl }), scope: { type: 'chat', chat_id: state.ownerId } }]);
  let allApplied = true;
  for (const [method, params] of steps) {
    try {
      await api.call(method, params);
    } catch (error) {
      // Имя Telegram разрешает менять редко (429) — остальное всё равно применяем
      allApplied = false;
      log.warn(`Профиль: ${method} не применён`, error.message);
    }
  }
  if (allApplied) {
    state.profileAppliedFor = key;
    log.info(`Профиль бота обновлён: имя, описания, меню команд${menu.type === 'web_app' ? ', кнопка Mini App' : ''}`);
  }
  return allApplied;
}
