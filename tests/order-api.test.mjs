// Корзина и заказ из Mini App: налоги Онтарио, проверка документа, чек-лист запуска, уведомление владельцу
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { checklistItems, checklistKey } from '../src/compliance/checklist.mjs';
import { normalizePostalCode, postalCodeProvince } from '../src/webapp/order-routes.mjs';
import { buyer, makeMiniAppEnvironment, otherBuyer, owner } from './miniapp-helpers.mjs';

let env;
const fullChecklist = Object.fromEntries(checklistItems.map((item) => [item.id, { confirmed: true, at: Date.now() }]));
const contacts = { name: 'Alex Morgan', phone: '+1 (416) 555-0100', address: '100 King St W, Unit 5', city: 'Toronto', postalCode: 'm5x1a9', province: 'ON', comment: 'Buzz 12' };

before(async () => {
  env = await makeMiniAppEnvironment({ regulatedPatch: { flags: { checkout: true, delivery: true, onlinePayment: false } } });
  await env.passGate(buyer);
});
after(async () => {
  await env.close();
});

async function fillCart(user = buyer) {
  await env.request('/api/app/cart/clear', { method: 'POST', body: {}, user });
  await env.request('/api/app/cart/add', { method: 'POST', body: { productId: 'pods-tobacco', variantId: '20', quantity: 2 }, user });
  return env.request('/api/app/cart/add', { method: 'POST', body: { productId: 'liquid-menthol', variantId: '6', quantity: 1 }, user });
}

test('почтовый индекс: формат и провинция по первой букве', () => {
  assert.equal(normalizePostalCode('m5x1a9'), 'M5X 1A9');
  assert.equal(normalizePostalCode('12345'), null);
  assert.equal(postalCodeProvince('M5X 1A9'), 'ON');
  assert.equal(postalCodeProvince('H2X 1Y4'), 'QC');
});

test('корзина: добавить, изменить, скрытый вкус и отсутствие в наличии не добавляются', async () => {
  const filled = await fillCart();
  assert.equal(filled.status, 200);
  assert.equal(filled.json.count, 3);
  assert.equal(filled.json.itemsTotal, 2 * 1499 + 1999);
  const mango = await env.request('/api/app/cart/add', { method: 'POST', body: { productId: 'pods-mango', variantId: '20', quantity: 1 } });
  assert.equal(mango.status, 404, 'фруктовый вкус в Онтарио не продаётся');
  const menthol = await env.request('/api/app/cart/add', { method: 'POST', body: { productId: 'pods-menthol', variantId: '20', quantity: 1 } });
  assert.equal(menthol.json.error, 'out-of-stock');
  const set = await env.request('/api/app/cart/set', { method: 'POST', body: { productId: 'liquid-menthol', variantId: '6', quantity: 0 } });
  assert.equal(set.json.count, 2);
  await fillCart();
});

test('расчёт: доставка и HST 13 % на товары и доставку', async () => {
  const { json } = await env.request('/api/app/checkout/quote', { method: 'POST', body: { deliveryId: 'courier' } });
  assert.equal(json.itemsTotal, 4997);
  assert.equal(json.deliveryPrice, 999, 'бесплатно только от $75');
  assert.deepEqual(json.taxLines.map((tax) => [tax.code, tax.amount]), [['HST', Math.round((4997 + 999) * 0.13)]]);
  assert.equal(json.total, 4997 + 999 + 779);
});

test('чек-лист не заполнен — оформление закрыто, хотя флаги включены', async () => {
  const { json: quote } = await env.request('/api/app/checkout/quote', { method: 'POST', body: { deliveryId: 'courier' } });
  const response = await env.request('/api/app/orders', { method: 'POST', body: { ...contacts, deliveryId: 'courier', paymentId: 'on-delivery', signature: quote.signature } });
  assert.equal(response.status, 403);
  assert.equal(response.json.error, 'checkout-disabled');
});

