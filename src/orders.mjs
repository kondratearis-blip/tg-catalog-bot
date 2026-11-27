// Заказы: номер, суммы, статусы и уведомления. Хранятся в SQLite <dataDir>/shop.db (src/db/database.mjs);
// старый data/orders.json переносится один раз и переименовывается в orders.json.imported.
import { existsSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { province as provinceRules } from './compliance/provinces.mjs';
import { readJsonFile } from './config.mjs';
import { openDatabase } from './db/database.mjs';
import { chatText } from './i18n.mjs';

export const firstOrderNumber = 1001;
export const ordersPerHourLimit = 5;

export const statuses = {
  'awaiting-age-check': { icon: '🪪', label: 'Ждёт проверки возраста', labelEn: 'Waiting for ID check' },
  new: { icon: '🆕', label: 'Новый', labelEn: 'New' },
  accepted: { icon: '✅', label: 'Принят', labelEn: 'Confirmed' },
  delivering: { icon: '🚚', label: 'Передан курьеру', labelEn: 'Out for delivery' },
  ready: { icon: '📦', label: 'Готов к выдаче', labelEn: 'Ready for pickup' },
  done: { icon: '✔️', label: 'Выполнен', labelEn: 'Completed' },
  cancelled: { icon: '✖️', label: 'Отменён', labelEn: 'Cancelled' },
};

const finalStatuses = new Set(['done', 'cancelled']);

// Куда можно перейти из статуса; для принятого — курьер при доставке, выдача при самовывозе.
// «Ждёт проверки возраста» → «Новый» делает только система после подтверждения документа.
export function nextStatuses(order) {
  switch (order.status) {
    case 'awaiting-age-check': return ['cancelled'];
    case 'new': return ['accepted', 'cancelled'];
    case 'accepted': return [order.delivery?.needsAddress ? 'delivering' : 'ready', 'cancelled'];
    case 'delivering':
    case 'ready': return ['done', 'cancelled'];
    default: return [];
  }
}

export function deliveryPrice(option, itemsTotal) {
  if (!option) return 0;
  return option.freeFrom > 0 && itemsTotal >= option.freeFrom ? 0 : option.price;
}

// Сообщение покупателю о новом статусе
export function customerStatusText(order, shop) {
  const locale = shop.locale ?? 'ru';
  const ageCheck = Boolean(order.deliveryAgeCheck);
  const minAge = provinceRules(order.province)?.minAge ?? 19;
  const params = { number: order.number, payment: order.payment?.details ?? '', shopName: shop.name, ageCheck, minAge };
  switch (order.status) {
    case 'ready': {
      const place = [shop.address, shop.hours ? (locale === 'ru' ? shop.hours.toLowerCase() : shop.hours) : ''].filter(Boolean).join(', ');
      return chatText(locale, 'status.ready', { ...params, place });
    }
    case 'accepted':
    case 'delivering':
    case 'done':
    case 'cancelled':
    case 'new':
    case 'awaiting-age-check':
      return chatText(locale, `status.${order.status}`, params);
    default: {
      const status = statuses[order.status];
      return chatText(locale, 'status.other', { number: order.number, label: (locale === 'en' ? status?.labelEn : status?.label) ?? order.status });
    }
  }
}

export function orderLimitReached(orderTimes, now = Date.now()) {
  return orderTimes.filter((time) => now - time < 60 * 60 * 1000).length >= ordersPerHourLimit;
}

function startOfLocalDay(timestamp) {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

// Разовый перенос data/orders.json (+ order-counter.txt) в базу; повреждённый файл откладывается как .broken-…
function importLegacyOrders(dataDir, database, readCounter, writeCounter) {
  const legacyPath = join(dataDir, 'orders.json');
  const counterPath = join(dataDir, 'order-counter.txt');
  if (!existsSync(legacyPath) && !existsSync(counterPath)) return 0;
  const legacy = existsSync(legacyPath) ? readJsonFile(legacyPath, { lastNumber: firstOrderNumber - 1, orders: [] }) : { orders: [] };
  const savedCounter = existsSync(counterPath) ? Number(readFileSync(counterPath, 'utf8').trim()) : NaN;
  const orders = Array.isArray(legacy.orders) ? legacy.orders.filter((order) => Number.isInteger(Number(order?.number))) : [];
  const insert = database.db.prepare(`INSERT OR IGNORE INTO orders (number, user_id, status, source, province, total, currency, created_at, owner_message_id, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  let imported = 0;
  database.transaction(() => {
    for (const order of orders) {
      const normalized = { ...order, number: Number(order.number), history: Array.isArray(order.history) ? order.history : [] };
      const result = insert.run(normalized.number, Number(normalized.userId) || 0, String(normalized.status ?? 'new'), normalized.source ?? 'bot',
        normalized.province ?? null, Number(normalized.total) || 0, normalized.currency ?? null, Number(normalized.createdAt) || Date.now(),
        normalized.ownerMessageId ?? null, JSON.stringify(normalized));
      imported += Number(result.changes);
    }
    const highest = Math.max(0, ...orders.map((order) => Number(order.number) || 0));
    writeCounter(Math.max(readCounter(), Number.isInteger(legacy.lastNumber) ? legacy.lastNumber : 0, Number.isInteger(savedCounter) ? savedCounter : 0, highest));
  });
  if (existsSync(legacyPath)) renameSync(legacyPath, `${legacyPath}.imported`);
  if (existsSync(counterPath)) renameSync(counterPath, `${counterPath}.imported`);
  return imported;
}

// database — уже открытая база (по умолчанию <dataDir>/shop.db)
export function createOrders(dataDir, { database = openDatabase(dataDir) } = {}) {
  const { db } = database;
  const counterName = 'orders.lastNumber';
  const readCounter = () => db.prepare('SELECT value FROM counters WHERE name = ?').get(counterName)?.value ?? firstOrderNumber - 1;
  const writeCounter = (value) => db.prepare('INSERT INTO counters (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value').run(counterName, value);
  importLegacyOrders(dataDir, database, readCounter, writeCounter);

  const insert = db.prepare(`INSERT INTO orders (number, user_id, status, source, province, total, currency, created_at, owner_message_id, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const update = db.prepare('UPDATE orders SET status = ?, total = ?, owner_message_id = ?, data = ? WHERE number = ?');
  const selectOne = db.prepare('SELECT data FROM orders WHERE number = ?');
  const selectAll = db.prepare('SELECT data FROM orders ORDER BY number');
  const selectUser = db.prepare('SELECT data FROM orders WHERE user_id = ? ORDER BY number DESC LIMIT ?');
  const selectActive = db.prepare("SELECT data FROM orders WHERE status NOT IN ('done', 'cancelled') ORDER BY number");
  const parse = (row) => (row ? JSON.parse(row.data) : null);
  const save = (order) => update.run(order.status, order.total ?? 0, order.ownerMessageId ?? null, JSON.stringify(order), order.number);

  const orders = {
    all: () => selectAll.all().map(parse),
    byNumber: (number) => (Number.isInteger(Number(number)) ? parse(selectOne.get(Number(number))) : null),
    forUser: (userId, limit = 5) => selectUser.all(Number(userId), limit).map(parse),
    active: () => selectActive.all().map(parse),

    // Заказ сохраняется в базу сразу — до любых уведомлений. status — по умолчанию «Новый»
    create(fields, now = Date.now(), { status = 'new' } = {}) {
      return database.transaction(() => {
        const highest = db.prepare('SELECT MAX(number) AS highest FROM orders').get().highest ?? 0;
        const number = Math.max(readCounter(), highest) + 1;
        const order = { ...fields, number, createdAt: now, status, history: [{ status, at: now }] };
        insert.run(number, Number(order.userId) || 0, status, order.source ?? 'bot', order.province ?? null, order.total ?? 0, order.currency ?? null, now, null, JSON.stringify(order));
        writeCounter(number);
        return order;
      });
    },

    // system — переход, который делает сама система (документ подтверждён: «ждёт проверки» → «новый»)
    setStatus(number, status, now = Date.now(), { system = false, actor = null } = {}) {
      return database.transaction(() => {
        const order = orders.byNumber(number);
        if (!order) return { ok: false, reason: 'not-found' };
        const allowed = nextStatuses(order).includes(status) || (system && order.status === 'awaiting-age-check' && status === 'new');
        if (!allowed) return { ok: false, reason: 'bad-transition', order };
        order.status = status;
        order.history.push({ status, at: now, ...(actor ? { by: actor } : {}) });
        save(order);
        return { ok: true, order };
      });
    },

    setOwnerMessage(number, messageId) {
      const order = orders.byNumber(number);
      if (!order) return;
      order.ownerMessageId = messageId;
      save(order);
    },

    // Обезличивание покупателя (запрос на удаление данных): заказы остаются для учёта (сумма, налоги, провинция),
    // но без контактов, адреса и Telegram-id. Вызывать только когда у покупателя нет заказов в работе
    anonymizeUser(userId) {
      const detach = db.prepare('UPDATE orders SET user_id = 0, data = ? WHERE number = ?');
      return database.transaction(() => {
        let changed = 0;
        for (const order of orders.forUser(userId, 10_000)) {
          Object.assign(order, {
            name: '', phone: '', address: '', city: '', postalCode: '', location: null, comment: '',
            username: null, telegramName: '', userId: 0, chatId: 0, anonymized: true,
          });
          detach.run(JSON.stringify(order), order.number);
          changed += 1;
        }
        return changed;
      });
    },

    // Заказы покупателя, которые ещё не завершены (нельзя удалять контакты — заказ не доставить)
    activeForUser: (userId) => orders.forUser(userId, 10_000).filter((order) => !finalStatuses.has(order.status)),

    stats(now = Date.now()) {
      const all = orders.all();
      const counted = all.filter((order) => order.status !== 'cancelled');
      const today = startOfLocalDay(now);
      const weekAgo = today - 6 * 24 * 60 * 60 * 1000;
      const monthAgo = now - 30 * 24 * 60 * 60 * 1000;
      const sum = (list) => ({ count: list.length, total: list.reduce((total, order) => total + order.total, 0) });
      const top = new Map();
      for (const order of counted.filter((item) => item.createdAt >= monthAgo)) {
        for (const item of order.items) top.set(item.title, (top.get(item.title) ?? 0) + item.quantity);
      }
      return {
        today: sum(counted.filter((order) => order.createdAt >= today)),
        week: sum(counted.filter((order) => order.createdAt >= weekAgo)),
        active: all.filter((order) => !finalStatuses.has(order.status)).length,
        awaitingAgeCheck: all.filter((order) => order.status === 'awaiting-age-check').length,
        top: [...top.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([title, quantity]) => ({ title, quantity })),
      };
    },

    reset() {
      database.transaction(() => {
        db.exec('DELETE FROM orders');
        writeCounter(firstOrderNumber - 1);
      });
    },

    // Заказы, о которых владелец ещё не получил сообщение
    unnotified: () => orders.all().filter((order) => !order.ownerMessageId && order.status === 'new'),
  };
  return orders;
}
