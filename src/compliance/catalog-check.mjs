// Проверка товара в режиме регулируемых товаров (вейп-продукция, Канада) — до сохранения каталога.
// Отсекает то, что нельзя продавать или продвигать нигде в Канаде, независимо от провинции:
//   никотин > 20 мг/мл (SOR/2021-123), неверная акцизная марка, вкусы Приложения 3 TVPA в названии и описании
//   (кондитерские изделия, десерты, каннабис, газировка, энергетики), заявления о пользе и безопасности,
//   вкус в названии, не совпадающий с вкусовым классом.
// Провинциальные правила (какие вкусовые классы разрешены, нужная марка) проверяет витрина — src/compliance/rules.mjs.
import { flavourClasses, liquidTypes, productTypes } from './provinces.mjs';

const stampPattern = /^CA(-[A-Z]{2})?$/;

// Приложение 3 TVPA: продвижение с указанием на эти вкусы запрещено
const scheduleThreeWords = [
  'candy', 'candies', 'confection', 'bubblegum', 'bubble gum', 'gummy', 'gummies', 'lollipop', 'chocolate', 'caramel', 'toffee',
  'marshmallow', 'cotton candy', 'dessert', 'cake', 'cupcake', 'cookie', 'cheesecake', 'pie', 'custard', 'pudding', 'ice cream',
  'donut', 'doughnut', 'waffle', 'pastry', 'cereal', 'cannabis', 'marijuana', 'weed', 'thc', 'soda', 'cola', 'soft drink',
  'root beer', 'energy drink', 'red bull',
  'конфет', 'леденц', 'жвачк', 'жеват', 'мармелад', 'шоколад', 'карамел', 'ирис', 'зефир', 'сахарная вата', 'десерт', 'торт',
  'пирож', 'печень', 'чизкейк', 'пудинг', 'мороженое', 'пончик', 'вафл', 'выпечк', 'хлопья', 'каннабис', 'марихуан', 'газировк',
  'кола', 'лимонад', 'энергетик',
];

// Заявления о пользе, безопасности и отказе от курения в продвижении запрещены
const healthClaimWords = [
  'healthy', 'healthier', 'safe', 'safer', 'harmless', 'no harm', 'quit smoking', 'helps you quit', 'cessation', 'stop smoking',
  'безопасн', 'безвредн', 'полезн', 'здоров', 'бросить курить', 'отказ от курения',
];

// Обращение к молодёжи
const youthWords = ['kids', 'teen', 'teens', 'school', 'student', 'cartoon', 'детск', 'подрост', 'школ', 'студент', 'мультяш'];

// Фруктовые и сладкие вкусы — признак того, что класс «табак» или «мята/ментол» указан неверно
const fruitWords = [
  'mango', 'berry', 'berries', 'apple', 'grape', 'lemon', 'lime', 'peach', 'watermelon', 'melon', 'strawberry', 'cherry', 'banana',
  'pineapple', 'orange', 'kiwi', 'blueberry', 'raspberry', 'passion', 'guava', 'lychee', 'fruit', 'tropical', 'vanilla', 'honey',
  'манго', 'ягод', 'яблок', 'виноград', 'лимон', 'лайм', 'персик', 'арбуз', 'дын', 'клубник', 'вишн', 'черешн', 'банан', 'ананас',
  'апельсин', 'киви', 'черник', 'малин', 'маракуй', 'гуав', 'личи', 'фрукт', 'тропич', 'ванил', 'медов',
];

const normalize = (text) => ` ${String(text ?? '').toLowerCase().replaceAll('ё', 'е').replace(/[^a-zа-я0-9]+/gi, ' ')} `;

// Латинские слова — по границам слова (pie ≠ pierce), русские основы — по началу слова
function findWords(text, words) {
  const haystack = normalize(text);
  return words.filter((word) => {
    const needle = normalize(word).trim();
    if (!needle) return false;
    return /[a-z]/.test(needle) ? haystack.includes(` ${needle} `) : haystack.includes(` ${needle}`);
  });
}

// Числа с десятыми: 18.5 мг/мл бывают, дальше точности не нужно
function decimal(value) {
  const number = typeof value === 'number' ? value : Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(number) ? Math.round(number * 10) / 10 : NaN;
}

