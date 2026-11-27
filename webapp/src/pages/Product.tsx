// Карточка товара: предупреждение, фото, варианты, количество, факты о товаре, описание; «В корзину» — главная кнопка
import { useEffect, useRef, useState } from 'react';
import { HealthWarning, Loading, TopBar } from '../components/common';
import { MainButton } from '../components/MainButton';
import { QuantityStepper } from '../components/QuantityStepper';
import { decimal, money } from '../format';
import { useI18n } from '../i18n';
import { useNav } from '../nav';
import { useCart } from '../state/cart';
import { useSession } from '../state/session';
import { haptic } from '../telegram/webapp';

export function ProductPage({ id }: { id: string }) {
  const { shop, catalog } = useSession();
  const { cart, add, busy } = useCart();
  const { t } = useI18n();
  const { back } = useNav();
  const product = catalog?.products.find((item) => item.id === id) ?? null;
  const [variantId, setVariantId] = useState(product?.variants[0]?.id ?? '');
  const [quantity, setQuantity] = useState(1);
  const [toast, setToast] = useState('');
  const adding = useRef(false);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 1800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!catalog) return <Loading />;
  if (!product) {
    return (
      <main className="page">
        <TopBar />
        <div className="state-block">
          <p>{t('product.notFound')}</p>
          <button type="button" className="secondary-button" onClick={back}>{t('common.back')}</button>
        </div>
      </main>
    );
  }

  const variant = product.variants.find((item) => item.id === variantId) ?? product.variants[0];
  const inCart = cart?.lines.filter((line) => line.productId === product.id).reduce((sum, line) => sum + line.quantity, 0) ?? 0;
  const facts = product.facts;
  const liquid = facts?.type === 'e-liquid' || facts?.type === 'prefilled';

  async function addToCart() {
    // Второе нажатие, пока первое ещё в пути, не добавляет товар повторно
    if (adding.current) return;
    adding.current = true;
    try {
      const result = await add(product!.id, variant.id, quantity);
      if (result) {
        haptic.success();
        setToast(t('product.added'));
        setQuantity(1);
      } else haptic.error();
    } finally {
      adding.current = false;
    }
  }

  return (
    <main className="page product">
      <TopBar />
      {product.warning ? <HealthWarning text={product.warning} attribution={shop.regulated?.warningAttribution} /> : null}
      <div className="product-photo">
        {product.photo ? <img src={product.photo} alt={product.title} decoding="async" /> : null}
      </div>
      <div className="product-head">
        {product.brand ? <p className="eyebrow">{product.brand}</p> : null}
        <h1>{product.title}</h1>
        <p className="product-price">{product.available ? money(variant.price, shop.currency) : t('common.outOfStock')}</p>
        {inCart ? <p className="hint">{t('product.inCart', { count: inCart })}</p> : null}
      </div>

      {product.variants.length > 1 ? (
        <fieldset className="options">
          <legend>{t('product.option')}</legend>
          <div className="segmented">
            {product.variants.map((item) => (
              <button key={item.id} type="button" className={`segment${item.id === variant.id ? ' active' : ''}`} aria-pressed={item.id === variant.id} onClick={() => { setVariantId(item.id); haptic.select(); }}>
                {item.title}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      {product.available ? (
        <div className="quantity-row">
          <span>{t('product.quantity')}</span>
          <QuantityStepper value={quantity} onChange={setQuantity} />
        </div>
      ) : null}

      {facts ? (
        <section className="facts-section">
          <h2 className="section-title">{t('product.facts')}</h2>
          <dl className="facts">
            <div><dt>{t('product.type')}</dt><dd>{t(`type.${facts.type}`)}</dd></div>
            {liquid ? (
              <>
                <div><dt>{t('product.nicotine')}</dt><dd>{decimal(variant.nicotineMgPerMl ?? facts.nicotineMgPerMl)} mg/mL</dd></div>
                <div><dt>{t('product.volume')}</dt><dd>{decimal(facts.volumeMl)} mL</dd></div>
                <div><dt>{t('product.flavour')}</dt><dd>{t(`flavour.${facts.flavourClass}`)}</dd></div>
                <div><dt>{t('product.stamp')}</dt><dd>{facts.exciseStamp === 'CA-ON' ? t('stamp.CA-ON') : facts.exciseStamp === 'CA' ? t('stamp.CA') : facts.exciseStamp}</dd></div>
              </>
            ) : null}
            {facts.type === 'device' || facts.hasLithiumBattery ? <div><dt>{t('product.battery')}</dt><dd>{facts.hasLithiumBattery ? t('common.yes') : t('common.no')}</dd></div> : null}
          </dl>
        </section>
      ) : null}

      {product.description ? <p className="product-description">{product.description}</p> : null}

      {toast ? <div className="toast" role="status">{toast}</div> : null}

      {product.available ? (
        <MainButton text={t('product.addToCart', { total: money(variant.price * quantity, shop.currency) })} onClick={() => void addToCart()} progress={busy} />
      ) : null}
    </main>
  );
}
