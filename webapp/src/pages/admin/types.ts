// Ответы API админки
import type { Order, OrderStatus } from '../../api/types';

export interface AdminOrder extends Order {
  next: OrderStatus[];
  username?: string | null;
  telegramName?: string;
  userId: number;
  deliveryAgeCheck?: boolean;
  minAge?: number | null;
  ageStatusAtOrder?: string | null;
  anonymized?: boolean;
}

export interface Summary {
  ok: true;
  stats: { today: { count: number; total: number }; week: { count: number; total: number }; active: number; awaitingAgeCheck: number };
  pendingAgeChecks: number;
  storageReady: boolean;
  checklist: { complete: boolean; missing: number; total: number };
  flags: { checkout: boolean; delivery: boolean; onlinePayment: boolean } | null;
  regulated: boolean;
  products: number;
  hiddenProducts: number;
  botConnected: boolean;
}

export interface AgeCheck {
  id: string;
  telegramId: number;
  createdAt: number;
  firstName: string;
  username: string | null;
  province: string | null;
}

export interface RawVariant {
  id: string;
  title: string;
  price: number;
  nicotineMgPerMl?: number;
}

export interface RawFacts {
  type: string;
  nicotineMgPerMl: number;
  volumeMl: number;
  flavourClass: string;
  exciseStamp: string;
  hasLithiumBattery: boolean;
}

export interface RawProduct {
  id: string;
  category: string;
  title: string;
  brand: string;
  description: string;
  photo: string;
  available: boolean;
  variants: RawVariant[];
  regulated?: RawFacts;
}

export interface RawCategory {
  id: string;
  title: string;
  emoji: string;
  photo: string;
  description: string;
}

export interface RawCatalog {
  cover: string;
  categories: RawCategory[];
  products: RawProduct[];
}

export interface AdminCatalog {
  ok: true;
  catalog: RawCatalog;
  version: string;
  errors: string[];
  regulated: boolean;
  currency: string;
  review: Record<string, { problems: string[]; hiddenReason: string | null }>;
}

export interface Regulated {
  kind: string;
  country: string;
  province: string;
  sellerLegalName: string;
  businessNumber: string;
  sellerAddress: string;
  supportEmail: string;
  specialtyVapeStore: boolean;
  phuConfirmedOnlineFlavours: boolean;
  shipProvinces: string[];
  flags: { checkout: boolean; delivery: boolean; onlinePayment: boolean };
}

export interface ComplianceData {
  ok: true;
  regulated: Regulated | null;
  checklist: ChecklistState;
  provinces: { code: string; name: string; nameRu: string; minAge: number; onlineSales: string; reason: string | null; verifiedAt: string | null; served: boolean }[];
}

export interface ChecklistState {
  items: { id: string; title: string; confirmed: boolean; at: number | null; note: string }[];
  complete: boolean;
  missing: string[];
}
