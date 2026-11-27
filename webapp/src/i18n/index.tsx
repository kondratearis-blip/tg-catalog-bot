// Язык интерфейса: витрина — язык магазина (shop.locale), подстановка {name} в тексты
import { createContext, useContext, type ReactNode } from 'react';
import { en, type MessageKey } from './en';
import { ru } from './ru';

const dictionaries = { en, ru };
export type Locale = keyof typeof dictionaries;

export type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

export function translator(locale: Locale): Translate {
  const dictionary = dictionaries[locale] ?? en;
  return (key, params) => {
    const template = dictionary[key] ?? en[key] ?? key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
  };
}

const I18nContext = createContext<{ locale: Locale; t: Translate }>({ locale: 'en', t: translator('en') });

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <I18nContext.Provider value={{ locale, t: translator(locale) }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
