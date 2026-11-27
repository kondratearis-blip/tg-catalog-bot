// Ответы API Mini App (src/webapp/*.mjs на сервере)

export type AgeStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export interface Gate {
  confirmed: boolean;
  province: string | null;
  minAge: number | null;
  deniedUntil?: number | null;
}

export interface Contacts {
  name: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
}

export interface Me {
  ok: true;
  user: { id: number; firstName: string; username: string | null; languageCode: string | null };
  isOwner: boolean;
  regulated: boolean;
  gate: Gate;
  ageStatus: AgeStatus;
  ageReason: string;
  contacts: Contacts;
  startParam: string | null;
}

export interface ProvinceOption {
  code: string;
  name: string;
  minAge: number;
  allowed: boolean;
}

export interface DeliveryOption {
  id: string;
  title: string;
  note: string;
  price: number;
  freeFrom: number;
  needsAddress: boolean;
  ageCheck: boolean;
}

export interface PaymentOption {
  id: string;
  title: string;
  kind: 'on-delivery' | 'e-transfer' | 'online' | 'other';
}

export interface Shop {
  name: string;
  tagline: string;
  about: string;
  address: string;
  hours: string;
  phone: string;
  managerUsername: string;
  links: { title: string; url: string }[];
  currency: string;
  locale: 'en' | 'ru';
  minOrder: number;
  cover: string | null;
  delivery: DeliveryOption[];
  payment: PaymentOption[];
  checkoutEnabled: boolean;
  regulated: null | {
    sellerLegalName: string;
    supportEmail: string;
    sellerProvince: string;
    warning: string;
    warningAttribution: string;
    provinces: ProvinceOption[];
  };
}

export interface Variant {
  id: string;
  title: string;
  price: number;
  nicotineMgPerMl?: number;
}

export type ProductType = 'e-liquid' | 'prefilled' | 'device' | 'component';
export type FlavourClass = 'unflavoured' | 'tobacco' | 'mint-menthol' | 'other';

export interface ProductFacts {
  type: ProductType;
  nicotineMgPerMl: number;
  volumeMl: number;
  flavourClass: FlavourClass;
  exciseStamp: string;
  hasLithiumBattery: boolean;
}

export interface Product {
  id: string;
  category: string;
  title: string;
  brand: string;
  description: string;
  photo: string | null;
  available: boolean;
  variants: Variant[];
  facts: ProductFacts | null;
  warning: string | null;
}

export interface Category {
  id: string;
  title: string;
  emoji: string;
  description: string;
  photo: string | null;
  count: number;
}

export interface Catalog {
  ok: true;
  cover: string | null;
  categories: Category[];
  products: Product[];
}

export interface GateResult {
  ok: true;
  allowed: boolean;
  reason?: string;
  minAge?: number;
  gate: Gate;
}

export interface CartLine {
  productId: string;
  variantId: string;
  title: string;
  variantTitle: string;
  photo: string | null;
  price: number;
  quantity: number;
  sum: number;
  available: boolean;
}

export interface TaxLine {
  code: string;
  label: string;
  rate: number;
  amount: number;
}

export interface Cart {
  ok: true;
  lines: CartLine[];
  count: number;
  itemsTotal: number;
  minOrder: number;
  unavailableCount: number;
}

export interface Quote {
  ok: true;
  itemsTotal: number;
  deliveryPrice: number;
  taxLines: TaxLine[];
  total: number;
  signature: string;
}

export type OrderStatus = 'awaiting-age-check' | 'new' | 'accepted' | 'delivering' | 'ready' | 'done' | 'cancelled';

export interface OrderItem {
  productId: string;
  variantId: string;
  title: string;
  variantTitle: string;
  price: number;
  quantity: number;
  sum: number;
}

export interface Order {
  number: number;
  status: OrderStatus;
  createdAt: number;
  items: OrderItem[];
  itemsTotal: number;
  deliveryPrice: number;
  taxLines?: TaxLine[];
  total: number;
  currency: string;
  delivery: { id: string; title: string; needsAddress: boolean; price: number } | null;
  payment: { id: string; title: string; details?: string } | null;
  name?: string;
  phone?: string;
  address?: string;
  city?: string;
  postalCode?: string;
  province?: string;
  comment?: string;
  source?: string;
  history?: { status: OrderStatus; at: number }[];
}
