// Правила соответствия: провинции, проверка товаров, налоги, способы доставки и оплаты, чек-лист запуска
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkProduct, parseRegulatedFacts } from '../src/compliance/catalog-check.mjs';
import { checklistItems, checklistState } from '../src/compliance/checklist.mjs';
import { canSellTo, deliveryOptions, featureEnabled, minAge, paymentOptions, productBlockReason, taxLines } from '../src/compliance/rules.mjs';
import { projectDir } from '../src/config.mjs';
import { validateCatalog, validateShop } from '../src/store.mjs';

const example = (file) => JSON.parse(readFileSync(join(projectDir, 'examples', 'ontario-vape', file), 'utf8'));
const shop = validateShop(example('shop.json')).value;

const liquid = (overrides = {}, facts = {}) => ({
  id: 'x', title: 'Classic Tobacco', brand: 'Northline', description: 'Dry tobacco.', available: true,
  variants: [{ id: '1', title: '30 mL', price: 1999 }],
  regulated: parseRegulatedFacts({ type: 'e-liquid', nicotineMgPerMl: 12, volumeMl: 30, flavourClass: 'tobacco', exciseStamp: 'CA-ON', ...facts }),
  ...overrides,
});

test('демо-магазин Онтарио проходит проверку', () => {
  assert.deepEqual(validateShop(example('shop.json')).errors, []);
  assert.deepEqual(validateCatalog(example('catalog/catalog.json'), { regulated: true }).errors, []);
});

test('провинции: Онтарио открыто, Квебек и непроверенные закрыты, возраст по провинции', () => {
  assert.equal(canSellTo('ON', shop).allowed, true);
  assert.equal(canSellTo('QC', shop).reason, 'prohibited');
  assert.equal(canSellTo('BC', shop).reason, 'not-verified');
  assert.equal(canSellTo('XX', shop).reason, 'unknown');
  assert.equal(minAge('ON'), 19);
  assert.equal(minAge('PE'), 21);
  assert.equal(minAge('AB'), 18);
  assert.equal(minAge('??'), 21, 'неизвестная провинция — самый строгий возраст');
});

test('зона доставки в закрытую провинцию не сохраняется', () => {
  const { errors } = validateShop({ ...example('shop.json'), regulated: { ...example('shop.json').regulated, shipProvinces: ['ON', 'QC'] } });
  assert.ok(errors.some((error) => error.includes('Quebec')));
  const seller = validateShop({ ...example('shop.json'), regulated: { ...example('shop.json').regulated, province: 'QC' } });
  assert.ok(seller.errors.some((error) => error.includes('Провинция продавца')));
});

test('проверка товара: никотин > 20, марка, вкусы Приложения 3, заявления о пользе, неверный вкусовой класс', () => {
  assert.deepEqual(checkProduct(liquid()), []);
  assert.ok(checkProduct(liquid({}, { nicotineMgPerMl: 25 })).some((problem) => problem.includes('больше 20')));
  assert.ok(checkProduct(liquid({}, { exciseStamp: 'ON' })).some((problem) => problem.includes('акцизная марка')));
  assert.ok(checkProduct(liquid({ title: 'Cotton Candy' })).some((problem) => problem.includes('Приложение 3')));
  assert.ok(checkProduct(liquid({ description: 'A safer way to quit smoking' })).some((problem) => problem.includes('пользе или безопасности')));
  assert.ok(checkProduct(liquid({ title: 'Mango Ice' })).some((problem) => problem.includes('вкусовой класс должен быть other')));
  assert.deepEqual(checkProduct(liquid({ title: 'Mango Ice' }, { flavourClass: 'other' })), []);
  assert.ok(checkProduct(liquid({ variants: [{ id: '1', title: '25 mg', price: 1, nicotineMgPerMl: 25 }] })).some((problem) => problem.includes('вариант')));
  assert.deepEqual(checkProduct(liquid({ title: 'Pierce tobacco' })), [], 'pie внутри слова не считается');
});

test('устройство без жидкости: вкус, никотин и марка не требуются', () => {
  const device = { id: 'kit', title: 'Pod Kit', variants: [{ id: '1', title: 'Graphite', price: 3499 }], regulated: parseRegulatedFacts({ type: 'device', hasLithiumBattery: true }) };
  assert.deepEqual(checkProduct(device), []);
  assert.equal(productBlockReason(device, 'ON', shop), null);
});

test('витрина Онтарио: другие вкусы скрыты без specialty vape store, марка должна быть CA-ON', () => {
  assert.equal(productBlockReason(liquid(), 'ON', shop), null);
  assert.equal(productBlockReason(liquid({}, { flavourClass: 'other' }), 'ON', shop), 'flavour');
  assert.equal(productBlockReason(liquid({}, { exciseStamp: 'CA' }), 'ON', shop), 'excise-stamp');
  assert.equal(productBlockReason(liquid(), 'QC', shop), 'province-closed');
  const specialty = { ...shop, regulated: { ...shop.regulated, specialtyVapeStore: true } };
  assert.equal(productBlockReason(liquid({}, { flavourClass: 'other' }), 'ON', specialty), 'flavour', 'без подтверждения PHU — всё ещё скрыт');
  const confirmed = { ...shop, regulated: { ...shop.regulated, specialtyVapeStore: true, phuConfirmedOnlineFlavours: true } };
  assert.equal(productBlockReason(liquid({}, { flavourClass: 'other' }), 'ON', confirmed), null);
});

test('HST 13 % на товары и доставку, округление до цента', () => {
  assert.deepEqual(taxLines(1999, 999, 'ON', shop), [{ code: 'HST', label: 'HST 13%', rate: 0.13, amount: 390 }]);
  assert.equal(taxLines(1, 0, 'ON', shop)[0].amount, 0);
  assert.equal(taxLines(4, 0, 'ON', shop)[0].amount, 1);
  assert.deepEqual(taxLines(1000, 0, 'ON', { ...shop, regulated: null }), []);
});

test('доставка только с проверкой документа, оплата без онлайн-карты', () => {
  assert.ok(deliveryOptions(shop).every((option) => option.ageCheck));
  const withOnline = { ...shop, payment: [...shop.payment, { id: 'card', title: 'Card online', kind: 'online', details: '' }] };
  assert.equal(paymentOptions(withOnline).some((option) => option.kind === 'online'), false);
  const errors = validateShop({ ...example('shop.json'), payment: [{ id: 'card', title: 'Card online', kind: 'online' }] }).errors;
  assert.ok(errors.some((error) => error.includes('онлайн-оплата выключена')));
});

test('чек-лист: оформление включается только с флагом и полным чек-листом', () => {
  const empty = checklistState({});
  assert.equal(empty.complete, false);
  assert.equal(empty.missing.length, checklistItems.length);
  const full = checklistState(Object.fromEntries(checklistItems.map((item) => [item.id, { confirmed: true }])));
  assert.equal(full.complete, true);
  assert.equal(featureEnabled(shop, full, 'checkout'), false, 'флаг checkout выключен в демо');
  const flagged = { ...shop, regulated: { ...shop.regulated, flags: { ...shop.regulated.flags, checkout: true } } };
  assert.equal(featureEnabled(flagged, empty, 'checkout'), false);
  assert.equal(featureEnabled(flagged, full, 'checkout'), true);
  assert.equal(featureEnabled({ ...shop, regulated: null }, empty, 'checkout'), true, 'обычный магазин — без ограничений');
});
