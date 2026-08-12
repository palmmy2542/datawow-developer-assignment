import { Test } from '@nestjs/testing';
import { PinoLogger } from 'nestjs-pino';
import Redis from 'ioredis';
import { RedisService } from './redis.service';
import { CacheKeys } from './cache-keys';

// Mock the ioredis default export (the Redis constructor) so RedisService never
// opens a real socket during these tests. The real client behavior is driven
// per-test via MockedRedis.mockImplementation(() => fakeClient).
jest.mock('ioredis', () => ({ __esModule: true, default: jest.fn() }));

// At runtime `Redis` is the jest.fn() above; cast through `unknown` to reach the
// mock-control methods without lying to the type system.
const MockedRedis = Redis as unknown as jest.Mock;

describe('RedisService', () => {
  const logger = {
    setContext: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };

  function makeClient() {
    return {
      on: jest.fn(),
      connect: jest.fn().mockResolvedValue(undefined),
      get: jest.fn(),
      set: jest.fn().mockResolvedValue('OK'),
      del: jest.fn().mockResolvedValue(1),
      exists: jest.fn().mockResolvedValue(0),
      quit: jest.fn().mockResolvedValue('OK'),
    };
  }

  function build(url?: string) {
    const prev = process.env.REDIS_URL;
    if (url === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = url;
    return Test.createTestingModule({
      providers: [RedisService, { provide: PinoLogger, useValue: logger }],
    })
      .compile()
      .then((m) => {
        process.env.REDIS_URL = prev;
        return m.get(RedisService);
      });
  }

  beforeEach(() => {
    jest.resetAllMocks();
    MockedRedis.mockReset();
    logger.setContext.mockImplementation(() => undefined);
  });

  describe('degraded mode (REDIS_URL unset)', () => {
    it('does not create a client and treats every op as a miss/no-op', async () => {
      const svc = await build(undefined);

      expect(MockedRedis).not.toHaveBeenCalled();
      await expect(svc.get('k')).resolves.toBeNull();
      await expect(svc.set('k', { a: 1 }, 10)).resolves.toBeUndefined();
      await expect(svc.del('k')).resolves.toBeUndefined();
      await expect(svc.exists('k')).resolves.toBe(false);
    });
  });

  describe('with a configured REDIS_URL', () => {
    it('GET returns parsed JSON on a hit', async () => {
      const client = makeClient();
      MockedRedis.mockImplementation(() => client);
      const svc = await build('redis://localhost:6379');

      client.get.mockResolvedValue(JSON.stringify({ id: 'c1' }));
      await expect(svc.get('k')).resolves.toEqual({ id: 'c1' });
    });

    it('GET returns null on a miss', async () => {
      const client = makeClient();
      MockedRedis.mockImplementation(() => client);
      const svc = await build('redis://localhost:6379');

      client.get.mockResolvedValue(null);
      await expect(svc.get('k')).resolves.toBeNull();
    });

    it('GET treats malformed payload as a miss (never throws)', async () => {
      const client = makeClient();
      MockedRedis.mockImplementation(() => client);
      const svc = await build('redis://localhost:6379');

      client.get.mockResolvedValue('{not json');
      await expect(svc.get('k')).resolves.toBeNull();
      expect(logger.warn).toHaveBeenCalled();
    });

    it('GET swallows a Redis error and returns null (fallback to Postgres)', async () => {
      const client = makeClient();
      MockedRedis.mockImplementation(() => client);
      const svc = await build('redis://localhost:6379');

      client.get.mockRejectedValue(new Error('connection refused'));
      await expect(svc.get('k')).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalled();
    });

    it('SET swallows a Redis error (never throws to caller)', async () => {
      const client = makeClient();
      MockedRedis.mockImplementation(() => client);
      const svc = await build('redis://localhost:6379');

      client.set.mockRejectedValue(new Error('write failed'));
      await expect(svc.set('k', { a: 1 }, 30)).resolves.toBeUndefined();
    });

    it('DEL swallows a Redis error so write-path invalidation cannot fail', async () => {
      const client = makeClient();
      MockedRedis.mockImplementation(() => client);
      const svc = await build('redis://localhost:6379');

      client.del.mockRejectedValue(new Error('delete failed'));
      await expect(svc.del('k')).resolves.toBeUndefined();
    });

    it('invalidateConcert dels the list key plus the detail key when an id is given', async () => {
      const client = makeClient();
      MockedRedis.mockImplementation(() => client);
      const svc = await build('redis://localhost:6379');

      await svc.invalidateConcert('c1');

      expect(client.del).toHaveBeenCalledWith([
        CacheKeys.concertList(),
        CacheKeys.concert('c1'),
      ]);
    });

    it('invalidateConcert only dels the list key when no id is given (new concert)', async () => {
      const client = makeClient();
      MockedRedis.mockImplementation(() => client);
      const svc = await build('redis://localhost:6379');

      await svc.invalidateConcert();

      expect(client.del).toHaveBeenCalledWith([CacheKeys.concertList()]);
    });
  });
});
