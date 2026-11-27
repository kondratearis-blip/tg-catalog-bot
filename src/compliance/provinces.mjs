// Правила провинций Канады для продажи вейп-продукции онлайн.
// Источник истины — docs/legal/canada-vaping.md. Открыта только провинция, проверенная по первоисточникам;
// остальные закрыты по умолчанию (onlineSales: 'closed') — включать их можно только после отдельной проверки.

// Вкусовой класс жидкости: unflavoured — без ароматизатора (не «flavoured vapour product» по O. Reg. 268/18)
export const flavourClasses = ['unflavoured', 'tobacco', 'mint-menthol', 'other'];

// Тип товара: e-liquid — жидкость во флаконе, prefilled — картриджи/поды/одноразовые с жидкостью,
// device — устройство без жидкости, component — испарители, баки и прочие части. Акциз — только на жидкость.
export const productTypes = ['e-liquid', 'prefilled', 'device', 'component'];
export const liquidTypes = new Set(['e-liquid', 'prefilled']);

export const provinces = {
  ON: {
    code: 'ON',
    name: 'Ontario',
    nameRu: 'Онтарио',
    minAge: 19,
    onlineSales: 'allowed',
    // Возраст проверяется до продажи (шлюз + документ) и при вручении (получатель 19+)
    deliveryAgeCheck: true,
    // O. Reg. 268/18: вне specialty vape store — только без вкуса, табак, мята, ментол
    flavourClasses: ['unflavoured', 'tobacco', 'mint-menthol'],
    // Остальные вкусы — только зарегистрированный specialty vape store и подтверждение public health unit для онлайн-заказов
    specialtyFlavourClasses: ['other'],
    // Федеральный предел SOR/2021-123 — 20 мг/мл для всех, выше не продаётся нигде
    nicotineMaxMgPerMl: 20,
    // Координированный акциз с 01.07.2024: только товары с маркой Онтарио
    exciseStamp: 'CA-ON',
    // HST 13 % на товары и доставку; ставку подтверждает бухгалтер продавца
    taxes: [{ code: 'HST', label: 'HST 13%', rate: 0.13, appliesToDelivery: true }],
    verifiedAt: '2026-10-23',
    sources: [
      'https://www.ontario.ca/laws/statute/17s26',
      'https://www.ontario.ca/laws/regulation/180268',
      'https://www.toronto.ca/wp-content/uploads/2026/09/8fd1-TPHSmokeFreeOnlineSalesRetailers.pdf',
      'https://www.canada.ca/en/revenue-agency/services/tax/technical-information/excise-duty/excise-duty-notices/edn95-coordinated-vaping-duty-system.html',
    ],
  },
  QC: { code: 'QC', name: 'Quebec', nameRu: 'Квебек', minAge: 18, onlineSales: 'closed', reason: 'prohibited' },
  NB: { code: 'NB', name: 'New Brunswick', nameRu: 'Нью-Брансуик', minAge: 19, onlineSales: 'closed', reason: 'prohibited' },
  PE: { code: 'PE', name: 'Prince Edward Island', nameRu: 'Остров Принца Эдуарда', minAge: 21, onlineSales: 'closed', reason: 'prohibited' },
  NS: { code: 'NS', name: 'Nova Scotia', nameRu: 'Новая Шотландия', minAge: 19, onlineSales: 'closed', reason: 'not-verified' },
  BC: { code: 'BC', name: 'British Columbia', nameRu: 'Британская Колумбия', minAge: 19, onlineSales: 'closed', reason: 'not-verified' },
  AB: { code: 'AB', name: 'Alberta', nameRu: 'Альберта', minAge: 18, onlineSales: 'closed', reason: 'not-verified' },
  MB: { code: 'MB', name: 'Manitoba', nameRu: 'Манитоба', minAge: 18, onlineSales: 'closed', reason: 'not-verified' },
  SK: { code: 'SK', name: 'Saskatchewan', nameRu: 'Саскачеван', minAge: 19, onlineSales: 'closed', reason: 'not-verified' },
  NL: { code: 'NL', name: 'Newfoundland and Labrador', nameRu: 'Ньюфаундленд и Лабрадор', minAge: 19, onlineSales: 'closed', reason: 'not-verified' },
  YT: { code: 'YT', name: 'Yukon', nameRu: 'Юкон', minAge: 19, onlineSales: 'closed', reason: 'not-verified' },
  NT: { code: 'NT', name: 'Northwest Territories', nameRu: 'Северо-Западные территории', minAge: 19, onlineSales: 'closed', reason: 'not-verified' },
  NU: { code: 'NU', name: 'Nunavut', nameRu: 'Нунавут', minAge: 19, onlineSales: 'closed', reason: 'not-verified' },
};

export const provinceCodes = Object.keys(provinces);

export function province(code) {
  return provinces[String(code ?? '').toUpperCase()] ?? null;
}
