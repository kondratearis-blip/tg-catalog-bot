// Сводка владельца: цифры, предупреждения, переходы в разделы, заказы в работе
import { useState } from 'react';
import { ErrorBlock, Icon, Loading, TopBar } from '../../components/common';
import { dateTime, money } from '../../format';
import { useNav } from '../../nav';
import { useSession } from '../../state/session';
import { useAdminText, type AdminKey } from './text';
import type { AdminOrder, Summary } from './types';
import { useAdminData } from './useAdminData';

export function Dashboard() {
  const { shop } = useSession();
  const { a, locale } = useAdminText();
  const { push } = useNav();
  const [filter, setFilter] = useState<'active' | 'all'>('active');
  const summary = useAdminData<Summary>('/admin/summary');
  const orders = useAdminData<{ ok: true; orders: AdminOrder[] }>(`/admin/orders?status=${filter}`);

  if (summary.error) return <ErrorBlock error={summary.error} onRetry={() => void summary.reload()} />;
  if (!summary.data) return <Loading />;
  const data = summary.data;
  const checkoutOn = Boolean(data.flags?.checkout && data.flags?.delivery && data.checklist.complete);

  return (
    <main className="page admin">
      <TopBar title={a('title')} />
      <div className="stat-grid">
        <div className="stat"><span>{a('today')}</span><strong>{data.stats.today.count}</strong><small>{money(data.stats.today.total, shop.currency)}</small></div>
        <div className="stat"><span>{a('week')}</span><strong>{data.stats.week.count}</strong><small>{money(data.stats.week.total, shop.currency)}</small></div>
        <div className="stat"><span>{a('active')}</span><strong>{data.stats.active}</strong></div>
      </div>

      {!data.botConnected ? <div className="callout warning"><p>{a('botMissing')}</p></div> : null}
      {data.regulated && !data.storageReady ? <div className="callout warning"><p>{a('storageMissing')}</p></div> : null}
      {data.regulated ? <div className={`callout${checkoutOn ? ' success' : ''}`}><p>{checkoutOn ? a('checkoutOn') : a('checkoutOff')}</p></div> : null}

      <nav className="section-body menu">
        {data.regulated ? (
          <button type="button" className="row-button" onClick={() => push({ name: 'admin-checks' })}>
            <Icon name="id" /><span>{a('checks')}</span><em className={data.pendingAgeChecks ? 'count hot' : 'count'}>{data.pendingAgeChecks}</em>
          </button>
        ) : null}
        <button type="button" className="row-button" onClick={() => push({ name: 'admin-catalog' })}>
          <Icon name="orders" /><span>{a('catalog')}<small>{a('catalogInfo', { count: data.products, hidden: data.hiddenProducts })}</small></span>
        </button>
        {data.regulated ? (
          <>
            <button type="button" className="row-button" onClick={() => push({ name: 'admin-checklist' })}>
              <Icon name="check" /><span>{a('checklist')}<small>{a('checklistInfo', { done: data.checklist.total - data.checklist.missing, total: data.checklist.total })}</small></span>
            </button>
            <button type="button" className="row-button" onClick={() => push({ name: 'admin-compliance' })}>
              <Icon name="admin" /><span>{a('compliance')}</span>
            </button>
          </>
        ) : null}
      </nav>

      <div className="list-head">
        <h2 className="section-title">{a('orders')}</h2>
        <div className="segmented small">
          <button type="button" className={`segment${filter === 'active' ? ' active' : ''}`} onClick={() => setFilter('active')}>{a('filterActive')}</button>
          <button type="button" className={`segment${filter === 'all' ? ' active' : ''}`} onClick={() => setFilter('all')}>{a('filterAll')}</button>
        </div>
      </div>
      {orders.error ? <ErrorBlock error={orders.error} onRetry={() => void orders.reload()} /> : null}
      {orders.data && !orders.data.orders.length ? <p className="empty">{a('noOrders')}</p> : null}
      <ul className="order-list">
        {orders.data?.orders.map((order) => (
          <li key={order.number}>
            <button type="button" className="order-card" onClick={() => push({ name: 'admin-order', number: order.number })}>
              <span className="order-card-head">
                <strong>#{order.number}</strong>
                <span className={`status status-${order.status}`}>{a(`status_${order.status}` as AdminKey)}</span>
              </span>
              <span className="order-card-meta">{dateTime(order.createdAt, locale)} · {money(order.total, order.currency || shop.currency)} · {order.name || order.telegramName || '—'}</span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
