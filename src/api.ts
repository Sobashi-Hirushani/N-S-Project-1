import { sitePath } from './site-path';
export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const tokenKey = 'scribeops_auth_token';

export function setAuthToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(tokenKey, token);
    else sessionStorage.removeItem(tokenKey);
  } catch {
    /* storage may be unavailable */
  }
}

export function getAuthToken(): string | null {
  try {
    return sessionStorage.getItem(tokenKey);
  } catch {
    return null;
  }
}

export async function api<Data>(path: string, method = 'GET', body?: unknown): Promise<Data> {
  const token = getAuthToken();
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await fetch(sitePath('/api' + path), {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 401) setAuthToken(null);
    const detail = await response.json().catch(() => ({}));
    throw new ApiError(response.status, detail.error ?? 'The workspace service could not respond.');
  }
  if (response.status === 204) return undefined as Data;
  return response.json();
}

