import { sitePath } from './site-path';
export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function api<Data>(path: string, method = 'GET', body?: unknown): Promise<Data> {
  const response = await fetch(sitePath('/api' + path), {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new ApiError(response.status, detail.error ?? 'The workspace service could not respond.');
  }
  if (response.status === 204) return undefined as Data;
  return response.json();
}

