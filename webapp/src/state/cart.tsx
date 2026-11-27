// Корзина: источник правды — сервер (та же корзина, что в чат-боте). Изменения отправляются по очереди,
// количество меняется на экране сразу (оптимистично), а ответ сервера применяется только от последнего запроса —
// так быстрые нажатия «+» не теряются и устаревший ответ не перетирает свежий.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from '../api/client';
import type { Cart } from '../api/types';
import { useSession } from './session';

interface CartValue {
  cart: Cart | null;
  busy: boolean;
  error: ApiError | null;
  add(productId: string, variantId: string, quantity: number): Promise<Cart | null>;
  setQuantity(productId: string, variantId: string, quantity: number): Promise<Cart | null>;
  clear(): Promise<Cart | null>;
  reload(): Promise<void>;
}

const CartContext = createContext<CartValue | null>(null);

// Оптимистичное изменение количества позиции; 0 — позиция исчезает
export function withQuantity(cart: Cart, productId: string, variantId: string, quantity: number): Cart {
  const lines = cart.lines
    .map((line) => (line.productId === productId && line.variantId === variantId ? { ...line, quantity, sum: line.price * quantity } : line))
    .filter((line) => line.quantity > 0);
  const sellable = lines.filter((line) => line.available);
  return {
    ...cart,
    lines,
    count: sellable.reduce((sum, line) => sum + line.quantity, 0),
    itemsTotal: sellable.reduce((sum, line) => sum + line.sum, 0),
  };
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const [cart, setCart] = useState<Cart | null>(null);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<ApiError | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const sequence = useRef(0);

  const enqueue = useCallback((action: () => Promise<Cart>, optimistic?: (current: Cart) => Cart) => {
    if (optimistic) setCart((current) => (current ? optimistic(current) : current));
    const ticket = ++sequence.current;
    setPending((count) => count + 1);
    const run = queue.current.then(async () => {
      try {
        const fresh = await action();
        if (ticket === sequence.current) {
          setCart(fresh);
          setError(null);
        }
        return fresh;
      } catch (caught) {
        setError(caught instanceof ApiError ? caught : new ApiError(0, 'unknown'));
        // Оптимистичное изменение не прошло — показываем то, что на сервере
        if (ticket === sequence.current) {
          try {
            setCart(await api.get<Cart>('/cart'));
          } catch {
            // нет связи — оставляем как есть, ошибка уже показана
          }
        }
        return null;
      } finally {
        setPending((count) => count - 1);
      }
    });
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  const reload = useCallback(async () => {
    await enqueue(() => api.get<Cart>('/cart'));
  }, [enqueue]);

  useEffect(() => {
    if (me.gate.confirmed) void reload();
  }, [me.gate.confirmed, reload]);

  const value: CartValue = {
    cart,
    busy: pending > 0,
    error,
    add: (productId, variantId, quantity) => enqueue(() => api.post<Cart>('/cart/add', { productId, variantId, quantity })),
    setQuantity: (productId, variantId, quantity) => enqueue(
      () => api.post<Cart>('/cart/set', { productId, variantId, quantity }),
      (current) => withQuantity(current, productId, variantId, quantity),
    ),
    clear: () => enqueue(() => api.post<Cart>('/cart/clear'), (current) => ({ ...current, lines: [], count: 0, itemsTotal: 0, unavailableCount: 0 })),
    reload,
  };
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartValue {
  const value = useContext(CartContext);
  if (!value) throw new Error('useCart вне CartProvider');
  return value;
}
