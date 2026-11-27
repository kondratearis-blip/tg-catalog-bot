// Проверка initData Telegram Mini App на сервере (core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app):
//   secret_key = HMAC_SHA256(key = "WebAppData", data = <токен бота>)
//   data_check_string = все поля, кроме hash, по алфавиту, "key=value" через "\n"
//   hash = hex(HMAC_SHA256(key = secret_key, data = data_check_string))
// Плюс срок жизни: auth_date не старше суток. Только после проверки данным initData можно доверять.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const defaultMaxAgeSec = 24 * 60 * 60;
const maxLength = 8192;

export function parseInitData(raw) {
  const fields = {};
  for (const [key, value] of new URLSearchParams(String(raw ?? ''))) fields[key] = value;
  return fields;
}

export function dataCheckString(fields) {
  return Object.keys(fields)
    .filter((key) => key !== 'hash')
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join('\n');
}

function secretKey(botToken) {
  return createHmac('sha256', 'WebAppData').update(botToken).digest();
}

function computeHash(fields, botToken) {
  return createHmac('sha256', secretKey(botToken)).update(dataCheckString(fields)).digest();
}

// Подпись тем же алгоритмом — для тестов и проверки в обычном браузере (tools/dev-init-data.mjs)
export function signInitData(fields, botToken) {
  const prepared = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value) : String(value)]));
  const hash = computeHash(prepared, botToken).toString('hex');
  return new URLSearchParams({ ...prepared, hash }).toString();
}

// Результат: { ok: true, user, authDate, startParam, queryId } или { ok: false, reason }
export function validateInitData(raw, botToken, { maxAgeSec = defaultMaxAgeSec, now = Date.now() } = {}) {
  if (!botToken) return { ok: false, reason: 'no-token' };
  if (typeof raw !== 'string' || !raw || raw.length > maxLength) return { ok: false, reason: 'missing' };
  const fields = parseInitData(raw);
  if (!/^[0-9a-f]{64}$/.test(fields.hash ?? '')) return { ok: false, reason: 'no-hash' };
  const expected = computeHash(fields, botToken);
  if (!timingSafeEqual(Buffer.from(fields.hash, 'hex'), expected)) return { ok: false, reason: 'bad-hash' };
  const authDate = Number(fields.auth_date);
  if (!Number.isInteger(authDate)) return { ok: false, reason: 'no-auth-date' };
  const ageSec = now / 1000 - authDate;
  if (ageSec > maxAgeSec) return { ok: false, reason: 'expired' };
  if (ageSec < -300) return { ok: false, reason: 'from-future' };
  let user = null;
  try {
    user = JSON.parse(fields.user ?? 'null');
  } catch {
    user = null;
  }
  if (!user || !Number.isSafeInteger(user.id) || user.is_bot) return { ok: false, reason: 'no-user' };
  return { ok: true, user, authDate, startParam: fields.start_param ?? null, queryId: fields.query_id ?? null };
}
