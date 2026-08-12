import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { loggerConfig } from './common/logger.config';

@Module({
  imports: [LoggerModule.forRoot(loggerConfig), PrismaModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
