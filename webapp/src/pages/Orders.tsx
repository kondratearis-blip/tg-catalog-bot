// Мои заказы: статус, состав, сумма; «Повторить» кладёт те же товары в корзину
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import type { Order } from '../api/types';
import { ErrorBlock, Loading, TopBar } from '../components/common';
import { dateTime, money } from '../format';
import { useI18n } from '../i18n';
import { useNav } from '../nav';
import { useCart } from '../state/cart';
import { useSession } from '../state/session';
import { haptic } from '../telegram/webapp';

export function Orders() {
  const { shop } = useSession();
  const { add } = useCart();
  const { t, locale } = useI18n();
  const { push } = useNav();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setOrders((await api.get<{ ok: true; orders: Order[] }>('/orders')).orders);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught : new ApiError(0, 'unknown'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function reorder(order: Order) {
    for (const item of order.items) await add(item.productId, item.variantId, item.quantity);
    haptic.success();
    push({ name: 'cart' });
  }

  if (error) return <ErrorBlock error={error} onRetry={() => void load()} />;
  if (!orders) return <Loading />;

  return (
    <main className="page orders">
      <TopBar title={t('orders.title')} />
      {!orders.length ? <p className="empty">{t('orders.empty')}</p> : null}
      <ul className="order-list">
        {orders.map((order) => (
          <li key={order.number} className="order-card">
            <div className="order-card-head">
              <strong>#{order.number}</strong>
              <span className={`status status-${order.status}`}>{t(`status.${order.status}`)}</span>
            </div>
            <p className="order-card-meta">{dateTime(order.createdAt, locale)} · {money(order.total, order.currency || shop.currency)}</p>
            <p className="order-card-items">{order.items.map((item) => `${item.title}${item.variantTitle ? ` (${item.variantTitle})` : ''} × ${item.quantity}`).join(', ')}</p>
            {order.status === 'done' || order.status === 'cancelled' ? (
              <button type="button" className="link-button" onClick={() => void reorder(order)}>{t('orders.reorder')}</button>
            ) : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
