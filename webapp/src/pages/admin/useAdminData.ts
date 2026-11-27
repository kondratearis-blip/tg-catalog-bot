// Загрузка данных админки с повтором и обновлением
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';

export function useAdminData<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.get<T>(path));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught : new ApiError(0, 'unknown'));
    }
  }, [path]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, setData, error, reload: load };
}
