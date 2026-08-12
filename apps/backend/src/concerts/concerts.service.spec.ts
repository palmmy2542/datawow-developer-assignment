import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { ConcertsService } from './concerts.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { CacheKeys } from '../redis/cache-keys';
import { Prisma } from '../generated/prisma/client.js';

// A minimal stand-in for RedisService: each method is a jest.fn so individual
// tests can drive hit/miss/error behavior. Defaults model a cache miss so the
// Prisma fallback path runs unless a test overrides get().
function makeCache() {
  return {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
    exists: jest.fn().mockResolvedValue(false),
    invalidateConcert: jest.fn().mockResolvedValue(undefined),
  };
}

describe('ConcertsService', () => {
  let service: ConcertsService;
  const prisma = {
    concert: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
  };
  const logger = {
    setContext: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };
  let cache: ReturnType<typeof makeCache>;

  beforeEach(async () => {
    jest.resetAllMocks();
    cache = makeCache();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConcertsService,
        { provide: PrismaService, useValue: prisma },
        { provide: RedisService, useValue: cache },
        { provide: PinoLogger, useValue: logger },
      ],
    }).compile();

    service = module.get(ConcertsService);
  });

  describe('create', () => {
    it('creates a concert and invalidates the list cache', async () => {
      const dto = { name: 'Show', description: 'desc', totalSeats: 10 };
      prisma.concert.create.mockResolvedValue({
        id: '1',
        ...dto,
        reservedSeats: 0,
      });

      const result = await service.create(dto);

      expect(prisma.concert.create).toHaveBeenCalledWith({ data: dto });
      expect(result).toMatchObject(dto);
      expect(cache.invalidateConcert).toHaveBeenCalledWith();
    });
  });

  describe('findAll (cache-aside)', () => {
    const concerts = [{ id: '1', name: 'A', reservedSeats: 0, totalSeats: 10 }];

    it('cache MISS -> queries Prisma, stores in Redis, returns data', async () => {
      cache.get.mockResolvedValue(null);
      prisma.concert.findMany.mockResolvedValue(concerts);

      const result = await service.findAll();

      expect(cache.get).toHaveBeenCalledWith(CacheKeys.concertList());
      expect(prisma.concert.findMany).toHaveBeenCalledWith({
        orderBy: { createdAt: 'desc' },
      });
      expect(cache.set).toHaveBeenCalledWith(
        CacheKeys.concertList(),
        concerts,
        expect.any(Number),
      );
      expect(result).toBe(concerts);
    });

    it('cache HIT -> returns cached data and does NOT touch Prisma', async () => {
      cache.get.mockResolvedValue(concerts);

      const result = await service.findAll();

      expect(cache.get).toHaveBeenCalledWith(CacheKeys.concertList());
      expect(prisma.concert.findMany).not.toHaveBeenCalled();
      expect(cache.set).not.toHaveBeenCalled();
      expect(result).toBe(concerts);
    });

    // Redis failure is surfaced to this service as a cache miss (null), because
    // RedisService swallows all errors internally (see redis.service.spec.ts).
    // That fallback is therefore exercised by the cache-MISS test above; a
    // throwing `cache.get` is not a contract this service ever observes.
  });

  describe('findOne (cache-aside)', () => {
    const concert = {
      id: '1',
      name: 'A',
      reservedSeats: 0,
      totalSeats: 10,
    };

    it('cache MISS -> queries Prisma, stores in Redis, returns data', async () => {
      cache.get.mockResolvedValue(null);
      prisma.concert.findUnique.mockResolvedValue(concert);

      const result = await service.findOne('1');

      expect(cache.get).toHaveBeenCalledWith(CacheKeys.concert('1'));
      expect(prisma.concert.findUnique).toHaveBeenCalledWith({
        where: { id: '1' },
      });
      expect(cache.set).toHaveBeenCalledWith(
        CacheKeys.concert('1'),
        concert,
        expect.any(Number),
      );
      expect(result).toBe(concert);
    });

    it('cache HIT -> returns cached data and does NOT touch Prisma', async () => {
      cache.get.mockResolvedValue(concert);

      const result = await service.findOne('1');

      expect(prisma.concert.findUnique).not.toHaveBeenCalled();
      expect(cache.set).not.toHaveBeenCalled();
      expect(result).toBe(concert);
    });

    it('throws NotFoundException when the concert does not exist (miss + Prisma null)', async () => {
      cache.get.mockResolvedValue(null);
      prisma.concert.findUnique.mockResolvedValue(null);

      await expect(service.findOne('missing')).rejects.toThrow(
        NotFoundException,
      );
      expect(cache.set).not.toHaveBeenCalled();
    });

    // (Redis failure degrades to a miss inside RedisService; see the findAll
    // block and redis.service.spec.ts for that coverage.)
  });

  describe('remove', () => {
    it('deletes an existing concert and invalidates its cache', async () => {
      prisma.concert.findUnique.mockResolvedValue({ id: '1' });
      prisma.concert.delete.mockResolvedValue({ id: '1' });

      await service.remove('1');

      expect(prisma.concert.delete).toHaveBeenCalledWith({
        where: { id: '1' },
      });
      expect(cache.invalidateConcert).toHaveBeenCalledWith('1');
    });

    it('throws NotFoundException when deleting a missing concert', async () => {
      prisma.concert.findUnique.mockResolvedValue(null);

      await expect(service.remove('missing')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.concert.delete).not.toHaveBeenCalled();
      expect(cache.invalidateConcert).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when the concert still has reservations (FK violation)', async () => {
      prisma.concert.findUnique.mockResolvedValue({ id: '1' });
      prisma.concert.delete.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError(
          'Foreign key constraint failed',
          {
            code: 'P2003',
            clientVersion: '7.9.1',
          },
        ),
      );

      await expect(service.remove('1')).rejects.toThrow(BadRequestException);
      // Failed delete must not invalidate — the row is still present.
      expect(cache.invalidateConcert).not.toHaveBeenCalled();
    });
  });
});
