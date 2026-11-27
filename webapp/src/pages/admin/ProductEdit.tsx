// Редактор товара: тексты, раздел, фото, наличие, факты для проверки соответствия, варианты с ценами
import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ErrorBlock, Loading, TopBar } from '../../components/common';
import { MainButton } from '../../components/MainButton';
import { useI18n } from '../../i18n';
import { useNav } from '../../nav';
import { slug, useCatalogSave } from './CatalogAdmin';
import { useAdminText } from './text';
import type { AdminCatalog, RawProduct } from './types';
import { useAdminData } from './useAdminData';

const minor: Record<string, number> = { CAD: 2, USD: 2, EUR: 2 };
const liquidTypes = new Set(['e-liquid', 'prefilled']);

export function ProductEdit({ id }: { id: string | null }) {
  const { a } = useAdminText();
  const { t } = useI18n();
  const { back } = useNav();
  const { data, error, reload } = useAdminData<AdminCatalog>('/admin/catalog');
  const { save, errors, busy } = useCatalogSave(reload);
  const [draft, setDraft] = useState<RawProduct | null>(null);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');

  const scale = useMemo(() => 10 ** (minor[data?.currency ?? ''] ?? 0), [data?.currency]);

  useEffect(() => {
    if (!data || draft) return;
    const existing = id ? data.catalog.products.find((product) => product.id === id) : null;
    setDraft(existing ? structuredClone(existing) : {
      id: '',
      category: data.catalog.categories[0]?.id ?? '',
      title: '',
      brand: '',
      description: '',
      photo: '',
      available: true,
      variants: [{ id: '1', title: '1 unit', price: 0 }],
      regulated: data.regulated ? { type: 'e-liquid', nicotineMgPerMl: 0, volumeMl: 30, flavourClass: 'tobacco', exciseStamp: 'CA-ON', hasLithiumBattery: false } : undefined,
    });
  }, [data, draft, id]);

  if (error) return <ErrorBlock error={error} onRetry={() => void reload()} />;
  if (!data || !draft) return <Loading />;
  const product = draft;
  const facts = product.regulated;
  const update = (patch: Partial<RawProduct>) => setDraft({ ...product, ...patch });
  const updateFacts = (patch: Partial<NonNullable<RawProduct['regulated']>>) => setDraft({ ...product, regulated: { ...facts!, ...patch } });
  const updateVariant = (index: number, patch: Partial<RawProduct['variants'][number]>) => {
    const variants = product.variants.slice();
    variants[index] = { ...variants[index], ...patch };
    update({ variants });
  };

  async function uploadPhoto(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setPhotoError('');
    try {
      const result = await api.post<{ ok: true; path: string }>(`/admin/photo?name=${encodeURIComponent(product.title || file.name)}`, file);
      update({ photo: result.path });
    } catch (caught) {
      setPhotoError(caught instanceof ApiError ? caught.message : 'error');
    } finally {
      setUploading(false);
    }
  }

  async function submit() {
    const catalog = structuredClone(data!.catalog);
    const next = structuredClone(product);
    if (!next.id) {
      let candidate = slug(next.title, 24, `p-${Date.now().toString(36)}`);
      while (catalog.products.some((item) => item.id === candidate)) candidate = `${candidate.slice(0, 20)}-${Math.floor(Math.random() * 90 + 10)}`;
      next.id = candidate;
    }
    next.variants = next.variants.map((variant, index) => ({ ...variant, id: variant.id || slug(variant.title, 12, String(index + 1)) }));
    const position = catalog.products.findIndex((item) => item.id === next.id);
    if (position >= 0) catalog.products[position] = next;
    else catalog.products.push(next);
    if (await save(catalog, data!.version)) back();
  }

  const liquid = facts ? liquidTypes.has(facts.type) : false;
  const photoSrc = product.photo ? (/^https:/.test(product.photo) ? product.photo : `/app/${product.photo}`) : '';

  return (
    <main className="page admin">
      <TopBar title={id ? a('editProduct') : a('newProduct')} />
      {errors.length ? <div className="callout warning"><strong>{a('problems')}</strong><ul>{errors.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}

      <div className="form">
        <label className="field"><span className="field-label">{a('fieldTitle')}</span><input value={product.title} maxLength={64} onChange={(event) => update({ title: event.target.value })} /></label>
        <label className="field"><span className="field-label">{a('fieldBrand')}</span><input value={product.brand} maxLength={40} onChange={(event) => update({ brand: event.target.value })} /></label>
        <label className="field">
          <span className="field-label">{a('fieldCategory')}</span>
          <select value={product.category} onChange={(event) => update({ category: event.target.value })}>
            {data.catalog.categories.map((category) => <option key={category.id} value={category.id}>{category.title}</option>)}
          </select>
        </label>
        <label className="field"><span className="field-label">{a('fieldDescription')}</span><textarea value={product.description} maxLength={700} rows={4} onChange={(event) => update({ description: event.target.value })} /></label>

        <div className="field">
          <span className="field-label">{a('fieldPhoto')}</span>
          <div className="photo-picker">
            <span className="admin-product-photo large">{photoSrc ? <img src={photoSrc} alt="" /> : null}</span>
            <label className="secondary-button">
              {uploading ? '…' : a('uploadPhoto')}
              <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => void uploadPhoto(event.target.files?.[0])} />
            </label>
          </div>
          {photoError ? <span className="field-error">{photoError}</span> : null}
        </div>

        <label className="check-row"><input type="checkbox" checked={product.available} onChange={(event) => update({ available: event.target.checked })} /><span>{a('fieldAvailable')}</span></label>

        {facts ? (
          <fieldset className="choice-group">
            <legend className="section-title">{t('product.facts')}</legend>
            <label className="field">
              <span className="field-label">{a('fieldType')}</span>
              <select value={facts.type} onChange={(event) => updateFacts({ type: event.target.value })}>
                {['e-liquid', 'prefilled', 'device', 'component'].map((type) => <option key={type} value={type}>{t(`type.${type}` as 'type.device')}</option>)}
              </select>
            </label>
            {liquid ? (
              <>
                <div className="field-row">
                  <label className="field"><span className="field-label">{a('fieldNicotine')}</span><input type="number" inputMode="decimal" min={0} max={20} step={0.1} value={facts.nicotineMgPerMl} onChange={(event) => updateFacts({ nicotineMgPerMl: Number(event.target.value) })} /></label>
                  <label className="field"><span className="field-label">{a('fieldVolume')}</span><input type="number" inputMode="decimal" min={0.1} max={100} step={0.1} value={facts.volumeMl} onChange={(event) => updateFacts({ volumeMl: Number(event.target.value) })} /></label>
                </div>
                <div className="field-row">
                  <label className="field">
                    <span className="field-label">{a('fieldFlavour')}</span>
                    <select value={facts.flavourClass} onChange={(event) => updateFacts({ flavourClass: event.target.value })}>
                      {['unflavoured', 'tobacco', 'mint-menthol', 'other'].map((value) => <option key={value} value={value}>{t(`flavour.${value}` as 'flavour.tobacco')}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">{a('fieldStamp')}</span>
                    <select value={facts.exciseStamp} onChange={(event) => updateFacts({ exciseStamp: event.target.value })}>
                      <option value="CA-ON">CA-ON · {t('stamp.CA-ON')}</option>
                      <option value="CA">CA · {t('stamp.CA')}</option>
                    </select>
                  </label>
                </div>
              </>
            ) : null}
            <label className="check-row"><input type="checkbox" checked={facts.hasLithiumBattery} onChange={(event) => updateFacts({ hasLithiumBattery: event.target.checked })} /><span>{a('fieldBattery')}</span></label>
          </fieldset>
        ) : null}

        <fieldset className="choice-group">
          <legend className="section-title">{a('variants')}</legend>
          {product.variants.map((variant, index) => (
            <div key={index} className="variant-row">
              <label className="field"><span className="field-label">{a('variantTitle')}</span><input value={variant.title} maxLength={24} onChange={(event) => updateVariant(index, { title: event.target.value })} /></label>
              <label className="field"><span className="field-label">{a('variantPrice')}</span><input type="number" inputMode="decimal" min={0} step={1 / scale} value={variant.price / scale} onChange={(event) => updateVariant(index, { price: Math.round(Number(event.target.value) * scale) })} /></label>
              {liquid ? (
                <label className="field"><span className="field-label">{a('variantNicotine')}</span><input type="number" inputMode="decimal" min={0} max={20} step={0.1} value={variant.nicotineMgPerMl ?? ''} onChange={(event) => updateVariant(index, { nicotineMgPerMl: event.target.value === '' ? undefined : Number(event.target.value) })} /></label>
              ) : null}
              {product.variants.length > 1 ? <button type="button" className="link-button" onClick={() => update({ variants: product.variants.filter((_, position) => position !== index) })}>{a('remove')}</button> : null}
            </div>
          ))}
          {product.variants.length < 6 ? <button type="button" className="secondary-button" onClick={() => update({ variants: [...product.variants, { id: '', title: '', price: 0 }] })}>{a('addVariant')}</button> : null}
        </fieldset>
      </div>

      <MainButton text={a('save')} onClick={() => void submit()} progress={busy} disabled={!product.title.trim()} />
    </main>
  );
}
