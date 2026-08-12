import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client.js';

@Injectable()
export class ReservationsService {
  constructor(
    private prisma: PrismaService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(ReservationsService.name);
  }

  async create(userId: string, concertId: string) {
    return this.prisma.$transaction(async (tx) => {
      const concert = await tx.concert.findUnique({ where: { id: concertId } });
      if (!concert) {
        this.logger.warn(
          { userId, concertId },
          'reservation.create.concertNotFound',
        );
        throw new NotFoundException('Concert not found');
      }

      const updated = await tx.$executeRaw`
        UPDATE "Concert" SET "reservedSeats" = "reservedSeats" + 1
        WHERE id = ${concertId} AND "reservedSeats" < "totalSeats"
      `;
      if (updated === 0) {
        this.logger.warn(
          { userId, concertId },
          'reservation.create.concertFull',
        );
        throw new BadRequestException('Concert is full');
      }

      try {
        const reservation = await tx.reservation.create({
          data: { userId, concertId },
        });
        this.logger.info(
          { userId, concertId, reservationId: reservation.id },
          'reservation.created',
        );
        return reservation;
      } catch (e) {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === 'P2002'
        ) {
          this.logger.warn(
            { userId, concertId },
            'reservation.create.duplicate',
          );
          throw new BadRequestException('You already reserved this concert');
        }
        throw e;
      }
    });
  }

  async cancel(userId: string, reservationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: reservationId },
      });
      if (!reservation) {
        this.logger.warn(
          { userId, reservationId },
          'reservation.cancel.notFound',
        );
        throw new NotFoundException('Reservation not found');
      }
      if (reservation.userId !== userId) {
        this.logger.warn(
          { userId, reservationId, ownerId: reservation.userId },
          'reservation.cancel.forbidden',
        );
        throw new ForbiddenException('Not your reservation');
      }

      // Atomic conditional UPDATE (mirrors the seat-increment guard in
      // `create`): two concurrent cancels for the same reservation must not
      // both pass, or the seat below gets decremented twice for one cancellation.
      const cancelled = await tx.$executeRaw`
        UPDATE "Reservation" SET "cancelledAt" = now()
        WHERE id = ${reservationId} AND "cancelledAt" IS NULL
      `;
      if (cancelled === 0) {
        this.logger.warn(
          { userId, reservationId },
          'reservation.cancel.alreadyCancelled',
        );
        throw new BadRequestException('Reservation already cancelled');
      }

      await tx.concert.update({
        where: { id: reservation.concertId },
        data: { reservedSeats: { decrement: 1 } },
      });
      this.logger.info(
        { userId, reservationId, concertId: reservation.concertId },
        'reservation.cancelled',
      );
    });
  }

  findMine(userId: string) {
    return this.prisma.reservation.findMany({
      where: { userId },
      include: { concert: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  findAll() {
    return this.prisma.reservation.findMany({
      include: { concert: true, user: { select: { id: true, email: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }
}
