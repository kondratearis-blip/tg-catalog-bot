// Сценарии из ревью: брошенное оформление, корзина во время оформления, геопозиция,
// доотправка заказов владельцу, запасные фото, конфликт правок каталога, номера заказов
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createOrders } from '../src/orders.mjs';
import { TelegramError } from '../src/telegram.mjs';
import { customer, makeEnvironment, owner } from './helpers.mjs';

async function startCheckout(env) {
  await env.send(customer, '/start');
  const messageId = env.last(customer).message_id;
  await env.press(customer, messageId, 'a:coffee-ethiopia:0:1');
  await env.press(customer, messageId, 'k');
  await env.press(customer, messageId, 'o');
  return messageId;
}

test('кнопка меню прерывает оформление, а не становится именем', async () => {
  const env = makeEnvironment();
  await startCheckout(env);
  await env.press(customer, env.last(customer).message_id, 'od:0');
  await env.press(customer, env.last(customer).message_id, 'op:0');
  await env.send(customer, '🛍 Каталог');
  assert.equal(env.sessions.get(customer.id).checkout, null);
  const messages = env.api.visible(customer.id).filter((item) => !item.outgoing);
  assert.match(messages.at(-2).text, /Оформление прервано/);
  assert.ok(messages.at(-1).photo, 'открылся каталог');
  assert.equal(env.sessions.get(customer.id).cart.length, 1, 'корзина на месте');
  assert.deepEqual(env.errors, []);
});

test('брошенное оформление сгорает через час — текст снова идёт в поиск', async () => {
  const env = makeEnvironment();
  await startCheckout(env);
  await env.press(customer, env.last(customer).message_id, 'od:0');
  env.sessions.get(customer.id).checkout.updatedAt = Date.now() - 2 * 60 * 60 * 1000;
  await env.send(customer, 'эспрессо');
  assert.equal(env.sessions.get(customer.id).checkout, null);
  assert.match(env.last(customer).text, /Нашлось/);
  assert.deepEqual(env.errors, []);
});

test('во время оформления корзину не поменять; изменение цены — новая сводка', async () => {
  const env = makeEnvironment();
  const cardId = await startCheckout(env);
  await env.press(customer, cardId, 'a:coffee-ethiopia:1:3');
  assert.match(env.toast(customer).text, /идёт оформление/);
  assert.equal(env.sessions.get(customer.id).cart[0].quantity, 1);

  await env.press(customer, env.last(customer).message_id, 'od:1');
  await env.press(customer, env.last(customer).message_id, 'op:0');
  await env.send(customer, 'Айгерим');
  await env.send(customer, '+996 700 112 233');
  await env.send(customer, 'Без комментария');
  const summary = env.last(customer);
  assert.match(summary.text, /Проверьте заказ/);

  // Владелец поднял цену, пока покупатель смотрел на сводку
  const raw = env.store.rawCatalog();
  raw.products.find((product) => product.id === 'coffee-ethiopia').variants[0].price = 990;
  assert.equal(env.store.saveCatalog(raw).ok, true);
  await env.press(customer, summary.message_id, 'ok');
  assert.equal(env.orders.all().length, 0, 'заказ по старой сводке не создан');
  assert.match(env.last(customer).text, /Проверьте заказ/);
  assert.match(env.last(customer).text, /990/);
  await env.press(customer, env.last(customer).message_id, 'ok');
  assert.equal(env.orders.byNumber(1001).total, 990);
  assert.deepEqual(env.errors, []);
});

