import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { ReservationsService } from './reservations.service';
import { PrismaService } from '../prisma/prisma.service';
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

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
      fn(tx),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReservationsService,
        { provide: PrismaService, useValue: prisma },
        { provide: PinoLogger, useValue: logger },
      ],
    }).compile();

    service = module.get(ReservationsService);
  });

  describe('create', () => {
    it('reserves a seat when capacity is available', async () => {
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
    });

    it('rejects when the concert does not exist', async () => {
      tx.concert.findUnique.mockResolvedValue(null);

      await expect(service.create('u1', 'missing')).rejects.toThrow(
        NotFoundException,
      );
      expect(tx.$executeRaw).not.toHaveBeenCalled();
    });

    it('rejects when the concert is full (atomic UPDATE affects 0 rows)', async () => {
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
    });

    it('rejects a duplicate active reservation (unique constraint violation)', async () => {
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
    });
  });

  describe('cancel', () => {
    it('cancels an owned, active reservation and frees the seat', async () => {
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
    });

    it('rejects cancelling a reservation that does not exist', async () => {
      tx.reservation.findUnique.mockResolvedValue(null);

      await expect(service.cancel('u1', 'missing')).rejects.toThrow(
        NotFoundException,
      );
      expect(tx.$executeRaw).not.toHaveBeenCalled();
    });

    it("rejects cancelling another user's reservation", async () => {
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
    });

    it('rejects cancelling an already-cancelled reservation (atomic UPDATE affects 0 rows)', async () => {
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
    });
  });
});
