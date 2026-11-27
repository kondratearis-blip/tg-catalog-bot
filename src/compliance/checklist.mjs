// Чек-лист запуска продаж регулируемых товаров. Те же пункты — в docs/legal/canada-vaping.md, раздел 5.
// Пока хоть один пункт не отмечен «подтверждено», оформление заказа и доставка не включаются (принцип VIII конституции).
// Отметки хранятся в базе (settings → launchChecklist): { [id]: { confirmed, by, at, note } }.

export const checklistItems = [
  { id: 'seller', title: 'Продавец — юрлицо или ИП в Онтарио, склад и адрес возврата в провинции, номер бизнеса указан в настройках' },
  { id: 'licences', title: 'Регистрации и лицензии: муниципальная бизнес-лицензия; specialty vape store — только если продаются другие вкусы' },
  { id: 'assortment', title: 'Весь ассортимент: акцизная марка Онтарио (CA-ON), никотин не больше 20 мг/мл, заводская упаковка с предупреждениями на английском и французском' },
  { id: 'flavours', title: 'Вкусы: табак, мята, ментол; другие — только при регистрации specialty vape store и письменном подтверждении public health unit для онлайн-заказов' },
  { id: 'age', title: 'Проверка возраста: шлюз 19+ → документ до первого заказа → документ при вручении; сотрудники и курьер обучены' },
  { id: 'delivery', title: 'Доставка только по Онтарио: Canada Post наземной службой с Proof of Age (19+) или свой курьер с проверкой документа; батареи по правилам перевозки' },
  { id: 'taxes', title: 'Налоги: HST 13 % на товары и доставку в чеке; ставки и учёт сверены с бухгалтером' },
  { id: 'payments', title: 'Оплата: при получении или Interac e-Transfer; онлайн-оплата картой выключена, пока эквайер письменно не подтвердит вейп-товары' },
  { id: 'content', title: 'Контент: предупреждение Health Canada на экранах, нет вкусов Приложения 3 TVPA, акций, подарков и образов «стиля жизни»' },
  { id: 'privacy', title: 'Политика конфиденциальности опубликована (PIPEDA), порядок хранения и удаления документов понятен покупателю' },
  { id: 'legal', title: 'Юрист продавца проверил памятку docs/legal/canada-vaping.md и чек-лист' },
];

export const checklistKey = 'launchChecklist';

export function checklistState(stored) {
  const marks = stored && typeof stored === 'object' ? stored : {};
  const items = checklistItems.map((item) => ({ ...item, confirmed: Boolean(marks[item.id]?.confirmed), at: marks[item.id]?.at ?? null, note: marks[item.id]?.note ?? '' }));
  return { items, complete: items.every((item) => item.confirmed), missing: items.filter((item) => !item.confirmed).map((item) => item.id) };
}
