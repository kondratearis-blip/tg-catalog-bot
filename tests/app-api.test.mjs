// API Mini App: авторизация, шлюз возраста и провинции, магазин, каталог по правилам провинции, заголовки
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { after, before, test } from 'node:test';
import { buyer, initDataFor, makeMiniAppEnvironment, otherBuyer } from './miniapp-helpers.mjs';

let env;
before(async () => {
  env = await makeMiniAppEnvironment();
});
after(async () => {
  await env.close();
});

test('без initData и с чужой подписью — 401', async () => {
  assert.equal((await env.request('/api/app/me', { user: null })).status, 401);
  const forged = initDataFor(buyer, { token: '999:forged-token-for-tests-abcdefghijklmnop' });
  const response = await env.request('/api/app/me', { user: null, headers: { authorization: `tma ${forged}` } });
  assert.equal(response.status, 401);
  assert.equal(response.json.error, 'unauthorized');
});

test('чужой Host — отказ, неизвестный путь — 404', async () => {
  // fetch не даёт подменить Host — запрос через node:http
  const status = await new Promise((resolve, reject) => {
    const url = new URL(`${env.base}/api/app/me`);
    const request = httpRequest({ hostname: url.hostname, port: url.port, path: url.pathname, headers: { host: 'evil.example', authorization: `tma ${initDataFor(buyer)}` } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    request.on('error', reject);
    request.end();
  });
  assert.equal(status, 421);
  assert.equal((await env.request('/api/other')).status, 404);
  assert.equal((await env.request('/setup')).status, 404, 'локальная страница настройки снаружи недоступна');
});

test('профиль: шлюз не пройден, возраст не подтверждён', async () => {
  const { status, json } = await env.request('/api/app/me', { user: otherBuyer });
  assert.equal(status, 200);
  assert.equal(json.regulated, true);
  assert.equal(json.gate.confirmed, false);
  assert.equal(json.ageStatus, 'unverified');
  assert.equal(json.isOwner, false);
});

test('магазин доступен до шлюза: предупреждение и провинции, без товаров', async () => {
  const { json } = await env.request('/api/app/shop', { user: otherBuyer });
  assert.match(json.shop.regulated.warning, /^WARNING: Vaping products contain nicotine/);
  const ontario = json.shop.regulated.provinces.find((item) => item.code === 'ON');
  assert.deepEqual([ontario.allowed, ontario.minAge], [true, 19]);
  assert.equal(json.shop.regulated.provinces.find((item) => item.code === 'QC').allowed, false);
  assert.equal(json.shop.checkoutEnabled, false, 'флаги и чек-лист не включены');
  assert.equal(json.products, undefined);
  assert.ok(json.shop.delivery.every((option) => option.ageCheck));
});

test('каталог без шлюза — 403 gate-required', async () => {
  const { status, json } = await env.request('/api/app/catalog', { user: otherBuyer });
  assert.equal(status, 403);
  assert.equal(json.error, 'gate-required');
});

test('шлюз: Квебек — не обслуживаем, неверная дата — 400, младше 19 — отказ на сутки', async () => {
  const quebec = await env.passGate(otherBuyer, 'QC');
  assert.deepEqual([quebec.json.allowed, quebec.json.reason], [false, 'prohibited']);
  assert.equal((await env.request('/api/app/gate', { method: 'POST', body: { province: 'ON', birthDate: '1990-02-31' }, user: otherBuyer })).status, 400);
  const year = new Date().getUTCFullYear();
  const young = await env.passGate(otherBuyer, 'ON', `${year - 18}-01-01`);
  assert.deepEqual([young.json.allowed, young.json.reason], [false, 'under-age']);
  const retry = await env.passGate(otherBuyer, 'ON', '1980-01-01');
  assert.deepEqual([retry.json.allowed, retry.json.reason], [false, 'denied-recently'], 'другая дата сразу после отказа не помогает');
  assert.equal((await env.request('/api/app/catalog', { user: otherBuyer })).status, 403);
});

test('шлюз Онтарио пройден: каталог без фруктового вкуса, с фактами и предупреждением', async () => {
  const gate = await env.passGate(buyer, 'ON', '1990-05-01');
  assert.equal(gate.json.allowed, true);
  assert.equal(gate.json.gate.confirmed, true);
  const { status, json } = await env.request('/api/app/catalog');
  assert.equal(status, 200);
  const ids = json.products.map((product) => product.id);
  assert.ok(ids.includes('pods-tobacco') && ids.includes('pod-kit'));
  assert.equal(ids.includes('pods-mango'), false, 'фруктовый вкус скрыт');
  const pods = json.products.find((product) => product.id === 'pods-tobacco');
  assert.deepEqual(pods.facts, { type: 'prefilled', nicotineMgPerMl: 20, volumeMl: 4, flavourClass: 'tobacco', exciseStamp: 'CA-ON', hasLithiumBattery: false });
  assert.deepEqual(pods.variants.map((variant) => variant.nicotineMgPerMl), [12, 20], 'крепость по вариантам');
  const kit = json.products.find((product) => product.id === 'pod-kit');
  assert.deepEqual([kit.facts.type, kit.facts.hasLithiumBattery], ['device', true]);
  assert.match(pods.warning, /nicotine/);
  assert.equal(pods.photo, '/app/photos/pods-tobacco.jpg');
  assert.ok(json.categories.every((category) => category.count > 0));
  assert.equal(json.products.find((product) => product.id === 'pods-menthol').available, false, 'нет в наличии — видно, но без продажи');
});

test('товар с нарушением не сохраняется в каталог', () => {
  const raw = env.store.rawCatalog();
  const broken = structuredClone(raw);
  broken.products[2].regulated.nicotineMgPerMl = 25;
  const result = env.store.saveCatalog(broken);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes('больше 20')));
});

test('заголовки безопасности и запрет неверного типа тела', async () => {
  const response = await env.request('/api/app/me');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const wrongType = await fetch(`${env.base}/api/app/gate`, { method: 'POST', headers: { authorization: `tma ${initDataFor(buyer)}`, 'content-type': 'text/plain' }, body: '{}' });
  assert.equal(wrongType.status, 415);
  const app = await env.request('/app/', { user: null });
  assert.equal(app.status, 503, 'без сборки — понятная ошибка, а не пустая страница');
});

test('лимит запросов: 61-й за минуту — 429', async () => {
  const flood = { id: 6001, first_name: 'Flood' };
  let last;
  for (let index = 0; index < 61; index += 1) last = await env.request('/api/app/shop', { user: flood });
  assert.equal(last.status, 429);
});
