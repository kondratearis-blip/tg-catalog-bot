// Оформление: доставка → оплата → получатель → сводка с налогами → «Оформить».
// Перед первым заказом в режиме регулируемых товаров — проверка документа.
import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api/client';
import type { Order, Quote } from '../api/types';
import { Icon, Loading, TopBar } from '../components/common';
import { MainButton } from '../components/MainButton';
import { money } from '../format';
import { useI18n } from '../i18n';
import { useNav } from '../nav';
import { useCart } from '../state/cart';
import { useSession } from '../state/session';
import { haptic } from '../telegram/webapp';

type Field = 'name' | 'phone' | 'address' | 'city' | 'postalCode' | 'province' | 'deliveryId' | 'paymentId';
type FormState = { name: string; phone: string; address: string; city: string; postalCode: string; comment: string };

// Черновик оформления живёт в памяти приложения: переход на проверку документа и назад его не стирает.
// Не сохраняется на устройстве; очищается после заказа
let draft: { deliveryId: string; paymentId: string; form: FormState } | null = null;

export function resetCheckoutDraft() {
  draft = null;
}

export function Checkout() {
  const { shop, me, refreshMe } = useSession();
  const { cart, reload } = useCart();
  const { t } = useI18n();
  const { push, replace } = useNav();
  const regulated = Boolean(shop.regulated);

  const [deliveryId, setDeliveryId] = useState(() => (draft && shop.delivery.some((item) => item.id === draft!.deliveryId) ? draft.deliveryId : shop.delivery[0]?.id ?? ''));
  const [paymentId, setPaymentId] = useState(() => (draft && shop.payment.some((item) => item.id === draft!.paymentId) ? draft.paymentId : shop.payment[0]?.id ?? ''));
  const [form, setForm] = useState<FormState>(() => draft?.form ?? {
    name: me.contacts.name,
    phone: me.contacts.phone,
    address: me.contacts.address,
    city: me.contacts.city,
    postalCode: me.contacts.postalCode,
    comment: '',
  });

  useEffect(() => {
    draft = { deliveryId, paymentId, form };
  }, [deliveryId, paymentId, form]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [disabled, setDisabled] = useState(!shop.checkoutEnabled);

  const delivery = shop.delivery.find((item) => item.id === deliveryId);
  const provinceName = shop.regulated?.provinces.find((item) => item.code === me.gate.province)?.name ?? me.gate.province ?? '';

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  useEffect(() => {
    let cancelled = false;
    api.post<Quote>('/checkout/quote', { deliveryId })
      .then((result) => { if (!cancelled) setQuote(result); })
      .catch(() => { if (!cancelled) setQuote(null); });
    return () => { cancelled = true; };
  }, [deliveryId, cart?.itemsTotal]);

  const ageBlocked = regulated && (me.ageStatus === 'unverified' || me.ageStatus === 'rejected');
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => {
    setForm((current) => ({ ...current, [key]: event.target.value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const fieldMessages: Record<Field, string> = useMemo(() => ({
    name: t('checkout.badName'),
    phone: t('checkout.badPhone'),
    address: t('checkout.badAddress'),
    city: t('checkout.badCity'),
    postalCode: t('checkout.badPostal'),
    province: t('checkout.outOfArea', { province: provinceName }),
    deliveryId: t('checkout.invalid'),
    paymentId: t('checkout.invalid'),
  }), [t, provinceName]);

  async function submit() {
    if (ageBlocked) {
      push({ name: 'verify', returnTo: 'checkout' });
      return;
    }
    if (!quote) return;
    setBusy(true);
    setNotice('');
    try {
      const result = await api.post<{ ok: true; order: Order; awaitingAgeCheck: boolean }>('/orders', {
        ...form,
        province: me.gate.province,
        deliveryId,
        paymentId,
        signature: quote.signature,
      });
      haptic.success();
      draft = null;
      await reload();
      replace({ name: 'placed', number: result.order.number, awaitingAge: result.awaitingAgeCheck });
    } catch (caught) {
      haptic.error();
      if (!(caught instanceof ApiError)) return setNotice(t('common.errorServer'));
      if (caught.code === 'invalid' && caught.details && typeof caught.details === 'object') {
        const details = caught.details as Partial<Record<Field, string>>;
        const next: Partial<Record<Field, string>> = {};
        for (const key of Object.keys(details) as Field[]) {
          next[key] = details[key] === 'province-mismatch' ? t('checkout.outOfArea', { province: provinceName }) : fieldMessages[key];
        }
        setErrors(next);
        setNotice(t('checkout.invalid'));
      } else if (caught.code === 'changed') {
        setQuote({ ok: true, ...(caught.details as Omit<Quote, 'ok'>) });
        await reload();
        setNotice(t('checkout.changed'));
      } else if (caught.code === 'age-verification-required' || caught.code === 'age-rejected') {
        await refreshMe();
        push({ name: 'verify', returnTo: 'checkout' });
      } else if (caught.code === 'checkout-disabled') {
        setDisabled(true);
      } else if (caught.code === 'order-limit') {
        setNotice(t('checkout.limit'));
      } else if (caught.code === 'cart-empty' || caught.code === 'min-order') {
        await reload();
        setNotice(t('checkout.changed'));
      } else {
        setNotice(caught.status === 0 ? t('common.errorNetwork') : t('common.errorServer'));
      }
    } finally {
      setBusy(false);
    }
  }

  if (disabled) {
    return (
      <main className="page">
        <TopBar title={t('checkout.title')} />
        <div className="state-block">
          <h2>{t('checkout.disabledTitle')}</h2>
          <p>{t('checkout.disabledText')}</p>
        </div>
      </main>
    );
  }
  if (!cart) return <Loading />;

  return (
    <main className="page checkout">
      <TopBar title={t('checkout.title')} />

      {regulated && me.ageStatus === 'unverified' ? (
        <div className="callout">
          <p>{t('checkout.idFirst')}</p>
          <button type="button" className="secondary-button" onClick={() => push({ name: 'verify', returnTo: 'checkout' })}>{t('checkout.verifyNow')}</button>
        </div>
      ) : null}
      {regulated && me.ageStatus === 'rejected' ? (
        <div className="callout warning">
          <p>{t('checkout.idRejected')}</p>
          <button type="button" className="secondary-button" onClick={() => push({ name: 'verify', returnTo: 'checkout' })}>{t('checkout.verifyNow')}</button>
        </div>
      ) : null}
      {regulated && me.ageStatus === 'pending' ? <div className="callout"><p>{t('checkout.idPending')}</p></div> : null}

      <fieldset className="choice-group">
        <legend className="section-title">{t('checkout.delivery')}</legend>
        {shop.delivery.map((option) => {
          const free = option.price === 0 || (option.freeFrom > 0 && cart.itemsTotal >= option.freeFrom);
          return (
            <label key={option.id} className={`choice${deliveryId === option.id ? ' active' : ''}`}>
              <input type="radio" name="delivery" value={option.id} checked={deliveryId === option.id} onChange={() => { setDeliveryId(option.id); haptic.select(); }} />
              <span className="choice-body">
                <span className="choice-title">{option.title}</span>
                {option.note ? <span className="choice-note">{option.note}</span> : null}
              </span>
              <span className="choice-price">
                {free ? t('checkout.free') : money(option.price, shop.currency)}
                {!free && option.freeFrom ? <small>{t('checkout.freeFrom', { amount: money(option.freeFrom, shop.currency) })}</small> : null}
              </span>
            </label>
          );
        })}
        {errors.deliveryId ? <p className="field-error">{errors.deliveryId}</p> : null}
      </fieldset>

      <fieldset className="choice-group">
        <legend className="section-title">{t('checkout.payment')}</legend>
        {shop.payment.map((option) => (
          <label key={option.id} className={`choice${paymentId === option.id ? ' active' : ''}`}>
            <input type="radio" name="payment" value={option.id} checked={paymentId === option.id} onChange={() => { setPaymentId(option.id); haptic.select(); }} />
            <span className="choice-body"><span className="choice-title">{option.title}</span></span>
          </label>
        ))}
        <p className="hint">{t('checkout.paymentLater')}</p>
      </fieldset>

      <fieldset className="form choice-group">
        <legend className="section-title">{t('checkout.contacts')}</legend>
        <TextField label={t('checkout.name')} value={form.name} onChange={set('name')} error={errors.name} autoComplete="name" />
        <TextField label={t('checkout.phone')} value={form.phone} onChange={set('phone')} error={errors.phone} type="tel" autoComplete="tel" inputMode="tel" />
        {delivery?.needsAddress ? (
          <>
            <TextField label={t('checkout.address')} value={form.address} onChange={set('address')} error={errors.address} autoComplete="street-address" />
            <div className="field-row">
              <TextField label={t('checkout.city')} value={form.city} onChange={set('city')} error={errors.city} autoComplete="address-level2" />
              <TextField label={t('checkout.postalCode')} value={form.postalCode} onChange={set('postalCode')} error={errors.postalCode} autoComplete="postal-code" upper />
            </div>
            {regulated ? (
              <label className="field">
                <span className="field-label">{t('checkout.province')}</span>
                <input value={provinceName} readOnly aria-readonly="true" />
                {errors.province ? <span className="field-error">{errors.province}</span> : null}
              </label>
            ) : null}
          </>
        ) : null}
        <label className="field">
          <span className="field-label">{t('checkout.comment')}</span>
          <textarea value={form.comment} onChange={set('comment')} placeholder={t('checkout.commentPlaceholder')} maxLength={300} rows={2} />
        </label>
      </fieldset>

      <section className="summary">
        <h2 className="section-title">{t('checkout.summary')}</h2>
        <ul className="summary-items">
          {cart.lines.filter((line) => line.available).map((line) => (
            <li key={`${line.productId}:${line.variantId}`}>
              <span>{line.title}{line.variantTitle ? `, ${line.variantTitle}` : ''} × {line.quantity}</span>
              <span>{money(line.sum, shop.currency)}</span>
            </li>
          ))}
        </ul>
        <div className="totals">
          <div><span>{t('checkout.subtotal')}</span><span>{money(cart.itemsTotal, shop.currency)}</span></div>
          <div><span>{t('checkout.deliveryCost')}</span><span>{quote ? (quote.deliveryPrice ? money(quote.deliveryPrice, shop.currency) : t('checkout.free')) : '…'}</span></div>
          {quote?.taxLines.map((tax) => <div key={tax.code}><span>{tax.label}</span><span>{money(tax.amount, shop.currency)}</span></div>)}
          <div className="grand"><span>{t('checkout.total')}</span><strong>{quote ? money(quote.total, shop.currency) : '…'}</strong></div>
        </div>
      </section>

      {regulated && me.gate.minAge ? <div className="callout with-icon age-notice"><Icon name="id" /><p>{t('checkout.ageNotice', { age: me.gate.minAge })}</p></div> : null}
      {notice ? <p className="field-error notice" role="alert">{notice}</p> : null}

      <MainButton
        text={ageBlocked ? t('checkout.verifyNow') : busy ? t('checkout.placing') : t('checkout.confirm', { total: quote ? money(quote.total, shop.currency) : '…' })}
        onClick={() => void submit()}
        disabled={!ageBlocked && !quote}
        progress={busy}
      />
    </main>
  );
}

function TextField({ label, value, onChange, error, type = 'text', autoComplete, inputMode, upper = false }: {
  label: string;
  value: string;
  onChange(event: { target: { value: string } }): void;
  error?: string;
  type?: string;
  autoComplete?: string;
  inputMode?: 'tel' | 'text';
  upper?: boolean;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input type={type} value={value} onChange={onChange} autoComplete={autoComplete} inputMode={inputMode} aria-invalid={Boolean(error)} style={upper ? { textTransform: 'uppercase' } : undefined} />
      {error ? <span className="field-error">{error}</span> : null}
    </label>
  );
}
