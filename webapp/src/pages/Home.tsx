// Главная: шапка магазина, предупреждение, поиск, разделы и сетка товаров; внизу — кнопка корзины
import { useDeferredValue, useMemo, useState } from 'react';
import type { Product } from '../api/types';
import { ErrorBlock, HealthWarning, Icon, Loading } from '../components/common';
import { MainButton } from '../components/MainButton';
import { ProductCard } from '../components/ProductCard';
import { money } from '../format';
import { useI18n } from '../i18n';
import { useNav } from '../nav';
import { useCart } from '../state/cart';
import { useSession } from '../state/session';
import { haptic } from '../telegram/webapp';

const normalize = (text: string) => text.toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function searchProducts(products: Product[], query: string): Product[] {
  const words = normalize(query).split(' ').filter((word) => word.length >= 2);
  if (!words.length) return products;
  return products
    .map((product) => {
      const title = normalize(`${product.brand} ${product.title}`);
      const haystack = `${title} ${normalize(product.description)}`;
      if (!words.every((word) => haystack.includes(word))) return null;
      return { product, score: words.filter((word) => title.includes(word)).length * 2 + (product.available ? 1 : 0) };
    })
    .filter((item): item is { product: Product; score: number } => item !== null)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.product);
}

export function Home({ initialCategory }: { initialCategory?: string }) {
  const { shop, me, catalog, catalogError, loadCatalog } = useSession();
  const { cart } = useCart();
  const { t } = useI18n();
  const { push } = useNav();
  const [category, setCategory] = useState(initialCategory ?? 'all');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);

  const visible = useMemo(() => {
    if (!catalog) return [];
    const inCategory = category === 'all' ? catalog.products : catalog.products.filter((product) => product.category === category);
    return searchProducts(inCategory, deferredQuery);
  }, [catalog, category, deferredQuery]);

  const provinceName = shop.regulated?.provinces.find((item) => item.code === me.gate.province)?.name ?? '';

  return (
    <main className="page home">
      <header className="store-head">
        <div className="store-head-text">
          <h1>{shop.name}</h1>
          {shop.tagline ? <p>{shop.tagline}</p> : null}
        </div>
        <nav className="store-head-actions" aria-label={shop.name}>
          <button type="button" className="icon-button" onClick={() => push({ name: 'orders' })} aria-label={t('home.orders')}><Icon name="orders" /></button>
          <button type="button" className="icon-button" onClick={() => push({ name: 'profile' })} aria-label={t('home.profile')}><Icon name="profile" /></button>
        </nav>
      </header>

      {shop.regulated ? <HealthWarning text={shop.regulated.warning} attribution={shop.regulated.warningAttribution} /> : null}

      <div className="search">
        <Icon name="search" />
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('home.search')} aria-label={t('home.search')} enterKeyHint="search" />
        {query ? <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label={t('common.close')}><Icon name="close" /></button> : null}
      </div>

      {catalogError ? <ErrorBlock error={catalogError} onRetry={() => void loadCatalog()} /> : null}
      {!catalog && !catalogError ? <Loading /> : null}

      {catalog ? (
        <>
          {catalog.categories.length > 1 ? (
            <div className="chips" role="tablist" aria-label={t('home.all')}>
              {[{ id: 'all', title: t('home.all') }, ...catalog.categories].map((item) => (
                <button key={item.id} type="button" role="tab" aria-selected={category === item.id} className={`chip${category === item.id ? ' active' : ''}`} onClick={() => { setCategory(item.id); haptic.select(); }}>
                  {item.title}
                </button>
              ))}
            </div>
          ) : null}

          {visible.length ? (
            <div className="product-grid">
              {visible.map((product) => (
                <ProductCard key={product.id} product={product} currency={shop.currency} onOpen={() => push({ name: 'product', id: product.id })} />
              ))}
            </div>
          ) : (
            <p className="empty">{deferredQuery ? t('home.noResults', { query: deferredQuery }) : t('home.empty')}</p>
          )}
        </>
      ) : null}

      <footer className="store-foot">
        {me.gate.minAge && provinceName ? <p>{t('home.adults', { age: me.gate.minAge, province: provinceName })}</p> : null}
        {shop.regulated?.sellerLegalName ? <p>{t('home.seller', { name: shop.regulated.sellerLegalName })}</p> : null}
        {shop.regulated?.supportEmail ? <p><a href={`mailto:${shop.regulated.supportEmail}`}>{shop.regulated.supportEmail}</a></p> : null}
        <p><button type="button" className="link-button" onClick={() => push({ name: 'privacy' })}>{t('home.privacy')}</button></p>
      </footer>

      {cart && cart.count > 0 ? (
        <MainButton text={t('home.viewCart', { count: cart.count, total: money(cart.itemsTotal, shop.currency) })} onClick={() => push({ name: 'cart' })} />
      ) : null}
    </main>
  );
}
