import { randomUUID } from 'node:crypto';
import type { Params } from 'nestjs-pino';

// Structured (JSON) request logs with a per-request trace id: pino-http
// generates/reuses one `traceId` per request and binds it into every log line
// emitted during that request — including calls made from deep inside a
// service — via its own AsyncLocalStorage context, so no manual threading of
// a request id through method signatures is needed to make logs traceable.
export const loggerConfig: Params = {
  pinoHttp: {
    level: process.env.LOG_LEVEL ?? 'info',
    genReqId: (req, res) => {
      const header = req.headers['x-request-id'];
      const id = (Array.isArray(header) ? header[0] : header) ?? randomUUID();
      res.setHeader('x-request-id', id);
      return id;
    },
    customAttributeKeys: { reqId: 'traceId' },
    // Without this, pino-http only threads the request id through the
    // (rather large) serialized `req` object bound to the completion log
    // line — every other log call made during the request would carry no
    // trace field at all. quietReqLogger makes it bind a lean top-level
    // `traceId` instead, which is what makes mid-request service logs
    // (e.g. reservation.created) actually traceable back to one request.
    quietReqLogger: true,
    redact: {
      paths: ['req.headers.authorization', 'req.headers.cookie'],
      remove: true,
    },
    transport:
      process.env.NODE_ENV === 'production'
        ? undefined
        : {
            target: 'pino-pretty',
            options: { singleLine: true, colorize: true },
          },
  },
};
