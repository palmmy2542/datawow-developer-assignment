import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { CacheKeys, CacheTtl } from '../redis/cache-keys';
import { CreateConcertDto } from './dto/create-concert.dto';
import { Prisma, type Concert } from '../generated/prisma/client.js';

@Injectable()
export class ConcertsService {
  constructor(
    private prisma: PrismaService,
    private readonly cache: RedisService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(ConcertsService.name);
  }

  async create(dto: CreateConcertDto) {
    const concert = await this.prisma.concert.create({ data: dto });
    // A new concert changes the list (and only the list — there's no stale
    // detail entry for it yet). Invalidate after the write committed.
    await this.cache.invalidateConcert();
    this.logger.info(
      { concertId: concert.id, totalSeats: concert.totalSeats },
      'concert.created',
    );
    return concert;
  }

  // Cache-aside: Redis -> Prisma on miss -> repopulate Redis. The list carries
  // `reservedSeats`, but that field is display-only — a reservation re-checks
  // capacity atomically in Postgres, so a stale cached count can never cause
  // overselling. TTL is short (see CacheTtl) and the list is also explicitly
  // invalidated on any concert/reservation mutation.
  async findAll(): Promise<Concert[]> {
    const key = CacheKeys.concertList();
    const cached = await this.cache.get<Concert[]>(key);
    if (cached) return cached;

    const concerts = await this.prisma.concert.findMany({
      orderBy: { createdAt: 'desc' },
    });
    await this.cache.set(key, concerts, CacheTtl.concertList);
    return concerts;
  }

  async findOne(id: string): Promise<Concert> {
    const key = CacheKeys.concert(id);
    const cached = await this.cache.get<Concert>(key);
    if (cached) return cached;

    const concert = await this.prisma.concert.findUnique({ where: { id } });
    if (!concert) {
      this.logger.warn({ concertId: id }, 'concert.find.notFound');
      throw new NotFoundException('Concert not found');
    }
    await this.cache.set(key, concert, CacheTtl.concert);
    return concert;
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
    // Bust both the deleted concert's detail entry and the list. Only after the
    // delete succeeded — a failed delete must not leave the cache inconsistent
    // with the still-present row.
    await this.cache.invalidateConcert(id);
    this.logger.info({ concertId: id }, 'concert.deleted');
  }
}
