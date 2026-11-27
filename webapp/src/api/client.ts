// Клиент API: каждый запрос несёт initData в заголовке Authorization: tma …; сервер проверяет подпись
import { initData } from '../telegram/webapp';

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;
  constructor(status: number, code: string, message?: string, details?: unknown) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type Body = Record<string, unknown> | Blob | null;

export const gateRequiredEvent = 'tg-shop:gate-required';

async function request<T>(method: string, path: string, body: Body = null): Promise<T> {
  const headers: Record<string, string> = { authorization: `tma ${initData()}` };
  let payload: BodyInit | undefined;
  if (body instanceof Blob) {
    headers['content-type'] = body.type;
    payload = body;
  } else if (body) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let response: Response;
  try {
    response = await fetch(`/api/app${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError(0, 'network');
  }
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  const result = data as { ok?: boolean; error?: string; message?: string; details?: unknown } | null;
  if (!response.ok || !result || result.ok === false) {
    // Сервер больше не считает шлюз пройденным (сменились зоны доставки, данные удалены) — приложение вернёт шлюз
    if (response.status === 403 && result?.error === 'gate-required') window.dispatchEvent(new Event(gateRequiredEvent));
    throw new ApiError(response.status, result?.error ?? 'http', result?.message, result?.details);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: Body = {}) => request<T>('POST', path, body),
  put: <T>(path: string, body: Body = {}) => request<T>('PUT', path, body),
};
