import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { AuthModule } from './auth/auth.module';
import { ConcertsModule } from './concerts/concerts.module';
import { ReservationsModule } from './reservations/reservations.module';
import { loggerConfig } from './common/logger.config';

@Module({
  imports: [
    LoggerModule.forRoot(loggerConfig),
    PrismaModule,
    RedisModule,
    AuthModule,
    ConcertsModule,
    ReservationsModule,
  ],
})
export class AppModule {}
