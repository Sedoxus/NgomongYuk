import { HttpMenuRepository } from './httpRepository';
import { MockMenuRepository } from './mockRepository';
import type { MenuRepository } from './repository';

const source = import.meta.env.VITE_DATA_SOURCE ?? 'mock';

export const menuRepository: MenuRepository =
  source === 'http' ? new HttpMenuRepository() : new MockMenuRepository();

export type { MenuRepository } from './repository';
export { MockMenuRepository } from './mockRepository';
