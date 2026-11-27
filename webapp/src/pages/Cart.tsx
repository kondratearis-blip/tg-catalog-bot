// Корзина: позиции с «− +», сумма, минимальный заказ; «Оформить» — главная кнопка
import { useEffect } from 'react';
import { ErrorBlock, Loading, TopBar } from '../components/common';
import { MainButton } from '../components/MainButton';
import { QuantityStepper } from '../components/QuantityStepper';
import { money } from '../format';
import { useI18n } from '../i18n';
import { useNav } from '../nav';
import { useCart } from '../state/cart';
import { useSession } from '../state/session';
import { confirmDialog } from '../telegram/webapp';

export function CartPage() {
  const { shop } = useSession();
  const { cart, error, reload, setQuantity, clear, busy } = useCart();
  const { t } = useI18n();
  const { push, reset } = useNav();

  useEffect(() => {
    void reload();
  }, [reload]);

  if (!cart && error) return <ErrorBlock error={error} onRetry={() => void reload()} />;
  if (!cart) return <Loading />;

  if (!cart.lines.length) {
    return (
      <main className="page">
        <TopBar title={t('cart.title')} />
        <div className="state-block">
          <p>{t('cart.empty')}</p>
          <button type="button" className="secondary-button" onClick={() => reset({ name: 'home' })}>{t('cart.emptyAction')}</button>
        </div>
      </main>
    );
  }

  const enough = cart.count > 0 && cart.itemsTotal >= cart.minOrder;

  return (
    <main className="page cart">
      <TopBar title={t('cart.title')} right={
        <button type="button" className="link-button" onClick={async () => { if (await confirmDialog(t('cart.clearConfirm'))) void clear(); }}>{t('cart.clear')}</button>
      } />
      <ul className="cart-lines">
        {cart.lines.map((line) => (
          <li key={`${line.productId}:${line.variantId}`} className={`cart-line${line.available ? '' : ' unavailable'}`}>
            <button type="button" className="cart-line-photo" onClick={() => push({ name: 'product', id: line.productId })} aria-label={line.title}>
              {line.photo ? <img src={line.photo} alt="" loading="lazy" /> : null}
            </button>
            <div className="cart-line-body">
              <p className="cart-line-title">{line.title}</p>
              {line.variantTitle ? <p className="cart-line-variant">{line.variantTitle}</p> : null}
              {line.available ? <p className="cart-line-price">{money(line.sum, shop.currency)}</p> : <p className="cart-line-variant">{t('common.outOfStock')}</p>}
            </div>
            <QuantityStepper small value={line.quantity} min={0} onChange={(next) => void setQuantity(line.productId, line.variantId, next)} />
          </li>
        ))}
      </ul>
      <div className="totals">
        <div><span>{t('cart.subtotal')}</span><strong>{money(cart.itemsTotal, shop.currency)}</strong></div>
      </div>
      {cart.unavailableCount ? <p className="hint">{t('cart.unavailable')}</p> : null}
      {cart.count && !enough ? <p className="hint">{t('cart.minOrder', { amount: money(cart.minOrder, shop.currency) })}</p> : null}
      {enough ? <MainButton text={t('cart.checkout', { total: money(cart.itemsTotal, shop.currency) })} onClick={() => push({ name: 'checkout' })} progress={busy} /> : null}
    </main>
  );
}
