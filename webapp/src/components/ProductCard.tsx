// Карточка товара в сетке: фото 4:3, бренд, название, факты (крепость и объём), цена «от …»
import type { Product } from '../api/types';
import { decimal, priceFrom } from '../format';
import { useI18n } from '../i18n';

export function factsLine(product: Product, t: ReturnType<typeof useI18n>['t']): string {
  const facts = product.facts;
  if (!facts) return '';
  if (facts.type === 'e-liquid' || facts.type === 'prefilled') {
    const strengths = product.variants.map((variant) => variant.nicotineMgPerMl).filter((value): value is number => value !== undefined);
    const nicotine = strengths.length > 1 ? `${decimal(Math.min(...strengths))}–${decimal(Math.max(...strengths))}` : decimal(strengths[0] ?? facts.nicotineMgPerMl);
    return `${nicotine} mg/mL · ${decimal(facts.volumeMl)} mL · ${t(`flavour.${facts.flavourClass}`)}`;
  }
  return t(`type.${facts.type}`);
}

export function ProductCard({ product, currency, onOpen }: { product: Product; currency: string; onOpen(): void }) {
  const { t } = useI18n();
  const facts = factsLine(product, t);
  return (
    <button type="button" className={`product-card${product.available ? '' : ' unavailable'}`} onClick={onOpen}>
      <span className="product-card-photo">
        {product.photo ? <img src={product.photo} alt="" loading="lazy" decoding="async" /> : null}
        {!product.available ? <span className="badge">{t('common.outOfStock')}</span> : null}
      </span>
      <span className="product-card-body">
        {product.brand ? <span className="product-card-brand">{product.brand}</span> : null}
        <span className="product-card-title">{product.title}</span>
        {facts ? <span className="product-card-facts">{facts}</span> : null}
        <span className="product-card-price">{priceFrom(product.variants.map((variant) => variant.price), currency, t('common.from'))}</span>
      </span>
    </button>
  );
}
