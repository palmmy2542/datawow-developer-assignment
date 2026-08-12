import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis, { type RedisOptions } from 'ioredis';
import { PinoLogger } from 'nestjs-pino';
import { CacheKeys } from './cache-keys';

// Redis is a cache-aside optimization layered on top of PostgreSQL, which
// remains the only source of truth. Every method here is designed so that a
// Redis outage degrades to "cache miss" / "no-op" rather than failing the
// request: reads fall back to Prisma, and write-path invalidation never throws
// back into business logic (so a reservation can never fail just because Redis
// is down). See README "Redis failure behavior".
//
// Two layers of defense make that true:
//  1. Connection/command timeouts bound how long any Redis call can hang.
//  2. Every public method wraps its client call in try/catch and logs via the
//     structured PinoLogger, returning a safe fallback (null for get, void for
//     set/del) on any error — including malformed JSON, which is treated as a
//     cache miss rather than a 500.
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  // Undefined when REDIS_URL is not configured (e.g. unit tests, or an env that
  // intentionally runs Postgres-only). All ops short-circuit to a no-op/miss,
  // which is exactly the "Redis unavailable" fallback path.
  private readonly client?: Redis;
  private readonly enabled: boolean;

  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(RedisService.name);

    const url = process.env.REDIS_URL;
    this.enabled = !!url;
    if (!url) {
      // Not an error: the app is fully functional without Redis. Logged at info
      // so operators can see cache is intentionally disabled.
      this.logger.info('redis.disabled (REDIS_URL not set)');
      return;
    }

    this.client = new Redis(url, this.buildOptions());

    // ioredis emits 'error' for async connection errors; without a listener
    // Node would treat it as an unhandled exception and crash the process. We
    // log and let the reconnect strategy / command timeouts handle recovery.
    this.client.on('error', (err) => {
      this.logger.error(
        { err: err.message, code: (err as NodeJS.ErrnoException).code },
        'redis.connection.error',
      );
    });
    this.client.on('connect', () =>
      this.logger.info('redis.connection.established'),
    );
    this.client.on('reconnecting', (delay: number) =>
      this.logger.info({ delay }, 'redis.connection.reconnecting'),
    );
    this.client.on('end', () => this.logger.warn('redis.connection.closed'));
  }

  private buildOptions(): RedisOptions {
    return {
      // Bound latency so a wedged Redis can't stall a request indefinitely.
      connectTimeout: 2000,
      commandTimeout: 1000,
      // Give up on a command after a couple of reconnect attempts so callers
      // hit the try/catch fallback quickly instead of queuing forever.
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      retryStrategy: (times) => Math.min(times * 200, 1000),
    };
  }

  async onModuleInit() {
    if (!this.client) return;
    // readyCheck happens lazily; force a connect here so connection problems
    // surface at boot rather than on the first request. A failure is logged by
    // the 'error' handler above but must not prevent the app from starting —
    // Postgres-only mode still serves every endpoint.
    try {
      await this.client.connect().catch(() => {
        /* surfaced via 'error' event */
      });
    } catch {
      /* surfaced via 'error' event */
    }
  }

  async onModuleDestroy() {
    if (!this.client) return;
    try {
      await this.client.quit();
    } catch {
      // best-effort teardown
    }
  }

  // Returns parsed cached value, or null on miss / error / malformed payload.
  // A corrupted cache entry behaves like a cache miss, never a 500.
  async get<T>(key: string): Promise<T | null> {
    if (!this.client) return null;
    try {
      const raw = await this.client.get(key);
      if (raw === null) {
        this.logger.debug({ key }, 'redis.cache.miss');
        return null;
      }
      try {
        const parsed = JSON.parse(raw) as T;
        this.logger.debug({ key }, 'redis.cache.hit');
        return parsed;
      } catch {
        // Malformed entry — treat as a miss and let the caller recompute and
        // overwrite it, rather than poisoning the endpoint.
        this.logger.warn({ key }, 'redis.cache.malformed');
        return null;
      }
    } catch (e) {
      this.logFailure('get', key, e);
      return null;
    }
  }

  // Best-effort write; never throws to the caller (a failed write just means
  // the next read misses, which is correct).
  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (!this.client) return;
    try {
      const serialized = JSON.stringify(value);
      // EX + SET = atomic SET-with-TTL, so the key can never linger without an
      // expiry if the process dies between SET and EXPIRE.
      await this.client.set(key, serialized, 'EX', ttlSeconds);
    } catch (e) {
      this.logFailure('set', key, e);
    }
  }

  // Best-effort delete; never throws. Critical for the reservation path: a
  // Redis outage during invalidation must not turn a successful reservation
  // into a failed HTTP response.
  async del(...keys: string[]): Promise<void> {
    if (!this.client || keys.length === 0) return;
    try {
      await this.client.del(keys);
      this.logger.debug({ keys }, 'redis.cache.invalidated');
    } catch (e) {
      this.logFailure('del', keys.join(','), e);
    }
  }

  async exists(key: string): Promise<boolean> {
    if (!this.client) return false;
    try {
      const result = await this.client.exists(key);
      return result === 1;
    } catch (e) {
      this.logFailure('exists', key, e);
      return false;
    }
  }

  // Centralized concert-cache invalidation. Both the concert detail key and the
  // (single, query-less) list key can be affected by a reservation or a concert
  // mutation, so callers say "invalidate the concert cache" once instead of
  // scattering del(...) calls with hand-built keys across the services.
  //
  // `concertId` is optional because a newly created concert has no stale detail
  // entry yet — only the shared list needs busting in that case.
  async invalidateConcert(concertId?: string): Promise<void> {
    const keys = [CacheKeys.concertList()];
    if (concertId) keys.push(CacheKeys.concert(concertId));
    await this.del(...keys);
  }

  private logFailure(op: string, key: string, e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    this.logger.error({ op, key, err: message }, 'redis.operation.error');
  }
}
