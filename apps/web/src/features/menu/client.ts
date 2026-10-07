import { MenuListResponseSchema, type MenuListResponse } from '@ngomongyuk/contracts';
import { requestJson } from '../api/http';

export function fetchMenu(options: { signal?: AbortSignal } = {}): Promise<MenuListResponse> {
  return requestJson<MenuListResponse>('/api/menu', {
    schema: MenuListResponseSchema,
    signal: options.signal,
  });
}
