// Привязка владельца: одноразовый код со страницы настройки → /start <код> в Telegram
import { randomBytes, timingSafeEqual } from 'node:crypto';

const pairingLifetimeMs = 24 * 60 * 60 * 1000;

export function newPairingCode(state, now = Date.now()) {
  state.pairingCode = randomBytes(9).toString('base64url');
  state.pairingCodeCreatedAt = now;
  return state.pairingCode;
}

export function pairingCodeValid(state, now = Date.now()) {
  return Boolean(state.pairingCode && state.pairingCodeCreatedAt && now - state.pairingCodeCreatedAt < pairingLifetimeMs);
}

export function isOwner(state, userId) {
  return state.ownerId !== null && state.ownerId !== undefined && state.ownerId === userId;
}

export function displayName(user) {
  const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ');
  return fullName || (user.username ? `@${user.username}` : String(user.id));
}

// true — код подошёл, владелец записан в state, код сгорел
export function tryPair(state, code, user, now = Date.now()) {
  if (!code || !pairingCodeValid(state, now)) return false;
  const expected = Buffer.from(state.pairingCode);
  const received = Buffer.from(String(code));
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return false;
  state.ownerId = user.id;
  state.ownerName = displayName(user);
  state.pairingCode = null;
  state.pairingCodeCreatedAt = null;
  return true;
}

export function pairingLink(state) {
  return state.botUsername && state.pairingCode ? `https://t.me/${state.botUsername}?start=${state.pairingCode}` : null;
}