test('геопозиция вместо адреса: ссылка на карту, слово «Геопозиция» не попадает в профиль', async () => {
  const env = makeEnvironment();
  await startCheckout(env);
  await env.press(customer, env.last(customer).message_id, 'od:0');
  await env.press(customer, env.last(customer).message_id, 'op:0');
  await env.send(customer, 'Айгерим');
  await env.send(customer, '+996 700 112 233');
  await env.send(customer, '📍 Отправить геопозицию');
  assert.match(env.last(customer).text, /геопозицию кнопкой|адрес текстом/, 'текст кнопки адресом не считается');
  await env.send(customer, { location: { latitude: 42.87, longitude: 74.61 } });
  await env.send(customer, 'Без комментария');
  await env.press(customer, env.last(customer).message_id, 'ok');
  const order = env.orders.byNumber(1001);
  assert.equal(order.address, '');
  assert.deepEqual(order.location, { latitude: 42.87, longitude: 74.61 });
  assert.match(env.last(owner).text, /maps\.google\.com\/\?q=42\.87,74\.61/);
  assert.doesNotMatch(env.last(owner).text, /📍 Геопозиция\n/);
  assert.equal(env.sessions.get(customer.id).profile.address, '');
  assert.deepEqual(env.errors, []);
});

test('заказ без привязанного владельца доходит до него после привязки', async () => {
  const env = makeEnvironment({ withOwner: false });
  await startCheckout(env);
  await env.press(customer, env.last(customer).message_id, 'od:1');
  await env.press(customer, env.last(customer).message_id, 'op:0');
  await env.send(customer, 'Айгерим');
  await env.send(customer, '+996 700 112 233');
  await env.send(customer, 'Без комментария');
  await env.press(customer, env.last(customer).message_id, 'ok');
  assert.ok(env.orders.byNumber(1001));
  assert.equal(env.orders.byNumber(1001).ownerMessageId, undefined);

  env.state.pairingCode = 'pair_code_1';
  env.state.pairingCodeCreatedAt = Date.now();
  await env.send(owner, '/start pair_code_1');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(env.api.visible(owner.id).some((message) => /Заказ №1001/.test(message.text ?? '')), 'карточка заказа пришла после привязки');
  assert.ok(env.orders.byNumber(1001).ownerMessageId);
  assert.equal(await env.bot.retryOwnerNotifications(), 0, 'второй раз не дублируется');
  assert.deepEqual(env.errors, []);
});

test('устаревшая ссылка привязки — понятный ответ', async () => {
  const env = makeEnvironment({ withOwner: false });
  await env.send(customer, '/start old_code');
  const replies = env.api.visible(customer.id).filter((item) => !item.outgoing);
  assert.match(replies[0].text, /устарела/);
  assert.equal(env.state.ownerId, null);
});

test('Telegram не принял фото товара — карточка берёт фото раздела', async () => {
  const env = makeEnvironment();
  await env.send(customer, '/start');
  const messageId = env.last(customer).message_id;
  const original = env.api.editMessageMedia.bind(env.api);
  env.api.editMessageMedia = async (chatId, id, photo, options) => {
    if (photo.path?.includes('coffee-brazil')) throw new TelegramError('editMessageMedia', 400, 'Bad Request: PHOTO_INVALID_DIMENSIONS');
    return original(chatId, id, photo, options);
  };
  await env.press(customer, messageId, 'p:coffee-brazil:0:1');
  const card = env.last(customer);
  assert.match(card.caption, /Бразилия Сантос/);
  assert.match(env.api.photoFile(card.photo.at(-1).file_id).path, /cat-coffee/);
  assert.deepEqual(env.errors, []);
});

test('сохранение каталога со страницы не затирает правку из Telegram', () => {
  const env = makeEnvironment();
  const version = env.store.catalogVersion();
  const pageCopy = structuredClone(env.store.rawCatalog());
  assert.equal(env.store.setAvailable('gear-mug', false), true);
  pageCopy.products[0].title = 'Новое название';
  const result = env.store.saveCatalog(pageCopy, { baseVersion: version });
  assert.equal(result.conflict, true);
  assert.equal(env.store.catalog().productsById.get('gear-mug').available, false);
});

test('повреждённый orders.json: номера заказов не начинаются заново', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'orders-broken-'));
  const orders = createOrders(dataDir);
  orders.create({ userId: 1, total: 1, items: [] });
  orders.create({ userId: 1, total: 1, items: [] });
  writeFileSync(join(dataDir, 'orders.json'), '{ битый json');
  const reopened = createOrders(dataDir);
  assert.equal(reopened.create({ userId: 1, total: 1, items: [] }).number, 1003);
});
