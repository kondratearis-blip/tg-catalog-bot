// Регрессия по ревью Mini App (2026-10-23): тестовая подпись, утечка id владельца, битые пути,
// очередь документов и файлы-сироты, срок сессии владельца
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createAgeChecks } from '../src/compliance/age-verification.mjs';
import { createAuth, devTokenAllowed } from '../src/webapp/auth.mjs';
import { createCustomers } from '../src/webapp/customers.mjs';
import { signInitData } from '../src/webapp/init-data.mjs';
import { buyer, initDataFor, makeMiniAppEnvironment, owner } from './miniapp-helpers.mjs';

let env;
before(async () => {
  env = await makeMiniAppEnvironment({ regulatedPatch: { flags: { checkout: true, delivery: true, onlinePayment: false } } });
  await env.passGate(buyer);
});
after(async () => {
  await env.close();
});

const devToken = 'dev:0123456789abcdefghijklmnopqrstuv';
const fakeRequest = (headers) => ({ headers: { authorization: `tma ${signInitData({ user: owner, auth_date: Math.floor(Date.now() / 1000) }, devToken)}`, ...headers } });

test('тестовая подпись: только локально, без PUBLIC_URL, без заголовков прокси, токен от 32 символов', () => {
  assert.equal(devTokenAllowed({ headers: { host: 'localhost:8806' } }, { publicUrl: '', devToken }), true);
  assert.equal(devTokenAllowed({ headers: { host: 'localhost:8806' } }, { publicUrl: 'https://shop.example.ca', devToken }), false);
  assert.equal(devTokenAllowed({ headers: { host: 'localhost:8806', 'x-forwarded-for': '1.2.3.4' } }, { publicUrl: '', devToken }), false);
  assert.equal(devTokenAllowed({ headers: { host: 'localhost:8806', forwarded: 'for=1.2.3.4' } }, { publicUrl: '', devToken }), false);
  assert.equal(devTokenAllowed({ headers: { host: 'shop.example.ca' } }, { publicUrl: '', devToken }), false);
  assert.equal(devTokenAllowed({ headers: { host: 'localhost:8806' } }, { publicUrl: '', devToken: 'dev:short' }), false);

  const state = { ownerId: owner.id };
  const publicAuth = createAuth({ getBotToken: () => '', getDevToken: () => devToken, getPublicUrl: () => 'https://shop.example.ca', state });
  assert.equal(publicAuth(fakeRequest({ host: 'localhost:8806' })).ok, false, 'на сервере с PUBLIC_URL тестовая подпись не работает даже с Host localhost');
  const localAuth = createAuth({ getBotToken: () => '', getDevToken: () => devToken, getPublicUrl: () => '', state });
  const local = localAuth(fakeRequest({ host: 'localhost:8806' }));
  assert.deepEqual([local.ok, local.isOwner], [true, true]);
  assert.equal(localAuth(fakeRequest({ host: 'localhost:8806', 'x-forwarded-host': 'shop.example.ca' })).ok, false);
});

test('история заказа покупателю — без Telegram-id владельца', async () => {
  env.app.customers.setAgeStatus(buyer.id, 'verified');
  await env.request('/api/app/cart/add', { method: 'POST', body: { productId: 'pods-tobacco', variantId: '20', quantity: 1 } });
  const { json: quote } = await env.request('/api/app/checkout/quote', { method: 'POST', body: { deliveryId: 'courier' } });
  const { checklistItems, checklistKey } = await import('../src/compliance/checklist.mjs');
  env.database.setSetting(checklistKey, Object.fromEntries(checklistItems.map((item) => [item.id, { confirmed: true }])));
  const placed = await env.request('/api/app/orders', { method: 'POST', body: { name: 'Alex Morgan', phone: '4165550100', address: '100 King St W', city: 'Toronto', postalCode: 'M5X 1A9', province: 'ON', deliveryId: 'courier', paymentId: 'on-delivery', signature: quote.signature } });
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  assert.equal(placed.json.order.phone, '+1 416 555 0100', '10 цифр в Канаде — с кодом +1');
  await env.request(`/api/app/admin/orders/${placed.json.order.number}/status`, { method: 'POST', body: { status: 'accepted' }, user: owner });
  assert.equal(env.orders.byNumber(placed.json.order.number).history.at(-1).by, owner.id, 'в базе кто сменил статус — записано');
  const mine = await env.request('/api/app/orders');
  const history = mine.json.orders.find((order) => order.number === placed.json.order.number).history;
  assert.equal(history.length, 2);
  assert.ok(history.every((entry) => Object.keys(entry).sort().join() === 'at,status'), JSON.stringify(history));
  assert.equal(JSON.stringify(mine.json).includes(String(owner.id)), false);
});

