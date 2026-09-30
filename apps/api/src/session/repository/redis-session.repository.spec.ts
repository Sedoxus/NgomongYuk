/* 
1. create() menyimpan session sebagai JSON di key voice:session:<sessionId>, dengan TTL yang diminta.
2. get() mengembalikan null kalau key session tidak ada di Redis.
3. get() membaca data valid dan mengembalikan konteks session yang sudah sesuai schema.
4. get() menangani JSON rusak: menghapus key itu lalu mengembalikan null, supaya service bisa mencoba memulihkan session.
5. get() menangani schema yang tidak didukung, misalnya schema_version: 2: key dihapus dan hasilnya null.
6. save() menyimpan konteks baru dan memperbarui TTL.
7. findOrderBySessionId() mencari data order lewat Prisma, hanya mengambil id, status, dan version yang dibutuhkan untuk pemulihan session.
*/

import {
  RedisSessionContextSchema,
  type OrderStatus,
  type RedisSessionContext,
} from '@ngomongyuk/contracts';

jest.mock('../../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { RedisSessionRepository } from './redis-session.repository';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const ORDER_ID = '22222222-2222-4222-8222-222222222222';
const EMPTY_CONTEXT: RedisSessionContext = {
  schema_version: 1,
  order_id: null,
  phase: 'collecting',
  last_recommendations: [],
  last_mentioned_item_id: null,
  pending_action: null,
  recent_turns: [],
  last_processed_request_id: null,
  draft_version: null,
};

type RecoveryOrder = { id: string; status: OrderStatus; version: number };
type FindUniqueArgs = {
  where: { sessionId: string };
  select: { id: true; status: true; version: true };
};

describe('RedisSessionRepository', () => {
  const redisClient = {
    get: jest.fn<Promise<string | null>, [string]>(),
    set: jest.fn<Promise<string>, [string, string, { EX: number }]>().mockResolvedValue('OK'),
    del: jest.fn<Promise<number>, [string]>().mockResolvedValue(1),
  };
  const findOrderBySessionId = jest.fn<Promise<RecoveryOrder | null>, [FindUniqueArgs]>();
  const redisService = {
    getClient: jest.fn().mockReturnValue(redisClient),
  } as unknown as RedisService;
  const prisma = {
    order: { findUnique: findOrderBySessionId },
  } as unknown as PrismaService;

  let repository: RedisSessionRepository;

  beforeEach(() => {
    jest.clearAllMocks();
    redisClient.get.mockResolvedValue(null);
    redisClient.set.mockResolvedValue('OK');
    redisClient.del.mockResolvedValue(1);
    findOrderBySessionId.mockResolvedValue(null);
    repository = new RedisSessionRepository(redisService, prisma);
  });

  it('stores session JSON at the namespaced key with the requested TTL', async () => {
    await repository.create(SESSION_ID, EMPTY_CONTEXT, 3600);

    expect(redisClient.set).toHaveBeenCalledWith(
      `voice:session:${SESSION_ID}`,
      JSON.stringify(EMPTY_CONTEXT),
      { EX: 3600 },
    );
  });

  it('returns null when the Redis key is missing', async () => {
    await expect(repository.get(SESSION_ID)).resolves.toBeNull();
    expect(redisClient.get).toHaveBeenCalledWith(`voice:session:${SESSION_ID}`);
  });

  it('parses and validates the stored Redis context', async () => {
    redisClient.get.mockResolvedValue(JSON.stringify(EMPTY_CONTEXT));

    const context = await repository.get(SESSION_ID);

    expect(RedisSessionContextSchema.parse(context)).toEqual(EMPTY_CONTEXT);
  });

  it('discards malformed JSON so the session service can recover from Postgres', async () => {
    redisClient.get.mockResolvedValue('{invalid-json');

    await expect(repository.get(SESSION_ID)).resolves.toBeNull();
    expect(redisClient.del).toHaveBeenCalledWith(`voice:session:${SESSION_ID}`);
  });

  it('discards a context with an unsupported schema version', async () => {
    redisClient.get.mockResolvedValue(JSON.stringify({ ...EMPTY_CONTEXT, schema_version: 2 }));

    await expect(repository.get(SESSION_ID)).resolves.toBeNull();
    expect(redisClient.del).toHaveBeenCalledWith(`voice:session:${SESSION_ID}`);
  });

  it('refreshes the key TTL when saving an updated context', async () => {
    const updatedContext: RedisSessionContext = {
      ...EMPTY_CONTEXT,
      order_id: ORDER_ID,
      draft_version: 2,
    };

    await repository.save(SESSION_ID, updatedContext, 86400);

    expect(redisClient.set).toHaveBeenCalledWith(
      `voice:session:${SESSION_ID}`,
      JSON.stringify(updatedContext),
      { EX: 86400 },
    );
  });

  it('loads only order identity, status, and version for recovery', async () => {
    const recoveryOrder: RecoveryOrder = {
      id: ORDER_ID,
      status: 'draft',
      version: 2,
    };
    findOrderBySessionId.mockResolvedValue(recoveryOrder);

    await expect(repository.findOrderBySessionId(SESSION_ID)).resolves.toEqual(recoveryOrder);
    expect(findOrderBySessionId).toHaveBeenCalledWith({
      where: { sessionId: SESSION_ID },
      select: { id: true, status: true, version: true },
    });
  });
});
