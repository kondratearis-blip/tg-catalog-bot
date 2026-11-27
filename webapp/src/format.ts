// Деньги, даты и факты о товаре для экранов

const minorUnits: Record<string, number> = { CAD: 2, USD: 2, EUR: 2 };

// Суммы приходят в минимальных единицах валюты (центах для CAD)
export function money(amount: number, currency: string): string {
  const units = minorUnits[currency];
  if (units !== undefined) {
    return new Intl.NumberFormat('en-CA', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(amount / 10 ** units);
  }
  return `${new Intl.NumberFormat('ru-RU').format(amount)} ${currency}`;
}

export function priceFrom(prices: number[], currency: string, fromWord: string): string {
  const minimum = Math.min(...prices);
  return prices.some((price) => price !== minimum) ? `${fromWord} ${money(minimum, currency)}` : money(minimum, currency);
}

export function dateTime(timestamp: number, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'ru' ? 'ru-RU' : 'en-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(timestamp);
}

export function decimal(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
