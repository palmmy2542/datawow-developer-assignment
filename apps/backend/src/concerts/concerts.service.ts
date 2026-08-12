import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { PrismaService } from '../prisma/prisma.service';
import { CreateConcertDto } from './dto/create-concert.dto';
import { Prisma } from '../generated/prisma/client.js';

@Injectable()
export class ConcertsService {
  constructor(
    private prisma: PrismaService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(ConcertsService.name);
  }

  async create(dto: CreateConcertDto) {
    const concert = await this.prisma.concert.create({ data: dto });
    this.logger.info(
      { concertId: concert.id, totalSeats: concert.totalSeats },
      'concert.created',
    );
    return concert;
  }

  findAll() {
    return this.prisma.concert.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async remove(id: string) {
    const concert = await this.prisma.concert.findUnique({ where: { id } });
    if (!concert) {
      this.logger.warn({ concertId: id }, 'concert.delete.notFound');
      throw new NotFoundException('Concert not found');
    }
    try {
      await this.prisma.concert.delete({ where: { id } });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2003'
      ) {
        this.logger.warn({ concertId: id }, 'concert.delete.hasReservations');
        throw new BadRequestException(
          'Concert has reservations and cannot be deleted',
        );
      }
      throw e;
    }
    this.logger.info({ concertId: id }, 'concert.deleted');
  }
}
