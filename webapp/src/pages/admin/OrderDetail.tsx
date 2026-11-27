// Заказ для владельца: покупатель, адрес, состав, налоги, история; кнопки допустимых статусов
import { useState } from 'react';
import { api, ApiError } from '../../api/client';
import type { OrderStatus } from '../../api/types';
import { ErrorBlock, Icon, Loading, Section, TopBar } from '../../components/common';
import { dateTime, money } from '../../format';
import { useSession } from '../../state/session';
import { confirmDialog, haptic, openLink } from '../../telegram/webapp';
import { useAdminText, type AdminKey } from './text';
import type { AdminOrder } from './types';
import { useAdminData } from './useAdminData';

export function OrderDetail({ number }: { number: number }) {
  const { shop } = useSession();
  const { a, locale } = useAdminText();
  const { data, setData, error, reload } = useAdminData<{ ok: true; order: AdminOrder }>(`/admin/orders/${number}`);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');

  if (error) return <ErrorBlock error={error} onRetry={() => void reload()} />;
  if (!data) return <Loading />;
  const order = data.order;
  const currency = order.currency || shop.currency;
  const statusLabel = (status: OrderStatus) => a(`status_${status}` as AdminKey);

  async function move(status: OrderStatus) {
    if (status === 'cancelled' && !(await confirmDialog(a('confirmCancel', { number })))) return;
    setBusy(status);
    setMessage('');
    try {
      const result = await api.post<{ ok: true; order: AdminOrder }>(`/admin/orders/${number}/status`, { status });
      setData({ ok: true, order: result.order });
      haptic.success();
    } catch (caught) {
      haptic.error();
      setMessage(caught instanceof ApiError ? caught.message : 'error');
      await reload();
    } finally {
      setBusy('');
    }
  }

  const address = [order.address, order.city, order.province, order.postalCode].filter(Boolean).join(', ');

  return (
    <main className="page admin">
      <TopBar title={a('order', { number })} />
      <p className="order-card-meta">{dateTime(order.createdAt, locale)} · <span className={`status status-${order.status}`}>{statusLabel(order.status)}</span>{order.source === 'miniapp' ? ' · Mini App' : ''}</p>

      {order.deliveryAgeCheck ? <div className="callout warning with-icon"><Icon name="id" /><p>{a('handOver', { age: order.minAge ?? 19 })}</p></div> : null}

      <Section title={a('customer')}>
        <p className="row-text"><strong>{order.name || '—'}</strong>{order.username ? ` · @${order.username}` : ''}</p>
        {order.phone ? <p className="row-text"><a href={`tel:${order.phone.replace(/\s+/g, '')}`}>{order.phone}</a></p> : null}
        {address ? <p className="row-text">{address}</p> : null}
        {order.username ? <button type="button" className="link-button" onClick={() => openLink(`https://t.me/${order.username}`)}>Telegram</button> : null}
        {order.ageStatusAtOrder ? <p className="hint row-hint">{a('ageAtOrder', { status: a(`age_${order.ageStatusAtOrder}` as AdminKey) })}</p> : null}
      </Section>

      <Section title={a('items')}>
        <ul className="summary-items">
          {order.items.map((item) => (
            <li key={`${item.productId}:${item.variantId}`}>
              <span>{item.title}{item.variantTitle ? `, ${item.variantTitle}` : ''} × {item.quantity}</span>
              <span>{money(item.sum, currency)}</span>
            </li>
          ))}
        </ul>
        <div className="totals">
          <div><span>{a('subtotal')}</span><span>{money(order.itemsTotal, currency)}</span></div>
          {order.delivery ? <div><span>{order.delivery.title}</span><span>{order.deliveryPrice ? money(order.deliveryPrice, currency) : '0'}</span></div> : null}
          {order.taxLines?.map((tax) => <div key={tax.code}><span>{tax.label}</span><span>{money(tax.amount, currency)}</span></div>)}
          <div className="grand"><span>{a('total')}</span><strong>{money(order.total, currency)}</strong></div>
        </div>
      </Section>

      {order.payment ? <Section title={a('payment')}><p className="row-text">{order.payment.title}</p></Section> : null}
      {order.comment ? <Section title={a('comment')}><p className="row-text">{order.comment}</p></Section> : null}

      <Section title={a('history')}>
        {order.history?.map((entry, index) => <p key={index} className="row-text hint">{dateTime(entry.at, locale)} · {statusLabel(entry.status)}</p>)}
      </Section>

      {message ? <p className="field-error" role="alert">{message}</p> : null}
      {order.next.length ? (
        <div className="button-row">
          {order.next.map((status) => (
            <button key={status} type="button" className={`secondary-button${status === 'cancelled' ? ' danger' : ' primary'}`} disabled={Boolean(busy)} onClick={() => void move(status)}>
              {busy === status ? '…' : a(`next_${status}` as AdminKey)}
            </button>
          ))}
        </div>
      ) : null}
    </main>
  );
}
