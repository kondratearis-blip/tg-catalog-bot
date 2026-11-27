// Обёртка над Telegram Mini Apps SDK. Вне Telegram (обычный браузер, тесты) приложение работает тоже:
// initData берётся из ?initData= (tools/dev-init-data.mjs), а нижняя кнопка рисуется на странице.
import type { TelegramWebApp } from './types';

const devStorageKey = 'tg-shop.dev-init-data';

export function webApp(): TelegramWebApp | null {
  return typeof window !== 'undefined' ? window.Telegram?.WebApp ?? null : null;
}

// Внутри Telegram initData всегда непустой; скрипт SDK вне Telegram создаёт объект с пустым initData
export function insideTelegram(): boolean {
  return Boolean(webApp()?.initData);
}

export function supports(version: string): boolean {
  const app = webApp();
  return Boolean(app && insideTelegram() && app.isVersionAtLeast(version));
}

function readDevInitData(): string {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('initData');
    if (fromUrl) {
      sessionStorage.setItem(devStorageKey, fromUrl);
      // Убираем подпись из адресной строки, чтобы она не попала в историю и скриншоты
      const url = new URL(window.location.href);
      url.searchParams.delete('initData');
      window.history.replaceState(null, '', url.toString());
      return fromUrl;
    }
    return sessionStorage.getItem(devStorageKey) ?? '';
  } catch {
    return '';
  }
}

let cachedInitData: string | null = null;

export function initData(): string {
  if (cachedInitData !== null) return cachedInitData;
  cachedInitData = insideTelegram() ? webApp()!.initData : readDevInitData();
  return cachedInitData;
}

export function startParam(): string | null {
  return webApp()?.initDataUnsafe?.start_param ?? null;
}

// Цвета шапки и фона Telegram — под тему приложения
function applyChrome() {
  const app = webApp();
  document.documentElement.dataset.scheme = app && insideTelegram() ? app.colorScheme : window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.telegram = insideTelegram() ? 'yes' : 'no';
  if (!app || !insideTelegram()) return;
  if (app.isVersionAtLeast('6.1')) {
    app.setHeaderColor?.('bg_color');
    app.setBackgroundColor?.('bg_color');
  }
  if (app.isVersionAtLeast('7.10')) app.setBottomBarColor?.('bg_color');
}

export function initTelegram() {
  const app = webApp();
  applyChrome();
  if (!app || !insideTelegram()) {
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', applyChrome);
    return;
  }
  app.ready();
  app.expand();
  if (app.isVersionAtLeast('7.7')) app.disableVerticalSwipes?.();
  app.onEvent('themeChanged', applyChrome);
}

export const haptic = {
  tap() {
    if (supports('6.1')) webApp()?.HapticFeedback?.impactOccurred('light');
  },
  select() {
    if (supports('6.1')) webApp()?.HapticFeedback?.selectionChanged();
  },
  success() {
    if (supports('6.1')) webApp()?.HapticFeedback?.notificationOccurred('success');
  },
  error() {
    if (supports('6.1')) webApp()?.HapticFeedback?.notificationOccurred('error');
  },
};

export function openLink(url: string) {
  const app = webApp();
  if (app && insideTelegram()) {
    if (/^https:\/\/t\.me\//.test(url)) app.openTelegramLink?.(url);
    else app.openLink?.(url);
    return;
  }
  window.open(url, '_blank', 'noopener');
}

export function confirmDialog(message: string): Promise<boolean> {
  const app = webApp();
  if (app && insideTelegram() && app.isVersionAtLeast('6.2') && app.showConfirm) {
    return new Promise((resolve) => app.showConfirm!(message, (ok) => resolve(Boolean(ok))));
  }
  return Promise.resolve(window.confirm(message));
}
