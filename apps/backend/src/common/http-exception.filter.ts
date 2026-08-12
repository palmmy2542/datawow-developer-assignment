import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { PinoLogger } from 'nestjs-pino';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(HttpExceptionFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const body =
      exception instanceof HttpException ? exception.getResponse() : null;

    const message =
      typeof body === 'string'
        ? body
        : ((body as { message?: string | string[] })?.message ??
          'Internal server error');

    // No explicit trace id here: PinoLogger's context is bound via
    // AsyncLocalStorage per request (see logger.config.ts), so `traceId`
    // already lands on this line automatically — the same one on the
    // request's other service logs and the final "request completed" line.
    const logPayload = { method: req.method, url: req.url, status };
    if (status >= 500) {
      this.logger.error(
        {
          ...logPayload,
          err:
            exception instanceof Error
              ? exception
              : new Error(String(exception)),
        },
        'Unhandled exception',
      );
    } else {
      this.logger.warn(logPayload, message as string);
    }

    res.status(status).json({
      statusCode: status,
      message,
    });
  }
}
