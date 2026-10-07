import type { z } from 'zod';

export class HttpError extends Error {
  readonly status: number;
  readonly statusText: string;
  readonly data?: unknown;

  constructor(status: number, statusText: string, message?: string, data?: unknown) {
    super(message || `HTTP ${status}: ${statusText}`);
    this.name = 'HttpError';
    this.status = status;
    this.statusText = statusText;
    this.data = data;
  }
}

export type RequestJsonOptions<T> = RequestInit & {
  baseUrl?: string;
  schema?: z.ZodType<T>;
};

export async function requestJson<T>(
  endpoint: string,
  options: RequestJsonOptions<T> = {},
): Promise<T> {
  const { baseUrl = import.meta.env.VITE_API_URL ?? '', schema, ...fetchInit } = options;

  const url = `${baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const headers = new Headers(fetchInit.headers);
  if (fetchInit.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...fetchInit,
    headers,
  });

  if (!response.ok) {
    let errorData: unknown;
    let message: string | undefined;
    try {
      errorData = await response.json();
      if (typeof errorData === 'object' && errorData !== null && 'message' in errorData) {
        const msg = (errorData as { message: unknown }).message;
        message = Array.isArray(msg) ? msg.join(', ') : String(msg);
      }
    } catch {
      // Body is not JSON
    }
    throw new HttpError(response.status, response.statusText, message, errorData);
  }

  const json = await response.json();
  if (schema) {
    return schema.parse(json);
  }

  return json as T;
}
