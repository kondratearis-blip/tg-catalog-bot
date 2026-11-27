// Форматирование: HTML-экранирование для Telegram, деньги, склонения, поиск

export function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// Валюты с копейками: суммы хранятся в минимальных единицах (центах), показываются как $29.99
export const currencies = {
  CAD: { symbol: "$", minorUnits: 2 },
  USD: { symbol: "$", minorUnits: 2 },
  EUR: { symbol: "€", minorUnits: 2 },
};

export function minorUnits(currency) {
  return currencies[currency]?.minorUnits ?? 0;
}

// 1900 → «1 900 сом» (неразрывные пробелы, чтобы сумма не переносилась); 2999 CAD → «$29.99»
export function formatMoney(amount, currency) {
  const value = Math.round(Number(amount) || 0);
  const info = currencies[currency];
  if (info) {
    const scale = 10 ** info.minorUnits;
    const whole = Math.trunc(Math.abs(value) / scale);
    const fraction = String(Math.abs(value) % scale).padStart(info.minorUnits, "0");
    const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return `${value < 0 ? "−" : ""}${info.symbol}${grouped}.${fraction}`;
  }
  const digits = String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return currency ? `${digits} ${currency}` : digits;
}

// plural(3, 'товар', 'товара', 'товаров') → «товара»
export function plural(count, one, few, many) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

// Обрезка по символам, а не по UTF-16: эмодзи не рвётся пополам (Telegram отклонил бы такой текст)
export function truncate(text, maxLength) {
  const chars = Array.from(String(text ?? ''));
  return chars.length <= maxLength ? chars.join('') : `${chars.slice(0, Math.max(0, maxLength - 1)).join('').trimEnd()}…`;
}

// Длина текста, как её считает Telegram после разбора HTML (теги не считаются, сущности — один символ)
export function visibleLength(html) {
  return String(html)
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#\d+);/g, '_')
    .length;
}

export function normalizeSearch(text) {
  return String(text ?? '')
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[«»"'.,!?()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Убирает управляющие символы и лишние пробелы из ввода покупателя, режет по длине
export function cleanInput(text, maxLength) {
  const cleaned = String(text ?? '')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return Array.from(cleaned).slice(0, maxLength).join('').trim();
}

// Телефон: оставляем + и цифры; 7–15 цифр, иначе null.
// nanp — магазин в Канаде/США: 10 цифр без кода страны дополняются +1
export function normalizePhone(text, { nanp = false } = {}) {
  const raw = String(text ?? '').trim();
  let digits = raw.replace(/\D/g, '');
  if (nanp && digits.length === 10 && !raw.startsWith('+')) digits = `1${digits}`;
  if (digits.length < 7 || digits.length > 15) return null;
  // Кыргызстан: +996 555 123 456 — так номер легче прочитать и набрать
  if (digits.length === 12 && digits.startsWith('996')) return `+996 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  // Канада и США: +1 416 555 0100
  if (digits.length === 11 && digits.startsWith('1')) return `+1 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  return raw.startsWith('+') || digits.length > 10 ? `+${digits}` : digits;
}

export function formatDateTime(timestamp) {
  const date = new Date(timestamp);
  const pad = (value) => String(value).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
