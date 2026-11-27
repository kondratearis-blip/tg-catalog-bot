// Авторизация запросов Mini App: заголовок «Authorization: tma <initData>» → пользователь Telegram.
// Владелец — тот, кто привязан к боту (state.ownerId). Лимит — 60 запросов в минуту на пользователя.
import { validateInitData } from './init-data.mjs';

const windowMs = 60_000;
const localHosts = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
export const minDevTokenLength = 32;

// Тестовая подпись (tools/dev-init-data.mjs) принимается только при локальной разработке:
// публичный адрес не задан, запрос пришёл на localhost напрямую (без заголовков прокси), токен не короче 32 символов
export function devTokenAllowed(request, { publicUrl, devToken }) {
  if (!devToken || devToken.length < minDevTokenLength) return false;
  if (publicUrl) return false;
  const headers = request.headers;
  if (headers['x-forwarded-for'] || headers['x-forwarded-host'] || headers['x-forwarded-proto'] || headers.forwarded || headers['cf-connecting-ip']) return false;
  return localHosts.test(String(headers.host ?? ''));
}

export function createAuth({ getBotToken, getDevToken = () => '', getPublicUrl = () => '', state, requestsPerMinute = 60, now = () => Date.now() }) {
  const windows = new Map();

  function rateLimited(userId) {
    const time = now();
    const entry = windows.get(userId);
    if (!entry || time - entry.start > windowMs) {
      windows.set(userId, { start: time, count: 1 });
      if (windows.size > 10_000) {
        for (const [key, value] of windows) if (time - value.start > windowMs) windows.delete(key);
      }
      return false;
    }
    entry.count += 1;
    return entry.count > requestsPerMinute;
  }

  return function authenticate(request) {
    const header = String(request.headers.authorization ?? '');
    const match = header.match(/^tma (\S{10,8192})$/);
    if (!match) return { ok: false, status: 401, reason: 'no-auth' };
    let result = validateInitData(match[1], getBotToken(), { now: now() });
    const devToken = getDevToken();
    if (!result.ok && devTokenAllowed(request, { publicUrl: getPublicUrl(), devToken })) result = validateInitData(match[1], devToken, { now: now() });
    if (!result.ok) return { ok: false, status: 401, reason: result.reason };
    if (rateLimited(result.user.id)) return { ok: false, status: 429, reason: 'rate-limit' };
    const ownerId = state.ownerId;
    return {
      ok: true,
      user: result.user,
      authDate: result.authDate,
      startParam: result.startParam,
      isOwner: ownerId !== null && ownerId !== undefined && ownerId === result.user.id,
    };
  };
}