test('битый путь и «//» — 400 без записи ошибки в журнал', async () => {
  // Сборка приложения нужна, чтобы запрос дошёл до разбора пути (без неё — 503 раньше)
  mkdirSync(join(env.root, 'dist-missing'), { recursive: true });
  writeFileSync(join(env.root, 'dist-missing', 'index.html'), '<!doctype html><title>test</title>');
  const errorsBefore = env.errors.length;
  const raw = (path) => new Promise((resolve, reject) => {
    const url = new URL(env.base);
    const request = httpRequest({ hostname: url.hostname, port: url.port, path, headers: { host: url.host } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    request.on('error', reject);
    request.end();
  });
  assert.equal(await raw('//'), 400);
  assert.equal(await raw('/app/%E0%A4%A'), 400);
  assert.equal(env.errors.length, errorsBefore, 'журнал не засоряется');
});

test('очередь документов: общий потолок и удаление файлов-сирот', () => {
  const customers = createCustomers(env.database);
  const checks = createAgeChecks({ database: env.database, customers, dataDir: env.dataDir, getDataKey: () => env.config.dataKey });
  const insert = env.database.db.prepare("INSERT INTO age_checks (id, telegram_id, file_name, mime, status, created_at) VALUES (?, ?, 'x', 'image/jpeg', 'pending', ?)");
  for (let index = 0; index < 200; index += 1) insert.run(`fake${String(index).padStart(20, '0')}`, 900000 + index, Date.now());
  const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  customers.touch({ id: 777777, first_name: 'Late' });
  assert.equal(checks.submit(777777, photo, 'image/jpeg').reason, 'queue-full');
  env.database.db.exec("DELETE FROM age_checks WHERE id LIKE 'fake%'");

  const privateDir = join(env.dataDir, 'private');
  mkdirSync(privateDir, { recursive: true });
  writeFileSync(join(privateDir, `${'a'.repeat(24)}.bin`), 'сирота');
  const kept = checks.submit(777777, photo, 'image/jpeg');
  assert.equal(kept.ok, true);
  checks.purgeExpired();
  assert.deepEqual(readdirSync(privateDir), [`${kept.id}.bin`], 'файл заявки «на проверке» остаётся, сирота удалена');
});

test('документ принимается только после шлюза и только из обслуживаемой провинции', async () => {
  const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const stranger = { id: 8101, first_name: 'Stranger' };
  const noGate = await env.request('/api/app/verify', { method: 'POST', raw: photo, contentType: 'image/jpeg', user: stranger });
  assert.deepEqual([noGate.status, noGate.json.error], [403, 'gate-required']);
  const quebec = { id: 8102, first_name: 'Quebec' };
  await env.passGate(quebec, 'QC');
  const fromQuebec = await env.request('/api/app/verify', { method: 'POST', raw: photo, contentType: 'image/jpeg', user: quebec });
  assert.equal(fromQuebec.status, 403);
});

test('карточка заказа уходит владельцу один раз, даже если доотправка совпала с отправкой', async () => {
  const order = env.orders.create({ userId: 8201, chatId: 8201, total: 100, items: [], currency: 'CAD', delivery: null }, Date.now());
  const before = env.api.visible(owner.id).length;
  await Promise.all([env.bot.notifyOwner(order), env.bot.retryOwnerNotifications(), env.bot.notifyOwner(order)]);
  const cards = env.api.visible(owner.id).slice(before).filter((message) => message.text?.includes(`Заказ №${order.number}`));
  assert.equal(cards.length, 1);
  assert.ok(env.orders.byNumber(order.number).ownerMessageId);
});

test('доотправка владельцу считает окно от последней смены статуса, а не от создания', async () => {
  const fourDaysAgo = Date.now() - 4 * 24 * 60 * 60 * 1000;
  const order = env.orders.create({ userId: 8301, chatId: 8301, total: 100, items: [], currency: 'CAD', delivery: null }, fourDaysAgo, { status: 'awaiting-age-check' });
  env.orders.setStatus(order.number, 'new', Date.now(), { system: true });
  await env.bot.retryOwnerNotifications();
  assert.ok(env.orders.byNumber(order.number).ownerMessageId, 'заказ, ждавший проверки 4 дня, всё равно дошёл до владельца');
});

test('отказ по документу: причина экранируется, покупатель узнаёт об отменённых заказах', async () => {
  const customer = { id: 8401, first_name: 'Rejected' };
  await env.passGate(customer);
  const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  await env.request('/api/app/verify', { method: 'POST', raw: photo, contentType: 'image/jpeg', user: customer });
  env.orders.create({ userId: customer.id, chatId: customer.id, total: 100, items: [], currency: 'CAD', delivery: null }, Date.now(), { status: 'awaiting-age-check' });
  const check = (await env.request('/api/app/admin/age-checks', { user: owner })).json.checks.find((item) => item.telegramId === customer.id);
  const decided = await env.request(`/api/app/admin/age-checks/${check.id}/decide`, { method: 'POST', body: { status: 'rejected', reason: 'date <blurred> & cut' }, user: owner });
  assert.equal(decided.json.ordersUpdated, 1);
  const message = env.api.lastBotMessage(customer.id).text;
  assert.match(message, /date &lt;blurred&gt; &amp; cut/);
  assert.match(message, /were cancelled/);
});

test('документ не проверили за 30 дней: заказы «ждёт проверки» отменяются, покупатель получает сообщение', async () => {
  const { expireWaitingOrders } = await import('../src/webapp/index.mjs');
  const customer = { id: 8501, first_name: 'Expired' };
  const order = env.orders.create({ userId: customer.id, chatId: customer.id, total: 100, items: [], currency: 'CAD', delivery: null }, Date.now(), { status: 'awaiting-age-check' });
  const cancelled = expireWaitingOrders({ orders: env.orders, store: env.store, getApi: () => env.api, log: { warn() {} } }, customer.id);
  assert.equal(cancelled, 1);
  assert.equal(env.orders.byNumber(order.number).status, 'cancelled');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.match(env.api.lastBotMessage(customer.id).text, /not checked within 30 days/);
});

test('регулируемый магазин: статусы и «Мои заказы» без кнопок чат-каталога', async () => {
  const customer = { id: 8601, first_name: 'Status' };
  const order = env.orders.create({ userId: customer.id, chatId: customer.id, total: 100, items: [{ title: 'Pods', quantity: 1 }], currency: 'CAD', delivery: { needsAddress: true } }, Date.now());
  await env.bot.setOrderStatus(order.number, 'accepted');
  assert.equal(env.api.lastBotMessage(customer.id).reply_markup, undefined, 'к статусу не приложена клавиатура каталога');
  await env.bot.handleUpdate(env.api.userMessage(customer, { text: '/orders' }));
  const buttons = (env.api.lastBotMessage(customer.id).reply_markup?.inline_keyboard ?? []).flat();
  assert.ok(buttons.length > 0 && buttons.every((button) => button.web_app && !button.callback_data), JSON.stringify(buttons));
});

test('транзакция: сбой BEGIN не ломает следующие транзакции', () => {
  const { db } = env.database;
  const original = db.exec.bind(db);
  let patched = false;
  try {
    db.exec = (sql) => {
      if (!patched && sql.startsWith('BEGIN')) {
        patched = true;
        throw new Error('SQLITE_BUSY: database is locked');
      }
      return original(sql);
    };
  } catch {
    return; // у этой версии node:sqlite метод не подменить — проверка невозможна
  }
  try {
    assert.throws(() => env.database.transaction(() => 1), /SQLITE_BUSY/);
    env.database.transaction(() => env.database.setSetting('probe', { ok: 1 }));
    assert.equal(db.isTransaction, false, 'транзакция закрыта — значит, BEGIN был выполнен заново');
    assert.deepEqual(env.database.getSetting('probe'), { ok: 1 });
  } finally {
    delete db.exec;
  }
});

test('админка: подпись владельца старше часа — 401 session-expired, покупателю сутки хватает', async () => {
  const old = signInitData({ user: owner, auth_date: Math.floor(Date.now() / 1000) - 2 * 60 * 60 }, '123456789:TEST-token-for-mini-app-signatures_xx');
  const admin = await env.request('/api/app/admin/summary', { user: null, headers: { authorization: `tma ${old}` } });
  assert.equal(admin.status, 401);
  assert.equal(admin.json.error, 'session-expired');
  const buyerOld = signInitData({ user: buyer, auth_date: Math.floor(Date.now() / 1000) - 2 * 60 * 60 }, '123456789:TEST-token-for-mini-app-signatures_xx');
  assert.equal((await env.request('/api/app/me', { user: null, headers: { authorization: `tma ${buyerOld}` } })).status, 200);
  assert.equal((await env.request('/api/app/admin/summary', { user: owner })).status, 200, 'свежая подпись владельца работает');
  void initDataFor;
});
