import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { Logger, PinoLogger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/http-exception.filter';

async function bootstrap() {
  // bufferLogs holds Nest's own startup logs until the pino logger below is
  // attached, so they come out as structured JSON too instead of the default
  // console logger.
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  // Restrict CORS to known origins rather than reflecting any Origin header.
  // CORS_ORIGINS is comma-separated; unset falls back to the local dev origins
  // (Next.js dev server + the Nginx entry point). Same-origin requests through
  // Nginx never trigger CORS at all — this only governs direct cross-origin
  // browser access to the backend port.
  const corsOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim())
    : ['http://localhost:3000', 'http://localhost:8080'];
  app.enableCors({ origin: corsOrigins });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // PinoLogger is transient-scoped (each injection site gets its own instance
  // for setContext), so it must be resolved rather than fetched with get().
  app.useGlobalFilters(new HttpExceptionFilter(await app.resolve(PinoLogger)));
  await app.listen(process.env.PORT ?? 3001);
}
bootstrap();
