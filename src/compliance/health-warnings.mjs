// Предупреждения Health Canada для продвижения вейп-товаров: «List of Health Warnings for Vaping Product Advertising»
// (08.07.2020), включён в Vaping Products Promotion Regulations, ст. 8.
// https://www.canada.ca/en/health-canada/services/smoking-tobacco/vaping/product-safety-regulation/list-health-warnings-vaping-product-advertising.html
// Первое — для товаров с никотином, второе — для товаров без никотина.

export const healthWarnings = {
  nicotine: {
    en: 'WARNING: Vaping products contain nicotine, a highly addictive chemical.',
    ru: 'ВНИМАНИЕ: вейп-продукты содержат никотин — вещество, вызывающее сильную зависимость.',
  },
  chemicals: {
    en: 'WARNING: Vaping products release chemicals that may harm your health.',
    ru: 'ВНИМАНИЕ: вейп-продукты выделяют химические вещества, которые могут навредить здоровью.',
  },
  attribution: 'Health Canada',
};

// Для витрины: если хоть один товар содержит никотин — предупреждение о никотине
export function storeWarning(products, locale = 'en') {
  const anyNicotine = products.some((product) => (product.regulated?.nicotineMgPerMl ?? 0) > 0);
  return healthWarnings[anyNicotine ? 'nicotine' : 'chemicals'][locale === 'ru' ? 'ru' : 'en'];
}

export function productWarning(product, locale = 'en') {
  const key = (product.regulated?.nicotineMgPerMl ?? 0) > 0 ? 'nicotine' : 'chemicals';
  return healthWarnings[key][locale === 'ru' ? 'ru' : 'en'];
}