// Факты о товаре из сырого каталога → нормализованные поля
export function parseRegulatedFacts(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const type = productTypes.includes(source.type) ? source.type : String(source.type ?? '');
  const liquid = liquidTypes.has(type);
  return {
    type,
    // У устройств и комплектующих нет жидкости: никотин 0, вкус и марка не нужны
    nicotineMgPerMl: liquid ? decimal(source.nicotineMgPerMl) : 0,
    volumeMl: liquid ? decimal(source.volumeMl) : 0,
    flavourClass: liquid ? (flavourClasses.includes(source.flavourClass) ? source.flavourClass : String(source.flavourClass ?? '')) : 'unflavoured',
    exciseStamp: liquid ? String(source.exciseStamp ?? '').trim().toUpperCase() : '',
    hasLithiumBattery: Boolean(source.hasLithiumBattery),
  };
}

// Никотин варианта (крепость), если варианты различаются по крепости; иначе — никотин товара
export function variantNicotine(product, variant) {
  return Number.isFinite(variant?.nicotineMgPerMl) ? variant.nicotineMgPerMl : product.regulated?.nicotineMgPerMl ?? 0;
}

export function parseVariantNicotine(value) {
  if (value === undefined || value === null || value === '') return undefined;
  return decimal(value);
}

// Проблемы товара (по-русски, для админки); пустой массив — товар можно сохранить
export function checkProduct(product) {
  const problems = [];
  const facts = product.regulated;
  if (!facts) return ['нет данных для проверки: тип, никотин, объём, вкусовой класс, акцизная марка'];
  if (!productTypes.includes(facts.type)) problems.push('тип товара: e-liquid (жидкость), prefilled (поды, картриджи), device (устройство) или component (испарители, части)');
  if (liquidTypes.has(facts.type)) {
    if (!Number.isFinite(facts.nicotineMgPerMl) || facts.nicotineMgPerMl < 0) problems.push('укажите никотин в мг/мл (0, если без никотина)');
    else if (facts.nicotineMgPerMl > 20) problems.push(`никотин ${facts.nicotineMgPerMl} мг/мл — в Канаде больше 20 мг/мл продавать нельзя`);
    for (const variant of product.variants ?? []) {
      if (variant.nicotineMgPerMl === undefined) continue;
      if (!Number.isFinite(variant.nicotineMgPerMl) || variant.nicotineMgPerMl < 0) problems.push(`вариант «${variant.title}»: никотин — число в мг/мл`);
      else if (variant.nicotineMgPerMl > 20) problems.push(`вариант «${variant.title}»: никотин ${variant.nicotineMgPerMl} мг/мл — больше 20 мг/мл продавать нельзя`);
    }
    if (!Number.isFinite(facts.volumeMl) || facts.volumeMl <= 0 || facts.volumeMl > 100) problems.push('укажите объём жидкости в мл (0,1–100)');
    if (!flavourClasses.includes(facts.flavourClass)) problems.push('вкусовой класс: unflavoured (без вкуса), tobacco (табак), mint-menthol (мята/ментол) или other (другие)');
    if (!stampPattern.test(facts.exciseStamp)) problems.push('акцизная марка: CA (федеральная) или CA-XX (провинции, например CA-ON)');
  }

  const text = `${product.title} ${product.brand ?? ''} ${product.description ?? ''}`;
  for (const variant of product.variants ?? []) {
    const banned = findWords(variant.title, scheduleThreeWords);
    if (banned.length) problems.push(`вариант «${variant.title}»: вкусы кондитерских изделий, десертов, каннабиса, газировки и энергетиков в продвижении запрещены (${banned.join(', ')})`);
  }
  const scheduleThree = findWords(text, scheduleThreeWords);
  if (scheduleThree.length) problems.push(`вкусы кондитерских изделий, десертов, каннабиса, газировки и энергетиков в продвижении запрещены (Приложение 3 TVPA): ${scheduleThree.join(', ')}`);
  const claims = findWords(text, healthClaimWords);
  if (claims.length) problems.push(`заявления о пользе или безопасности запрещены: ${claims.join(', ')}`);
  const youth = findWords(text, youthWords);
  if (youth.length) problems.push(`обращение к молодёжи запрещено: ${youth.join(', ')}`);
  if (liquidTypes.has(facts.type) && facts.flavourClass !== 'other') {
    const fruit = findWords(`${text} ${(product.variants ?? []).map((variant) => variant.title).join(' ')}`, fruitWords);
    if (fruit.length) problems.push(`в названии или описании другой вкус (${fruit.join(', ')}) — вкусовой класс должен быть other`);
  }
  return problems;
}
