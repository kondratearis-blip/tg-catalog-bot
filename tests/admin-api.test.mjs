// Проверка документа и админка владельца в Mini App: доступ, решение по документу, каталог, чек-лист, удаление данных
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { checklistItems } from '../src/compliance/checklist.mjs';
import { projectDir } from '../src/config.mjs';
import { buyer, makeMiniAppEnvironment, otherBuyer, owner } from './miniapp-helpers.mjs';

let env;
const photo = readFileSync(join(projectDir, 'examples', 'ontario-vape', 'catalog', 'photos', 'cover.jpg'));
const contacts = { name: 'Alex Morgan', phone: '+1 416 555 0100', address: '100 King St W', city: 'Toronto', postalCode: 'M5X 1A9', province: 'ON' };
const privateFiles = () => (existsSync(join(env.dataDir, 'private')) ? readdirSync(join(env.dataDir, 'private')) : []);

before(async () => {
  env = await makeMiniAppEnvironment({ regulatedPatch: { flags: { checkout: false, delivery: false, onlinePayment: false } } });
  await env.passGate(buyer);
});
after(async () => {
  await env.close();
});

test('админка закрыта для покупателя', async () => {
  for (const path of ['/api/app/admin/summary', '/api/app/admin/orders', '/api/app/admin/age-checks', '/api/app/admin/catalog', '/api/app/admin/compliance']) {
    const response = await env.request(path, { user: buyer });
    assert.equal(response.status, 403, path);
  }
});

test('чек-лист: без всех отметок оформление не включить; с отметками — включается', async () => {
  const blocked = await env.request('/api/app/admin/compliance', { method: 'POST', body: { regulated: { flags: { checkout: true, delivery: true } } }, user: owner });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.json.error, 'checklist-incomplete');
  assert.equal(blocked.json.details.length, checklistItems.length);
  for (const item of checklistItems) {
    const marked = await env.request('/api/app/admin/checklist', { method: 'POST', body: { id: item.id, confirmed: true }, user: owner });
    assert.equal(marked.status, 200);
  }
  const enabled = await env.request('/api/app/admin/compliance', { method: 'POST', body: { regulated: { flags: { checkout: true, delivery: true } } }, user: owner });
  assert.equal(enabled.status, 200, JSON.stringify(enabled.json));
  assert.equal(env.store.shop().regulated.flags.checkout, true);
  const online = await env.request('/api/app/admin/compliance', { method: 'POST', body: { regulated: { flags: { onlinePayment: true } } }, user: owner });
  assert.equal(online.json.error, 'online-payment-locked');
  const quebec = await env.request('/api/app/admin/compliance', { method: 'POST', body: { regulated: { shipProvinces: ['ON', 'QC'] } }, user: owner });
  assert.equal(quebec.status, 422, 'доставку в закрытую провинцию не включить');
});

test('загрузка документа: не картинка — 415; фото шифруется, заявка в очереди владельца', async () => {
  const notImage = await env.request('/api/app/verify', { method: 'POST', raw: Buffer.from('%PDF-1.4 fake'), contentType: 'image/jpeg' });
  assert.equal(notImage.status, 415);
  const uploaded = await env.request('/api/app/verify', { method: 'POST', raw: photo, contentType: 'image/jpeg' });
  assert.equal(uploaded.status, 200, JSON.stringify(uploaded.json));
  assert.equal(uploaded.json.ageStatus, 'pending');
  const files = privateFiles();
  assert.equal(files.length, 1);
  const stored = readFileSync(join(env.dataDir, 'private', files[0]));
  assert.equal(stored.includes(photo.subarray(200, 260)), false, 'на диске — только шифротекст');
  assert.match(env.api.lastBotMessage(owner.id).text, /Новая заявка на проверку возраста/);

  const queue = await env.request('/api/app/admin/age-checks', { user: owner });
  assert.equal(queue.json.checks.length, 1);
  assert.equal(queue.json.checks[0].telegramId, buyer.id);
  const image = await fetch(`${env.base}/api/app/admin/age-checks/${queue.json.checks[0].id}/image`, { headers: { authorization: `tma ${(await import('./miniapp-helpers.mjs')).initDataFor(owner)}` } });
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('cache-control'), 'no-store, private');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), photo, 'владелец видит исходное фото');
  const forbidden = await env.request(`/api/app/admin/age-checks/${queue.json.checks[0].id}/image`, { user: buyer });
  assert.equal(forbidden.status, 403);
});

