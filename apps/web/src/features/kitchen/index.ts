import { HttpKitchenRepository } from './httpRepository';
import { MockKitchenRepository } from './mockRepository';
import type { KitchenRepository } from './repository';

/**
 * Pilih sumber data lewat env: VITE_DATA_SOURCE=mock | http
 * (default: mock sampai endpoint dapur tersedia di API).
 */
const source = import.meta.env.VITE_DATA_SOURCE ?? 'mock';

export const kitchenRepository: KitchenRepository =
  source === 'http' ? new HttpKitchenRepository() : new MockKitchenRepository();

export const isMockDataSource = source !== 'http';

export type { KitchenRepository } from './repository';
export { MockKitchenRepository } from './mockRepository';
