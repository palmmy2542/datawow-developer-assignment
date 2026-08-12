import { Injectable, NotFoundException } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { PrismaService } from '../prisma/prisma.service';
import { CreateConcertDto } from './dto/create-concert.dto';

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
    await this.prisma.concert.delete({ where: { id } });
    this.logger.info({ concertId: id }, 'concert.deleted');
  }
}
