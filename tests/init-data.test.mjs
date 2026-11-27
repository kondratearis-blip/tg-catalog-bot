// Проверка initData Telegram Mini App: подпись, подмена, чужой токен, срок жизни, пользователь
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { dataCheckString, parseInitData, signInitData, validateInitData } from '../src/webapp/init-data.mjs';

const token = '7000000001:AAExampleTokenForTests_abcdefghijklmno';
const now = Date.UTC(2026, 9, 23, 12, 0, 0);
const authDate = Math.floor(now / 1000) - 60;
const user = { id: 42, first_name: 'Alex', language_code: 'en' };

// Независимый расчёт по описанию Telegram — без функций модуля
function referenceHash(fields) {
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const check = Object.keys(fields).sort().map((key) => `${key}=${fields[key]}`).join('\n');
  return createHmac('sha256', secret).update(check).digest('hex');
}

test('подпись совпадает с независимым расчётом и проходит проверку', () => {
  const raw = signInitData({ user, auth_date: authDate, query_id: 'AAH1' }, token);
  const fields = parseInitData(raw);
  const { hash, ...rest } = fields;
  assert.equal(hash, referenceHash(rest));
  assert.equal(dataCheckString(fields).split('\n')[0].startsWith('auth_date='), true, 'поля по алфавиту');
  const result = validateInitData(raw, token, { now });
  assert.equal(result.ok, true);
  assert.equal(result.user.id, 42);
  assert.equal(result.queryId, 'AAH1');
});

test('подменённое поле, чужой токен и отсутствие hash — отказ', () => {
  const raw = signInitData({ user, auth_date: authDate }, token);
  const tampered = raw.replace(encodeURIComponent('"id":42'), encodeURIComponent('"id":43'));
  assert.notEqual(tampered, raw);
  assert.equal(validateInitData(tampered, token, { now }).reason, 'bad-hash');
  assert.equal(validateInitData(raw, '7000000001:AAOtherTokenForTests_abcdefghijklmnop', { now }).reason, 'bad-hash');
  assert.equal(validateInitData(raw.replace(/&?hash=[0-9a-f]+/, ''), token, { now }).reason, 'no-hash');
  assert.equal(validateInitData('', token, { now }).reason, 'missing');
  assert.equal(validateInitData(raw, '', { now }).reason, 'no-token');
});

test('просроченный и «из будущего» auth_date — отказ', () => {
  const old = signInitData({ user, auth_date: authDate - 25 * 60 * 60 }, token);
  assert.equal(validateInitData(old, token, { now }).reason, 'expired');
  const future = signInitData({ user, auth_date: authDate + 60 * 60 }, token);
  assert.equal(validateInitData(future, token, { now }).reason, 'from-future');
});

test('без пользователя или с ботом вместо пользователя — отказ', () => {
  assert.equal(validateInitData(signInitData({ auth_date: authDate }, token), token, { now }).reason, 'no-user');
  assert.equal(validateInitData(signInitData({ auth_date: authDate, user: { id: 1, is_bot: true } }, token), token, { now }).reason, 'no-user');
  assert.equal(validateInitData(signInitData({ auth_date: authDate, user: 'не json' }, token), token, { now }).reason, 'no-user');
});

test('поле signature (новые клиенты Telegram) входит в проверяемую строку', () => {
  const raw = signInitData({ user, auth_date: authDate, signature: 'abc' }, token);
  assert.equal(validateInitData(raw, token, { now }).ok, true);
  assert.equal(validateInitData(raw.replace('signature=abc', 'signature=abd'), token, { now }).reason, 'bad-hash');
});