test('заказ ждёт проверки; подтверждение документа: файл удалён, заказ «новый», владелец и покупатель уведомлены', async () => {
  await env.request('/api/app/cart/add', { method: 'POST', body: { productId: 'pods-mint', variantId: '12', quantity: 1 } });
  const { json: quote } = await env.request('/api/app/checkout/quote', { method: 'POST', body: { deliveryId: 'courier' } });
  const placed = await env.request('/api/app/orders', { method: 'POST', body: { ...contacts, deliveryId: 'courier', paymentId: 'on-delivery', signature: quote.signature } });
  assert.equal(placed.json.order.status, 'awaiting-age-check');

  const [check] = (await env.request('/api/app/admin/age-checks', { user: owner })).json.checks;
  const noReason = await env.request(`/api/app/admin/age-checks/${check.id}/decide`, { method: 'POST', body: { status: 'rejected' }, user: owner });
  assert.equal(noReason.status, 422, 'отказ без причины не принимается');
  const decided = await env.request(`/api/app/admin/age-checks/${check.id}/decide`, { method: 'POST', body: { status: 'verified' }, user: owner });
  assert.equal(decided.json.ordersUpdated, 1);
  assert.deepEqual(privateFiles(), [], 'файл документа удалён после решения');
  assert.equal(env.orders.byNumber(placed.json.order.number).status, 'new');
  assert.match(env.api.lastBotMessage(owner.id).text, new RegExp(`Заказ №${placed.json.order.number}`));
  assert.match(env.api.lastBotMessage(buyer.id).text, /age is verified/);
  const again = await env.request(`/api/app/admin/age-checks/${check.id}/decide`, { method: 'POST', body: { status: 'rejected', reason: 'blurry' }, user: owner });
  assert.equal(again.status, 409, 'повторное решение не принимается');
});

test('статус заказа из админки: допустимые переходы, покупатель получает сообщение', async () => {
  const [order] = (await env.request('/api/app/admin/orders', { user: owner })).json.orders;
  assert.deepEqual(order.next, ['accepted', 'cancelled']);
  const bad = await env.request(`/api/app/admin/orders/${order.number}/status`, { method: 'POST', body: { status: 'done' }, user: owner });
  assert.equal(bad.status, 409);
  const accepted = await env.request(`/api/app/admin/orders/${order.number}/status`, { method: 'POST', body: { status: 'accepted' }, user: owner });
  assert.equal(accepted.json.order.status, 'accepted');
  assert.deepEqual(accepted.json.order.next, ['delivering', 'cancelled']);
  assert.match(env.api.lastBotMessage(buyer.id).text, /is confirmed/);
  const delivering = await env.request(`/api/app/admin/orders/${order.number}/status`, { method: 'POST', body: { status: 'delivering' }, user: owner });
  assert.equal(delivering.status, 200);
  assert.match(env.api.lastBotMessage(buyer.id).text, /photo ID ready: we deliver only to adults 19\+/);
});

test('каталог из админки: проверка соответствия по товарам, нарушение не сохраняется', async () => {
  const { json } = await env.request('/api/app/admin/catalog', { user: owner });
  assert.equal(json.review['pods-mango'].hiddenReason, 'flavour');
  assert.deepEqual(json.review['pods-tobacco'].problems, []);
  const broken = structuredClone(json.catalog);
  broken.products.find((product) => product.id === 'liquid-tobacco').description = 'Tastes like cotton candy';
  const saved = await env.request('/api/app/admin/catalog', { method: 'POST', body: { catalog: broken, version: json.version }, user: owner });
  assert.equal(saved.status, 422);
  assert.ok(saved.json.details.some((error) => error.includes('Приложение 3')));
  const stale = await env.request('/api/app/admin/catalog', { method: 'POST', body: { catalog: json.catalog, version: 'old' }, user: owner });
  assert.equal(stale.json.error, 'conflict');
});

test('удаление своих данных: при заказе в работе — отказ; после завершения контакты стёрты, заказы обезличены, шлюз сброшен', async () => {
  await env.request('/api/app/verify', { method: 'POST', raw: photo, contentType: 'image/jpeg', user: otherBuyer });
  const blocked = await env.request('/api/app/me/delete', { method: 'POST', body: {} });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.json.error, 'active-orders');
  for (const order of env.orders.activeForUser(buyer.id)) {
    const finished = await env.request(`/api/app/admin/orders/${order.number}/status`, { method: 'POST', body: { status: order.next?.[0] === 'done' ? 'done' : 'cancelled' }, user: owner });
    assert.equal(finished.status, 200);
  }
  const ordersBefore = env.orders.all().filter((order) => order.userId === buyer.id).map((order) => order.number);
  const deleted = await env.request('/api/app/me/delete', { method: 'POST', body: {} });
  assert.equal(deleted.status, 200);
  const me = await env.request('/api/app/me');
  assert.deepEqual([me.json.contacts.name, me.json.contacts.phone, me.json.ageStatus, me.json.gate.confirmed], ['', '', 'unverified', false]);
  assert.equal(env.orders.forUser(buyer.id, 50).length, 0, 'заказы больше не привязаны к Telegram-id');
  const anonymized = ordersBefore.map((number) => env.orders.byNumber(number));
  assert.ok(anonymized.length >= 1);
  for (const order of anonymized) {
    assert.deepEqual([order.phone, order.address, order.city, order.postalCode, order.userId, order.chatId, order.anonymized], ['', '', '', '', 0, 0, true]);
    assert.ok(order.total > 0 && order.province === 'ON', 'сумма и провинция остаются для учёта');
  }
});
