jest.mock('redis', () => ({
  createClient: jest.fn(),
}));

import { ConfigService } from '@nestjs/config';
import { createClient } from 'redis';
import { RedisService } from './redis.service';

const mockedCreateClient = jest.mocked(createClient);
const redisUrl = 'rediss://default:fake-token@redis.example.com:6379';

const makeFakeClient = () => ({
  on: jest.fn().mockReturnThis(),
  connect: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
  close: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
  isOpen: false,
  isReady: false,
});

describe('RedisService', () => {
  let service: RedisService;
  let client: ReturnType<typeof makeFakeClient>;

  beforeEach(() => {
    client = makeFakeClient();
    mockedCreateClient.mockReset();
    mockedCreateClient.mockReturnValue(client as unknown as ReturnType<typeof createClient>);

    const configService = {
      getOrThrow: jest.fn().mockReturnValue(redisUrl),
    } as unknown as ConfigService;

    service = new RedisService(configService);
  });

  it('creates one client from REDIS_URL and registers an error listener', () => {
    expect(mockedCreateClient).toHaveBeenCalledTimes(1);
    expect(mockedCreateClient).toHaveBeenCalledWith({ url: redisUrl });
    expect(client.on).toHaveBeenCalledWith('error', expect.any(Function));
    expect(service.getClient()).toBe(client);
  });

  it('connects when the Nest module initializes', async () => {
    await service.onModuleInit();

    expect(client.connect).toHaveBeenCalledTimes(1);
  });

  it('reports whether the client is ready', () => {
    expect(service.isReady).toBe(false);

    client.isReady = true;

    expect(service.isReady).toBe(true);
  });

  it('closes the client during shutdown if it is open', async () => {
    client.isOpen = true;

    await service.onModuleDestroy();

    expect(client.close).toHaveBeenCalledTimes(1);
  });

  it('does not close the client during shutdown if it was never opened', async () => {
    await service.onModuleDestroy();

    expect(client.close).not.toHaveBeenCalled();
  });
});
