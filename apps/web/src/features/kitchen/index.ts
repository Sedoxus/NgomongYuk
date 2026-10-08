import { HttpKitchenRepository } from './httpRepository';
import { MockKitchenRepository } from './mockRepository';
import type { KitchenRepository } from './repository';

/**
 * Default ke 'http' untuk integrasi live MVP (Task 17).
 * 'mock' dapat dipilih melalui VITE_DATA_SOURCE=mock jika diperlukan.
 */
const source = import.meta.env.VITE_DATA_SOURCE ?? 'http';

export const kitchenRepository: KitchenRepository =
  source === 'mock' ? new MockKitchenRepository() : new HttpKitchenRepository();

export const isMockDataSource = source === 'mock';

export type { KitchenRepository } from './repository';
export { MockKitchenRepository } from './mockRepository';
export { HttpKitchenRepository } from './httpRepository';
