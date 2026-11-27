// Правила продажи для витрины и оформления: кому продаём, какие товары видны, налоги, доставка, оплата.
// Без режима regulated (обычный магазин) все функции открыты и товары не фильтруются.
import { checkProduct } from './catalog-check.mjs';
import { liquidTypes, province } from './provinces.mjs';

export function isRegulated(shop) {
  return Boolean(shop?.regulated);
}

// Можно ли продавать покупателю из провинции code
export function canSellTo(code, shop) {
  if (!isRegulated(shop)) return { allowed: true, rules: province(code) };
  const rules = province(code);
  if (!rules) return { allowed: false, reason: 'unknown', rules: null };
  if (rules.onlineSales !== 'allowed') return { allowed: false, reason: rules.reason ?? 'closed', rules };
  if (!shop.regulated.shipProvinces.includes(rules.code)) return { allowed: false, reason: 'not-served', rules };
  return { allowed: true, rules };
}

// Минимальный возраст; для неизвестной провинции — самый строгий в Канаде
export function minAge(code) {
  return province(code)?.minAge ?? 21;
}

export function allowedFlavourClasses(code, shop) {
  const rules = province(code);
  if (!rules?.flavourClasses) return [];
  const reg = shop.regulated;
  const specialty = reg?.specialtyVapeStore && reg?.phuConfirmedOnlineFlavours ? rules.specialtyFlavourClasses ?? [] : [];
  return [...rules.flavourClasses, ...specialty];
}

// Причина, по которой товар не показывается покупателю из провинции code; null — товар можно показать
export function productBlockReason(product, code, shop) {
  if (!isRegulated(shop)) return null;
  const rules = province(code);
  if (!rules || rules.onlineSales !== 'allowed') return 'province-closed';
  const facts = product.regulated;
  if (!facts) return 'no-facts';
  if (checkProduct(product).length) return 'check-failed';
  // Устройства и комплектующие без жидкости: вкус, никотин и акциз к ним не относятся
  if (!liquidTypes.has(facts.type)) return null;
  if (facts.nicotineMgPerMl > rules.nicotineMaxMgPerMl) return 'nicotine';
  if (product.variants.some((variant) => (variant.nicotineMgPerMl ?? 0) > rules.nicotineMaxMgPerMl)) return 'nicotine';
  if (!allowedFlavourClasses(code, shop).includes(facts.flavourClass)) return 'flavour';
  if (facts.exciseStamp !== rules.exciseStamp) return 'excise-stamp';
  return null;
}

export function productAllowed(product, code, shop) {
  return productBlockReason(product, code, shop) === null;
}

// Налоги по строкам (суммы в минимальных единицах валюты, округление по строке)
export function taxLines(itemsTotal, deliveryAmount, code, shop) {
  if (!isRegulated(shop)) return [];
  const rules = province(code);
  return (rules?.taxes ?? []).map((tax) => {
    const base = itemsTotal + (tax.appliesToDelivery ? deliveryAmount : 0);
    return { code: tax.code, label: tax.label, rate: tax.rate, amount: Math.round(base * tax.rate) };
  });
}

// Способы получения: в режиме regulated — только с проверкой документа при вручении
export function deliveryOptions(shop) {
  if (!isRegulated(shop)) return shop.delivery;
  return shop.delivery.filter((option) => option.ageCheck);
}

// Способы оплаты: в режиме regulated — при получении и переводом; онлайн — только если включён флаг
export function paymentOptions(shop) {
  if (!isRegulated(shop)) return shop.payment;
  return shop.payment.filter((option) => option.kind === 'on-delivery' || option.kind === 'e-transfer' || (option.kind === 'online' && shop.regulated.flags.onlinePayment));
}

// Функция (checkout, delivery) включена: флаг в настройках и полный чек-лист запуска
export function featureEnabled(shop, checklist, flag) {
  if (!isRegulated(shop)) return true;
  return Boolean(shop.regulated.flags[flag]) && Boolean(checklist?.complete);
}
