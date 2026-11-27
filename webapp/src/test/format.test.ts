// Деньги и поиск по каталогу
import { describe, expect, it } from 'vitest';
import type { Product } from '../api/types';
import { money, priceFrom } from '../format';
import { searchProducts } from '../pages/Home';

describe('money', () => {
  it('CAD хранится в центах и показывается с копейками', () => {
    expect(money(1499, 'CAD')).toBe('$14.99');
    expect(money(123456, 'CAD')).toBe('$1,234.56');
    expect(money(0, 'CAD')).toBe('$0.00');
  });
  it('валюта без копеек — как в боте', () => {
    expect(money(1900, 'сом')).toBe('1 900 сом');
  });
  it('цена «от …» только при разных ценах', () => {
    expect(priceFrom([1999, 1999], 'CAD', 'from')).toBe('$19.99');
    expect(priceFrom([1999, 1499], 'CAD', 'from')).toBe('from $14.99');
  });
});

const product = (id: string, title: string, description = '', available = true): Product => ({
  id, title, description, available, brand: 'Northline', category: 'pods', photo: null, variants: [{ id: '1', title: '1', price: 100 }], facts: null, warning: null,
});

describe('searchProducts', () => {
  const list = [product('a', 'Classic Tobacco Pods', 'dry tobacco'), product('b', 'Cool Mint Pods', 'spearmint'), product('c', 'Menthol Pods', 'strong menthol', false)];
  it('находит по названию и описанию, без учёта регистра', () => {
    expect(searchProducts(list, 'MINT').map((item) => item.id)).toEqual(['b']);
    expect(searchProducts(list, 'pods menthol').map((item) => item.id)).toEqual(['c']);
  });
  it('короткий запрос не фильтрует', () => {
    expect(searchProducts(list, 'p')).toHaveLength(3);
  });
  it('совпадение в названии выше, чем в описании', () => {
    expect(searchProducts(list, 'tobacco')[0].id).toBe('a');
  });
});
