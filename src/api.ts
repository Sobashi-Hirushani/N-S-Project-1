import { sitePath } from './site-path';

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) {
    super(message);
  }
}

const tokenKey = 'scribeops_auth_token';

export function setAuthToken(token: string | null) {
  try {
    if (token) {
      localStorage.setItem(tokenKey, token);
      sessionStorage.removeItem(tokenKey);
    } else {
      localStorage.removeItem(tokenKey);
      sessionStorage.removeItem(tokenKey);
    }
  } catch {
    /* storage may be unavailable */
  }
}

export function getAuthToken(): string | null {
  try {
    const persisted = localStorage.getItem(tokenKey);
    if (persisted) return persisted;
    const legacy = sessionStorage.getItem(tokenKey);
    if (legacy) {
      localStorage.setItem(tokenKey, legacy);
      sessionStorage.removeItem(tokenKey);
      return legacy;
    }
    return null;
  } catch {
    return null;
  }
}

export async function api<Data>(
  path: string,
  method = 'GET',
  body?: unknown,
  options?: { headers?: Record<string, string> },
): Promise<Data> {
  const token = getAuthToken();
  const headers: Record<string, string> = { ...(options?.headers ?? {}) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await fetch(sitePath('/api' + path), {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 401) {
      setAuthToken(null);
      if (typeof window !== 'undefined' && !path.startsWith('/auth/')) {
        window.dispatchEvent(new CustomEvent('scribeops:unauthorized'));
      }
    }
    const detail = await response.json().catch(() => ({}));
    throw new ApiError(
      response.status,
      detail.error ?? 'The workspace service could not respond.',
      typeof detail.code === 'string' ? detail.code : undefined,
    );
  }
  if (response.status === 204) return undefined as Data;
  return response.json();
}

export async function downloadAuthenticatedFile(path: string, fallbackFilename: string): Promise<void> {
  const token = getAuthToken();
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await fetch(sitePath('/api' + path), {
    method: 'GET',
    headers: Object.keys(headers).length ? headers : undefined,
  });
  if (!response.ok) {
    if (response.status === 401) {
      setAuthToken(null);
      if (typeof window !== 'undefined' && !path.startsWith('/auth/')) {
        window.dispatchEvent(new CustomEvent('scribeops:unauthorized'));
      }
    }
    const detail = await response.json().catch(() => ({}));
    throw new ApiError(
      response.status,
      detail.error ?? 'The file could not be downloaded.',
      typeof detail.code === 'string' ? detail.code : undefined,
    );
  }

  const disposition = response.headers.get('content-disposition') ?? '';
  const match = /filename\*?=(?:UTF-8''|")?([^";\n]+)"?/i.exec(disposition);
  const filename = match?.[1] ? decodeURIComponent(match[1]) : fallbackFilename;

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}
