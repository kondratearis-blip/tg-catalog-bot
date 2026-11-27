// Сессии покупателей: корзина и шаг оформления. Хранятся в <dataDir>/sessions.json, переживают перезапуск.
import { join } from 'node:path';
import { readJsonFile, writeFileAtomic } from './config.mjs';

export const maxQuantity = 99;
export const maxCartLines = 30;

function newSession() {
  return { cart: [], checkout: null, orderTimes: [], updatedAt: Date.now() };
}

export function createSessions(dataDir, { saveDelayMs = 400, log = null } = {}) {
  const path = join(dataDir, 'sessions.json');
  const data = readJsonFile(path, {});
  let timer = null;
  // Отложенная запись не должна ронять процесс: ошибку пишем в журнал и пробуем при следующем сохранении
  const safeFlush = () => {
    try {
      sessions.flush();
    } catch (error) {
      log?.error('Не удалось сохранить корзины', error.message);
    }
  };

  const sessions = {
    get(userId) {
      const key = String(userId);
      if (!data[key] || typeof data[key] !== 'object') data[key] = newSession();
      const session = data[key];
      if (!Array.isArray(session.cart)) session.cart = [];
      if (!Array.isArray(session.orderTimes)) session.orderTimes = [];
      return session;
    },
    save() {
      clearTimeout(timer);
      timer = setTimeout(safeFlush, saveDelayMs);
    },
    flush() {
      clearTimeout(timer);
      timer = null;
      writeFileAtomic(path, JSON.stringify(data));
    },
    reset() {
      for (const key of Object.keys(data)) delete data[key];
      sessions.flush();
    },
  };
  return sessions;
}

// Добавляет qty штук; результат: { ok, quantity } или { ok: false, reason }
export function addToCart(session, productId, variantId, quantity) {
  const line = session.cart.find((item) => item.productId === productId && item.variantId === variantId);
  const amount = Math.max(1, Math.min(maxQuantity, Math.floor(quantity) || 1));
  if (line) {
    if (line.quantity >= maxQuantity) return { ok: false, reason: 'max-quantity' };
    line.quantity = Math.min(maxQuantity, line.quantity + amount);
    session.updatedAt = Date.now();
    return { ok: true, quantity: line.quantity };
  }
  if (session.cart.length >= maxCartLines) return { ok: false, reason: 'max-lines' };
  session.cart.push({ productId, variantId, quantity: amount });
  session.updatedAt = Date.now();
  return { ok: true, quantity: amount };
}

// delta +1 / −1; при нуле позиция убирается
export function changeQuantity(session, productId, variantId, delta) {
  const index = session.cart.findIndex((item) => item.productId === productId && item.variantId === variantId);
  if (index === -1) return 0;
  const line = session.cart[index];
  line.quantity = Math.min(maxQuantity, line.quantity + delta);
  if (line.quantity <= 0) session.cart.splice(index, 1);
  session.updatedAt = Date.now();
  return Math.max(0, line.quantity);
}

export function clearCart(session) {
  session.cart = [];
  session.updatedAt = Date.now();
}

export function quantityInCart(session, productId, variantId) {
  return session.cart
    .filter((item) => item.productId === productId && (variantId === undefined || item.variantId === variantId))
    .reduce((sum, item) => sum + item.quantity, 0);
}

// Позиции корзины с товарами из каталога; удалённые из каталога позиции выбрасываются из сессии
export function cartLines(session, catalog) {
  const lines = [];
  session.cart = session.cart.filter((item) => {
    const product = catalog.productsById.get(item.productId);
    const variant = product?.variants.find((entry) => entry.id === item.variantId);
    if (!product || !variant) return false;
    lines.push({
      product,
      variant,
      quantity: item.quantity,
      sum: variant.price * item.quantity,
      available: product.available,
    });
    return true;
  });
  return lines;
}

export function cartSummary(lines) {
  const availableLines = lines.filter((line) => line.available);
  return {
    count: availableLines.reduce((sum, line) => sum + line.quantity, 0),
    total: availableLines.reduce((sum, line) => sum + line.sum, 0),
    unavailableCount: lines.length - availableLines.length,
  };
}