test('без документа заказ не принимается, с документом на проверке — ждёт проверки, владельцу не уходит', async () => {
  env.database.setSetting(checklistKey, fullChecklist);
  const { json: quote } = await env.request('/api/app/checkout/quote', { method: 'POST', body: { deliveryId: 'courier' } });
  const body = { ...contacts, deliveryId: 'courier', paymentId: 'on-delivery', signature: quote.signature };
  const unverified = await env.request('/api/app/orders', { method: 'POST', body });
  assert.equal(unverified.json.error, 'age-verification-required');

  env.app.customers.setAgeStatus(buyer.id, 'pending');
  const ownerMessagesBefore = env.api.visible(owner.id).length;
  const placed = await env.request('/api/app/orders', { method: 'POST', body });
  assert.equal(placed.status, 200, JSON.stringify(placed.json));
  assert.equal(placed.json.awaitingAgeCheck, true);
  assert.equal(placed.json.order.status, 'awaiting-age-check');
  assert.equal(placed.json.order.postalCode, 'M5X 1A9');
  assert.equal(placed.json.order.phone, '+1 416 555 0100');
  assert.equal(env.api.visible(owner.id).length, ownerMessagesBefore, 'владельцу — только после проверки документа');
  assert.match(env.api.lastBotMessage(buyer.id).text, /verify your ID first/);
  const cart = await env.request('/api/app/cart');
  assert.equal(cart.json.count, 0, 'корзина очищена');
});

test('документ подтверждён: заказ сразу «новый» и приходит владельцу с HST и пометкой о документе', async () => {
  env.app.customers.setAgeStatus(buyer.id, 'verified');
  await fillCart();
  const { json: quote } = await env.request('/api/app/checkout/quote', { method: 'POST', body: { deliveryId: 'canada-post' } });
  const placed = await env.request('/api/app/orders', { method: 'POST', body: { ...contacts, deliveryId: 'canada-post', paymentId: 'e-transfer', signature: quote.signature } });
  assert.equal(placed.json.order.status, 'new');
  const ownerCard = env.api.lastBotMessage(owner.id).text;
  assert.match(ownerCard, /Заказ №\d+/);
  assert.match(ownerCard, /HST 13%: \$/);
  assert.match(ownerCard, /Вручать только лицу 19\+/);
  assert.match(ownerCard, /Mini App/);
  assert.match(ownerCard, /M5X 1A9/);
  const mine = await env.request('/api/app/orders');
  assert.equal(mine.json.orders.length, 2);
  assert.equal(mine.json.orders[0].number, placed.json.order.number, 'новые сверху');
});

test('ошибки формы: индекс другой провинции, телефон, имя; устаревшая сводка — 409 с новым расчётом', async () => {
  await fillCart();
  const { json: quote } = await env.request('/api/app/checkout/quote', { method: 'POST', body: { deliveryId: 'courier' } });
  const bad = await env.request('/api/app/orders', { method: 'POST', body: { ...contacts, name: 'A', phone: '12', postalCode: 'H2X 1Y4', deliveryId: 'courier', paymentId: 'on-delivery', signature: quote.signature } });
  assert.equal(bad.status, 422);
  assert.deepEqual(Object.keys(bad.json.details).sort(), ['name', 'phone', 'postalCode']);
  assert.equal(bad.json.details.postalCode, 'province-mismatch');
  const stale = await env.request('/api/app/orders', { method: 'POST', body: { ...contacts, deliveryId: 'courier', paymentId: 'on-delivery', signature: 'old' } });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.details.signature, quote.signature);
});

test('онлайн-оплата и чужой способ доставки не принимаются', async () => {
  const { json: quote } = await env.request('/api/app/checkout/quote', { method: 'POST', body: { deliveryId: 'courier' } });
  const response = await env.request('/api/app/orders', { method: 'POST', body: { ...contacts, deliveryId: 'pickup', paymentId: 'card', signature: quote.signature } });
  assert.equal(response.status, 422);
  assert.deepEqual(Object.keys(response.json.details).sort(), ['deliveryId', 'paymentId']);
});

test('корзина и заказы без шлюза закрыты', async () => {
  assert.equal((await env.request('/api/app/cart', { user: otherBuyer })).status, 403);
  assert.equal((await env.request('/api/app/cart/add', { method: 'POST', body: { productId: 'pods-tobacco', variantId: '20' }, user: otherBuyer })).status, 403);
});
