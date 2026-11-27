// Каталог владельца: разделы и товары, что скрыто правилами провинции и почему, наличие одним нажатием
import { useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ErrorBlock, Loading, TopBar } from '../../components/common';
import { money } from '../../format';
import { useNav } from '../../nav';
import { haptic } from '../../telegram/webapp';
import { useAdminText, type AdminKey } from './text';
import type { AdminCatalog, RawCatalog } from './types';
import { useAdminData } from './useAdminData';

export function slug(text: string, max: number, fallback: string): string {
  const value = text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
  return value || fallback;
}

export function useCatalogSave(reload: () => Promise<void>) {
  const { a } = useAdminText();
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  async function save(catalog: RawCatalog, version: string) {
    setBusy(true);
    setErrors([]);
    try {
      await api.post('/admin/catalog', { catalog, version });
      haptic.success();
      await reload();
      return true;
    } catch (caught) {
      haptic.error();
      if (caught instanceof ApiError && caught.code === 'invalid' && Array.isArray(caught.details)) setErrors(caught.details as string[]);
      else if (caught instanceof ApiError && caught.code === 'conflict') setErrors([a('conflict')]);
      else setErrors([caught instanceof Error ? caught.message : 'error']);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { save, errors, busy };
}

export function CatalogAdmin() {
  const { a } = useAdminText();
  const { push } = useNav();
  const { data, error, reload } = useAdminData<AdminCatalog>('/admin/catalog');
  const { save, errors, busy } = useCatalogSave(reload);
  const [newCategory, setNewCategory] = useState('');

  if (error) return <ErrorBlock error={error} onRetry={() => void reload()} />;
  if (!data) return <Loading />;
  const { catalog, version, review } = data;

  async function toggle(productId: string) {
    const next = structuredClone(catalog);
    const product = next.products.find((item) => item.id === productId);
    if (!product) return;
    product.available = !product.available;
    await save(next, version);
  }

  async function addCategory() {
    const title = newCategory.trim();
    if (!title) return;
    const next = structuredClone(catalog);
    let id = slug(title, 24, `section-${next.categories.length + 1}`);
    while (next.categories.some((item) => item.id === id)) id = `${id.slice(0, 20)}-${Math.floor(Math.random() * 90 + 10)}`;
    next.categories.push({ id, title, emoji: '', photo: '', description: '' });
    if (await save(next, version)) setNewCategory('');
  }

  return (
    <main className="page admin">
      <TopBar title={a('catalog')} />
      {errors.length ? <div className="callout warning"><strong>{a('problems')}</strong><ul>{errors.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
      {data.errors.length ? <div className="callout warning"><ul>{data.errors.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}

      {catalog.categories.map((category) => {
        const products = catalog.products.filter((product) => product.category === category.id);
        return (
          <section key={category.id} className="section">
            <h2 className="section-title">{category.title}</h2>
            <ul className="admin-products">
              {products.map((product) => {
                const info = review[product.id];
                const prices = product.variants.map((variant) => variant.price);
                return (
                  <li key={product.id} className="admin-product">
                    <button type="button" className="admin-product-main" onClick={() => push({ name: 'admin-product', id: product.id })}>
                      <span className="admin-product-photo">{product.photo ? <img src={/^https:/.test(product.photo) ? product.photo : `/app/${product.photo}`} alt="" loading="lazy" /> : null}</span>
                      <span className="admin-product-text">
                        <strong>{product.title}</strong>
                        <small>{prices.length ? money(Math.min(...prices), data.currency) : '—'}{product.available ? '' : ` · ${a('outOfStock')}`}</small>
                        {info?.hiddenReason ? <small className="warn">{a('hiddenReason')}: {a(`reason_${info.hiddenReason}` as AdminKey)}</small> : null}
                        {info?.problems.length ? <small className="warn">{info.problems[0]}</small> : null}
                      </span>
                    </button>
                    <label className="switch" aria-label={a('fieldAvailable')}>
                      <input type="checkbox" checked={product.available} disabled={busy} onChange={() => void toggle(product.id)} />
                      <span />
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <section className="section">
        <div className="field-row">
          <label className="field">
            <span className="field-label">{a('categoryTitle')}</span>
            <input value={newCategory} onChange={(event) => setNewCategory(event.target.value)} maxLength={40} />
          </label>
          <button type="button" className="secondary-button align-end" onClick={() => void addCategory()} disabled={busy || !newCategory.trim()}>{a('addCategory')}</button>
        </div>
      </section>

      <button type="button" className="secondary-button primary wide" onClick={() => push({ name: 'admin-product', id: null })}>{a('addProduct')}</button>
    </main>
  );
}
