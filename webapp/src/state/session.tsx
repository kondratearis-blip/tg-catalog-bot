// Сессия покупателя: профиль (/me) и магазин (/shop) загружаются при старте; каталог — после шлюза
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, gateRequiredEvent } from '../api/client';
import type { Catalog, Me, Shop } from '../api/types';

interface SessionValue {
  me: Me;
  shop: Shop;
  catalog: Catalog | null;
  catalogError: ApiError | null;
  refreshMe(): Promise<Me>;
  setMe(me: Me): void;
  loadCatalog(): Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export type SessionLoad = { status: 'loading' } | { status: 'error'; error: ApiError } | { status: 'ready'; me: Me; shop: Shop };

export function useSessionLoader() {
  const [state, setState] = useState<SessionLoad>({ status: 'loading' });
  const load = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const [me, shopResponse] = await Promise.all([api.get<Me>('/me'), api.get<{ ok: true; shop: Shop }>('/shop')]);
      setState({ status: 'ready', me, shop: shopResponse.shop });
    } catch (error) {
      setState({ status: 'error', error: error instanceof ApiError ? error : new ApiError(0, 'unknown') });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { state, reload: load };
}

export function SessionProvider({ initialMe, shop, children }: { initialMe: Me; shop: Shop; children: ReactNode }) {
  const [me, setMe] = useState(initialMe);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState<ApiError | null>(null);

  const refreshMe = useCallback(async () => {
    const fresh = await api.get<Me>('/me');
    setMe(fresh);
    return fresh;
  }, []);

  const loadCatalog = useCallback(async () => {
    setCatalogError(null);
    try {
      setCatalog(await api.get<Catalog>('/catalog'));
    } catch (error) {
      setCatalogError(error instanceof ApiError ? error : new ApiError(0, 'unknown'));
    }
  }, []);

  useEffect(() => {
    if (me.gate.confirmed) void loadCatalog();
    else setCatalog(null);
  }, [me.gate.confirmed, loadCatalog]);

  // Ответ 403 gate-required на любой запрос — перечитываем профиль, и приложение показывает шлюз
  useEffect(() => {
    const onGateRequired = () => {
      refreshMe().catch(() => undefined);
    };
    window.addEventListener(gateRequiredEvent, onGateRequired);
    return () => window.removeEventListener(gateRequiredEvent, onGateRequired);
  }, [refreshMe]);

  return <SessionContext.Provider value={{ me, shop, catalog, catalogError, refreshMe, setMe, loadCatalog }}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession вне SessionProvider');
  return value;
}
