// Логика без Telegram: форматирование, проверка данных, корзина, заказы, экраны
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { formatMoney, normalizePhone, normalizeSearch, plural, visibleLength } from '../src/format.mjs';
import { createOrders, deliveryPrice, nextStatuses, orderLimitReached } from '../src/orders.mjs';
import { cartScreen, catalogScreen, categoryScreen, productScreen } from '../src/screens.mjs';
import { addToCart, cartLines, cartSummary, changeQuantity, maxCartLines } from '../src/sessions.mjs';
import { validateCatalog, validateShop } from '../src/store.mjs';
import { makeEnvironment } from './helpers.mjs';

test('деньги, склонения, телефон, поиск', () => {
  assert.equal(formatMoney(1900, 'сом'), '1\u00a0900\u00a0сом');
  assert.equal(formatMoney(1234567), '1\u00a0234\u00a0567');
  assert.equal(plural(1, 'товар', 'товара', 'товаров'), 'товар');
  assert.equal(plural(3, 'товар', 'товара', 'товаров'), 'товара');
  assert.equal(plural(11, 'товар', 'товара', 'товаров'), 'товаров');
  assert.equal(plural(22, 'товар', 'товара', 'товаров'), 'товара');
  assert.equal(normalizePhone('+996 (555) 12-34-56'), '+996 555 123 456');
  assert.equal(normalizePhone('+7 701 123 45 67'), '+77011234567');
  assert.equal(normalizePhone('0555123456'), '0555123456');
  assert.equal(normalizePhone('123'), null);
  assert.equal(normalizeSearch('  Зелёный «Чай» '), 'зеленый чай');
  assert.equal(visibleLength('<b>A&amp;B</b>'), 3);
});

test('проверка каталога ловит ошибки', () => {
  const { errors } = validateCatalog({
    categories: [{ id: 'Coffee', title: 'Кофе' }, { id: 'tea', title: 'Чай' }, { id: 'tea', title: 'Ещё чай' }],
    products: [
      { id: 'a', category: 'nope', title: 'Товар', variants: [{ id: '1', title: '1 шт.', price: 100 }] },
      { id: 'b', category: 'tea', title: 'Без цены', variants: [] },
      { id: 'c', category: 'tea', title: 'Дробная цена', variants: [{ id: '1', title: '1 шт.', price: 10.5 }] },
      { id: 'd', category: 'tea', title: 'Чужой путь', photo: '../../secret.jpg', variants: [{ id: '1', title: '1 шт.', price: 1 }] },
    ],
  });
  assert.ok(errors.some((error) => error.includes('Раздел «Кофе»: код')));
  assert.ok(errors.some((error) => error.includes('уже занят')));
  assert.ok(errors.some((error) => error.includes('раздел «nope» не найден')));
  assert.ok(errors.some((error) => error.includes('нужна хотя бы одна цена')));
  assert.ok(errors.some((error) => error.includes('целое число')));
  assert.ok(errors.some((error) => error.includes('Чужой путь') && error.includes('фото')));
});

test('проверка магазина: название, доставка и оплата обязательны', () => {
  const { errors } = validateShop({ name: '', delivery: [], payment: [], managerUsername: 'a b' });
  assert.equal(errors.length, 4);
  const ok = validateShop({ name: 'Тест', delivery: [{ title: 'Самовывоз' }], payment: [{ title: 'Наличные' }], managerUsername: '@shop_manager' });
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.value.managerUsername, 'shop_manager');
});

test('корзина: добавление, потолки, удаление при нуле', () => {
  const session = { cart: [], orderTimes: [] };
  assert.equal(addToCart(session, 'p', 'v', 2).quantity, 2);
  assert.equal(addToCart(session, 'p', 'v', 200).quantity, 99);
  assert.equal(addToCart(session, 'p', 'v', 1).ok, false);
  changeQuantity(session, 'p', 'v', -99);
  assert.equal(session.cart.length, 0);
  for (let index = 0; index < maxCartLines; index += 1) addToCart(session, `p${index}`, 'v', 1);
  assert.equal(addToCart(session, 'lishniy', 'v', 1).reason, 'max-lines');
});

