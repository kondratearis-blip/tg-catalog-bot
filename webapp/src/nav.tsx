// Навигация стеком экранов (без адресной строки: в Telegram её нет). Кнопка «Назад» Telegram
// появляется, когда в стеке больше одного экрана; положение прокрутки восстанавливается.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { insideTelegram, webApp } from './telegram/webapp';

export type Route =
  | { name: 'home'; category?: string }
  | { name: 'product'; id: string }
  | { name: 'cart' }
  | { name: 'checkout' }
  | { name: 'placed'; number: number; awaitingAge: boolean }
  | { name: 'orders' }
  | { name: 'verify'; returnTo?: 'checkout' }
  | { name: 'profile' }
  | { name: 'privacy' }
  | { name: 'admin' }
  | { name: 'admin-order'; number: number }
  | { name: 'admin-checks' }
  | { name: 'admin-catalog' }
  | { name: 'admin-product'; id: string | null }
  | { name: 'admin-compliance' }
  | { name: 'admin-checklist' };

interface Entry {
  route: Route;
  scroll: number;
}

interface Navigation {
  route: Route;
  depth: number;
  push(route: Route): void;
  replace(route: Route): void;
  back(): void;
  reset(route: Route): void;
}

const NavContext = createContext<Navigation | null>(null);

export function NavProvider({ initial, children }: { initial: Route; children: ReactNode }) {
  const [stack, setStack] = useState<Entry[]>([{ route: initial, scroll: 0 }]);
  const pendingScroll = useRef<number | null>(null);

  const push = useCallback((route: Route) => {
    setStack((current) => {
      // Повторное нажатие той же кнопки не кладёт тот же экран в стек второй раз
      if (JSON.stringify(current[current.length - 1].route) === JSON.stringify(route)) return current;
      const updated = current.slice();
      updated[updated.length - 1] = { ...updated[updated.length - 1], scroll: window.scrollY };
      return [...updated, { route, scroll: 0 }];
    });
    pendingScroll.current = 0;
  }, []);

  const replace = useCallback((route: Route) => {
    setStack((current) => [...current.slice(0, -1), { route, scroll: 0 }]);
    pendingScroll.current = 0;
  }, []);

  const back = useCallback(() => {
    setStack((current) => {
      if (current.length <= 1) return current;
      const previous = current.slice(0, -1);
      pendingScroll.current = previous[previous.length - 1].scroll;
      return previous;
    });
  }, []);

  const reset = useCallback((route: Route) => {
    setStack([{ route, scroll: 0 }]);
    pendingScroll.current = 0;
  }, []);

  // Прокрутку восстанавливаем после отрисовки нового экрана
  useEffect(() => {
    if (pendingScroll.current === null) return;
    const target = pendingScroll.current;
    pendingScroll.current = null;
    requestAnimationFrame(() => window.scrollTo({ top: target, behavior: 'instant' as ScrollBehavior }));
  }, [stack]);

  // Кнопка «Назад» Telegram
  const depth = stack.length;
  useEffect(() => {
    const app = webApp();
    if (!app || !insideTelegram() || !app.isVersionAtLeast('6.1')) return;
    if (depth > 1) app.BackButton.show();
    else app.BackButton.hide();
    app.BackButton.onClick(back);
    return () => {
      app.BackButton.offClick(back);
    };
  }, [depth, back]);

  const value = useMemo<Navigation>(() => ({ route: stack[stack.length - 1].route, depth, push, replace, back, reset }), [stack, depth, push, replace, back, reset]);
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export function useNav(): Navigation {
  const value = useContext(NavContext);
  if (!value) throw new Error('useNav вне NavProvider');
  return value;
}
