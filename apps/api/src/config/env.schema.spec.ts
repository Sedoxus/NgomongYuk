import { envSchema } from './env.schema';

const validEnvironment = {
  DATABASE_URL: 'postgresql://app:secret@localhost:5432/ngomongyuk',
  DIRECT_URL: 'postgresql://app:secret@localhost:5432/ngomongyuk',
  REDIS_URL: 'rediss://default:token@example.upstash.io:6379',
  NLU_URL: 'http://localhost:8002',
  WEB_ORIGIN: 'http://localhost:3000',
};

describe('envSchema', () => {
  it('parses the database and service URLs used by the application', () => {
    const parsed = envSchema.parse(validEnvironment);

    expect(parsed).toEqual(
      expect.objectContaining({
        DATABASE_URL: validEnvironment.DATABASE_URL,
        DIRECT_URL: validEnvironment.DIRECT_URL,
        REDIS_URL: validEnvironment.REDIS_URL,
        NLU_URL: validEnvironment.NLU_URL,
        WEB_ORIGIN: validEnvironment.WEB_ORIGIN,
      }),
    );
  });

  it.each([
    ['DATABASE_URL', 'postgresql://'],
    ['DIRECT_URL', 'not-a-url'],
    ['REDIS_URL', 'http://localhost:6379'],
    ['REDIS_URL', 'redis://'],
    ['NLU_URL', 'ftp://localhost:8002'],
    ['NLU_URL', 'http://'],
    ['WEB_ORIGIN', 'http://localhost:3000/api'],
  ])('rejects an invalid %s', (key, value) => {
    expect(() => envSchema.parse({ ...validEnvironment, [key]: value })).toThrow();
  });

  it('requires REDIS_URL now that the API starts the Redis session module', () => {
    const { REDIS_URL: _redisUrl, ...environmentWithoutRedis } = validEnvironment;

    expect(() => envSchema.parse(environmentWithoutRedis)).toThrow();
    expect(() => envSchema.parse({ ...validEnvironment, REDIS_URL: '' })).toThrow();
  });
});