test('заказы: номера, переходы статусов, доставка, лимит в час', () => {
  const orders = createOrders(mkdtempSync(join(tmpdir(), 'orders-test-')));
  const first = orders.create({ userId: 1, total: 100, items: [], delivery: { needsAddress: false } });
  const second = orders.create({ userId: 1, total: 200, items: [], delivery: { needsAddress: true } });
  assert.equal(first.number, 1001);
  assert.equal(second.number, 1002);
  assert.deepEqual(nextStatuses(first), ['accepted', 'cancelled']);
  assert.equal(orders.setStatus(1001, 'done').ok, false, 'из нового сразу в выполненный нельзя');
  assert.equal(orders.setStatus(1001, 'accepted').ok, true);
  assert.deepEqual(nextStatuses(orders.byNumber(1001)), ['ready', 'cancelled']);
  orders.setStatus(1002, 'accepted');
  assert.deepEqual(nextStatuses(orders.byNumber(1002)), ['delivering', 'cancelled']);
  assert.equal(deliveryPrice({ price: 200, freeFrom: 3000 }, 2999), 200);
  assert.equal(deliveryPrice({ price: 200, freeFrom: 3000 }, 3000), 0);
  assert.equal(deliveryPrice({ price: 200, freeFrom: 0 }, 99999), 200);
  const now = Date.now();
  assert.equal(orderLimitReached([now, now, now, now], now), false);
  assert.equal(orderLimitReached([now, now, now, now, now], now), true);
  assert.equal(orderLimitReached([now - 2 * 3600_000, now, now, now, now], now), false);
  assert.equal(orders.stats(now).week.count, 2);
});

test('экраны демо-каталога: callback ≤ 64 байт, подпись ≤ 1024 символов', () => {
  const env = makeEnvironment();
  const catalog = env.store.catalog();
  const shop = env.store.shop();
  const session = { cart: [], orderTimes: [] };
  for (const product of catalog.products) for (const variant of product.variants) addToCart(session, product.id, variant.id, 99);
  const ctx = { shop, catalog, session, isOwner: true };
  const screens = [catalogScreen(ctx), cartScreen(ctx)];
  for (const category of catalog.categories) screens.push(categoryScreen(ctx, category.id, 0));
  for (const product of catalog.products) product.variants.forEach((_, index) => screens.push(productScreen(ctx, product.id, index, 99)));
  for (const screen of screens) {
    assert.ok(visibleLength(screen.text) <= 1024, `подпись слишком длинная: ${screen.text.slice(0, 60)}`);
    for (const button of screen.keyboard.flat()) {
      if (button.callback_data) assert.ok(Buffer.byteLength(button.callback_data) <= 64, button.callback_data);
    }
  }
  const lines = cartLines(session, catalog);
  assert.equal(cartSummary(lines).unavailableCount, 1, 'мёд без наличия не считается');
});

test('раздел больше 8 товаров листается страницами', () => {
  const env = makeEnvironment();
  const raw = env.store.rawCatalog();
  for (let index = 0; index < 10; index += 1) {
    raw.products.push({ id: `extra-${index}`, category: 'tea', title: `Чай №${index}`, variants: [{ id: '1', title: '100 г', price: 100 }] });
  }
  assert.equal(env.store.saveCatalog(raw).ok, true);
  const ctx = { shop: env.store.shop(), catalog: env.store.catalog(), session: { cart: [] }, isOwner: false };
  const first = categoryScreen(ctx, 'tea', 0);
  assert.equal(first.keyboard.filter((row) => row[0].callback_data?.startsWith('p:')).length, 8);
  assert.ok(first.keyboard.some((row) => row.some((button) => button.text === '1 / 2')));
  const second = categoryScreen(ctx, 'tea', 1);
  assert.equal(second.keyboard.filter((row) => row[0].callback_data?.startsWith('p:')).length, 5);
});
