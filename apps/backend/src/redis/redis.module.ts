import { Global, Module } from '@nestjs/common';
import { RedisService } from './redis.service';

// Global so feature modules can inject RedisService without each importing
// this module — mirrors how PrismaModule is set up. RedisService itself decides
// at construction time (from REDIS_URL) whether it actually talks to Redis or
// runs in degraded no-op mode, so importing the module never forces a Redis
// dependency on the test/runtime environment.
@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
