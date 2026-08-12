import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { ReservationsService } from './reservations.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { Prisma } from '../generated/prisma/client.js';

describe('ReservationsService', () => {
  let service: ReservationsService;
  const tx = {
    concert: { findUnique: jest.fn(), update: jest.fn() },
    reservation: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    $executeRaw: jest.fn(),
  };
  const prisma = {
    $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(tx)),
    reservation: { findMany: jest.fn() },
  };
  const logger = {
    setContext: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };
  const cache = {
    invalidateConcert: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
      fn(tx),
    );
    cache.invalidateConcert.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReservationsService,
        { provide: PrismaService, useValue: prisma },
        { provide: RedisService, useValue: cache },
        { provide: PinoLogger, useValue: logger },
      ],
    }).compile();

    service = module.get(ReservationsService);
  });

  describe('create', () => {
    it('reserves a seat when capacity is available and invalidates the concert cache', async () => {
      tx.concert.findUnique.mockResolvedValue({
        id: 'c1',
        totalSeats: 10,
        reservedSeats: 3,
      });
      tx.$executeRaw.mockResolvedValue(1);
      tx.reservation.create.mockResolvedValue({
        id: 'r1',
        userId: 'u1',
        concertId: 'c1',
      });

      const result = await service.create('u1', 'c1');

      expect(result).toMatchObject({ id: 'r1' });
      expect(tx.reservation.create).toHaveBeenCalledWith({
        data: { userId: 'u1', concertId: 'c1' },
      });
      // Invalidated only after the transaction committed.
      expect(cache.invalidateConcert).toHaveBeenCalledWith('c1');
    });

    it('rejects when the concert does not exist and does NOT invalidate', async () => {
      tx.concert.findUnique.mockResolvedValue(null);

      await expect(service.create('u1', 'missing')).rejects.toThrow(
        NotFoundException,
      );
      expect(tx.$executeRaw).not.toHaveBeenCalled();
      expect(cache.invalidateConcert).not.toHaveBeenCalled();
    });

    it('rejects when the concert is full (atomic UPDATE affects 0 rows) and does NOT invalidate', async () => {
      tx.concert.findUnique.mockResolvedValue({
        id: 'c1',
        totalSeats: 1,
        reservedSeats: 1,
      });
      tx.$executeRaw.mockResolvedValue(0);

      await expect(service.create('u1', 'c1')).rejects.toThrow(
        BadRequestException,
      );
      expect(tx.reservation.create).not.toHaveBeenCalled();
      expect(cache.invalidateConcert).not.toHaveBeenCalled();
    });

    it('rejects a duplicate active reservation (unique constraint violation) and does NOT invalidate', async () => {
      tx.concert.findUnique.mockResolvedValue({
        id: 'c1',
        totalSeats: 10,
        reservedSeats: 3,
      });
      tx.$executeRaw.mockResolvedValue(1);
      tx.reservation.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '7.9.1',
        }),
      );

      await expect(service.create('u1', 'c1')).rejects.toThrow(
        BadRequestException,
      );
      expect(cache.invalidateConcert).not.toHaveBeenCalled();
    });

    // A Redis outage during invalidation can't reach this service as a throw:
    // RedisService.invalidateConcert -> del swallows all errors (covered in
    // redis.service.spec.ts), so a reservation can never fail because Redis is
    // unavailable. The committed-then-invalidate ordering is tested above.
  });

  describe('cancel', () => {
    it('cancels an owned, active reservation, frees the seat, and invalidates the concert cache', async () => {
      tx.reservation.findUnique.mockResolvedValue({
        id: 'r1',
        userId: 'u1',
        concertId: 'c1',
        cancelledAt: null,
      });
      tx.$executeRaw.mockResolvedValue(1);

      await service.cancel('u1', 'r1');

      expect(tx.concert.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { reservedSeats: { decrement: 1 } },
      });
      expect(cache.invalidateConcert).toHaveBeenCalledWith('c1');
    });

    it('rejects cancelling a reservation that does not exist and does NOT invalidate', async () => {
      tx.reservation.findUnique.mockResolvedValue(null);

      await expect(service.cancel('u1', 'missing')).rejects.toThrow(
        NotFoundException,
      );
      expect(tx.$executeRaw).not.toHaveBeenCalled();
      expect(cache.invalidateConcert).not.toHaveBeenCalled();
    });

    it("rejects cancelling another user's reservation and does NOT invalidate", async () => {
      tx.reservation.findUnique.mockResolvedValue({
        id: 'r1',
        userId: 'someone-else',
        concertId: 'c1',
        cancelledAt: null,
      });

      await expect(service.cancel('u1', 'r1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(tx.$executeRaw).not.toHaveBeenCalled();
      expect(cache.invalidateConcert).not.toHaveBeenCalled();
    });

    it('rejects cancelling an already-cancelled reservation (atomic UPDATE affects 0 rows) and does NOT invalidate', async () => {
      tx.reservation.findUnique.mockResolvedValue({
        id: 'r1',
        userId: 'u1',
        concertId: 'c1',
        cancelledAt: new Date(),
      });
      tx.$executeRaw.mockResolvedValue(0);

      await expect(service.cancel('u1', 'r1')).rejects.toThrow(
        BadRequestException,
      );
      expect(tx.concert.update).not.toHaveBeenCalled();
      expect(cache.invalidateConcert).not.toHaveBeenCalled();
    });
  });
  describe('cancel → create', () => {
    it('allows the user to reserve the same concert again after cancellation', async () => {
      // 1. Existing active reservation
      tx.reservation.findUnique.mockResolvedValue({
        id: 'r1',
        userId: 'u1',
        concertId: 'c1',
        cancelledAt: null,
      });

      // 2. Cancel succeeds
      tx.$executeRaw.mockResolvedValue(1);

      await service.cancel('u1', 'r1');

      expect(tx.concert.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: { reservedSeats: { decrement: 1 } },
      });

      // 3. Concert has capacity again
      tx.concert.findUnique.mockResolvedValue({
        id: 'c1',
        totalSeats: 10,
        reservedSeats: 3,
      });

      tx.$executeRaw.mockResolvedValue(1);

      // 4. New reservation succeeds
      tx.reservation.create.mockResolvedValue({
        id: 'r2',
        userId: 'u1',
        concertId: 'c1',
        cancelledAt: null,
      });

      const result = await service.create('u1', 'c1');

      expect(result).toMatchObject({
        id: 'r2',
        userId: 'u1',
        concertId: 'c1',
      });

      expect(tx.reservation.create).toHaveBeenCalledWith({
        data: {
          userId: 'u1',
          concertId: 'c1',
        },
      });
    });
  });
});
