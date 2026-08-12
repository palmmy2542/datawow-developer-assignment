# Free Concert Tickets

A full-stack take-home: admins list free concerts with a fixed seat count, users
reserve one seat per concert, and no amount of concurrent clicking ever
overbooks a show.

- Frontend: `apps/frontend` — Next.js (App Router) + Tailwind CSS v4
- Backend: `apps/backend` — NestJS + Prisma (Postgres)

## Setup

Requires Docker and Docker Compose. From the repo root, set an admin password
(there is no default — the backend refuses to seed without one):

```bash
cp .env.example .env   # then edit .env and set ADMIN_PASSWORD and JWT_SECRET
docker compose up --build
```

Both `ADMIN_PASSWORD` (seeds the admin account) and `JWT_SECRET` (signs auth
tokens) are required — `docker compose up` refuses to start without them.

This starts the stack. **Access the app through Nginx** (the local CDN
simulation entry point):

| Service  | URL (host)            | Notes                                         |
| -------- | --------------------- | --------------------------------------------- |
| nginx    | http://localhost:8080 | Browser entry point; caches `/_next/static/*` |
| frontend | (internal only)       | Reached via Nginx; not published to host      |
| backend  | http://localhost:3001 | Published for direct API debugging            |
| postgres | localhost:5432        |                                               |

On first boot the backend container runs `prisma migrate deploy` and then
seeds one fixed admin account:

```
email:    admin@example.com
password: <your ADMIN_PASSWORD>
```

(Override the email too with an `ADMIN_EMAIL` env var on the `backend`
service if you want.)

> **Changing `ADMIN_PASSWORD` later has no effect on an existing database.**
> The seed uses `upsert({ update: {} })` so it only creates the admin on first
> run; on a database that already has the admin row the password is left
> untouched. To rotate the admin password against a persisted Postgres volume,
> drop/recreate the admin row (or wipe the volume) and re-seed.

Everyone else signs up as a regular user through the app itself — there is no
public way to create an admin account, by design (see Architecture below).

### Running without Docker

```bash
# 1. Start Postgres and Redis only
docker compose up -d postgres
docker compose up -d redis

# 2. Backend
cd apps/backend
npm install
cp .env.example .env   # DATABASE_URL + JWT_SECRET + ADMIN_PASSWORD
npx prisma migrate deploy
npm run build && npm run prisma:seed
npm run start:dev

# 3. Frontend (separate terminal)
cd apps/frontend
npm install
npm run dev
```

## Architecture

```
apps/
  frontend/          Next.js App Router, client components + fetch
    app/              routes: /, /login, /signup, /concerts,
                       /admin/concerts, /admin/audit
    components/        SidebarNav, DashboardShell, ConcertCard, ConfirmDialog,
                       StatCard, Tabs, AuthSplitLayout, FormField, icons
    lib/               api.ts (fetch wrapper), auth.tsx (session context,
                       JWT stored in localStorage), toast.tsx, useRequireAuth.ts
  backend/
    src/
      auth/            register/login, JwtStrategy, JwtAuthGuard, RolesGuard
      concerts/        CRUD, ADMIN-gated create/delete, any-authenticated read
      reservations/    reserve/cancel/history + admin audit trail
      prisma/          PrismaService (driver-adapter client) + seed script
      common/          global HTTP exception filter
```

**Auth.** JWT (`{ sub, role }`) returned from `POST /auth/login`, sent back as
an `Authorization: Bearer` header. `role` is never accepted from the client —
`POST /auth/register` always creates a `USER`; the only `ADMIN` account is the
seeded one. The frontend's "Select Access Level" screen is purely a UI
routing aid (it just changes the login page's heading/copy) — the server
determines the real role from the database on every request.

**One account, two shells.** The seeded admin can browse `/concerts` the same
way a regular user does ("Switch to user" in the admin sidebar) — this works
without any backend change because `GET /concerts` already accepts either
role. The reverse link, "Switch to Admin", only renders in the user sidebar
when the signed-in account's JWT role is already `ADMIN` — a plain `USER`
never sees it, and the backend's `RolesGuard` would 403 the admin-only routes
regardless of what the UI shows. Reserve/cancel controls are hidden (shown as
"Read-only") when an admin is viewing `/concerts`, since `POST /reservations`,
`DELETE /reservations/:id`, and `GET /reservations/me` all require the exact
role `USER` — an admin token is rejected there by design, so the UI doesn't
offer an action that would just come back as a 403.

**No overbooking, no locks.** A reservation write is a single statement,
inside a transaction with the `Reservation` insert:

```sql
UPDATE "Concert" SET "reservedSeats" = "reservedSeats" + 1
WHERE id = $1 AND "reservedSeats" < "totalSeats"
```

Postgres executes that `UPDATE` atomically per row; if 0 rows are affected,
the concert was full and the transaction aborts with a 400. No
`SELECT ... FOR UPDATE`, no application-level locking. See
[`reservations.service.ts`](apps/backend/src/reservations/reservations.service.ts).

**One seat per user per concert** is enforced twice: once in application
logic, and again at the database level via a partial unique index —
`UNIQUE (userId, concertId) WHERE cancelledAt IS NULL` (hand-written in the
migration; Prisma's schema DSL can't express a partial index). "Partial"
matters here: a _cancelled_ reservation must not block re-reserving the same
concert, so only active reservations are covered by the constraint.

**Cancellation is a soft delete** (`cancelledAt` timestamp, row kept) so the
admin audit trail and a user's personal history both show cancelled
reservations, not just active ones.

**Logging & tracing.** Every backend log line is structured JSON (via
`nestjs-pino`), and every log line produced while handling a given HTTP
request — from deep inside a service, from the global exception filter, from
the final access-log line — carries the same `traceId`, with no manual
threading of a request id through method signatures required (`nestjs-pino`
propagates it via `AsyncLocalStorage`; see
[`common/logger.config.ts`](apps/backend/src/common/logger.config.ts)). The
same id is echoed back as an `x-request-id` response header, so a caller
reporting "this request failed" can hand back one value that's directly
`grep`-able in the logs. `Authorization`/`Cookie` headers are stripped from
logs entirely (never just masked). In development, logs render pretty via
`pino-pretty`; in production (`NODE_ENV=production`) they're single-line
JSON, ready for a log aggregator. Example (one request, two log lines):

```json
{"traceId":"1f0e...","context":"AuthService","email":"a@test.com","msg":"auth.login.invalidCredentials"}
{"traceId":"1f0e...","context":"HttpExceptionFilter","method":"POST","url":"/auth/login","status":401,"msg":"Invalid credentials"}
```

**Local CDN simulation.** The Docker stack puts Nginx (`nginx:1.27`) in front
of the app as a reverse proxy + edge cache on `http://localhost:8080`. It caches
only Next.js static assets (`/_next/static/*`, GET/HEAD, 1h TTL) and exposes the
result via an `X-Cache: HIT|MISS|BYPASS` header. API requests (`/api/*`) are
reverse-proxied to the backend (prefix stripped) and are **never** cached — the
Redis application cache (e.g. for `GET /concerts`) is intentionally left intact.
This is a local demonstration of an edge layer, not a production CDN.

**Prisma 7 note.** This project uses Prisma's newer `prisma-client`
generator with the `pg` driver adapter (`@prisma/adapter-pg`) rather than the
classic query-engine binary client — the generator is configured with
`moduleFormat = "cjs"` and the client is generated into `src/generated/prisma`
so it compiles as an ordinary part of the Nest build (see
`prisma/schema.prisma`).

## Libraries

**Backend:** NestJS, Prisma + `@prisma/adapter-pg` (Postgres driver adapter),
`@nestjs/jwt` + `@nestjs/passport` + `passport-jwt` (auth), `bcrypt`
(password hashing), `class-validator` / `class-transformer` (DTO
validation), `nestjs-pino` + `pino-http` (structured/traceable logging,
`pino-pretty` in dev only), Jest + Supertest (tests).

**Frontend:** Next.js, React, Tailwind CSS v4. No extra runtime
dependencies — no form library, no state-management library, no UI kit; the
app's scope doesn't need them.

## Tests

```bash
cd apps/backend

npm test        # unit tests (mocked Prisma) — auth, concerts, reservations
npm run test:e2e   # integration tests against a real Postgres instance
```

**Frontend** (`apps/frontend`, Vitest + Testing Library / jsdom):

```bash
cd apps/frontend

npm test           # run tests once (vitest run)
npm run test:watch # watch mode
```

`test:e2e` requires Postgres to be reachable (`docker compose up -d postgres`
is enough — it doesn't need the backend/frontend containers running). It
exercises the full HTTP stack, including the concurrency guarantee: it fires
1000 simultaneous `POST /reservations` requests at a 10-seat concert and
asserts exactly 10 succeed and 990 are rejected as full, then confirms the
same for a user double-reserving the same concert. (User provisioning for
that test is batched — see the comment in
[`reservations.e2e-spec.ts`](apps/backend/test/reservations.e2e-spec.ts) —
but the reservation burst itself is a single unbatched `Promise.all`, since
that's the actual property under test.)

## Known issues

- **No personal reservation-history page.** `GET /reservations/me` exists on
  the backend and is covered by its unit tests, but there's no dedicated
  frontend view for it — the Figma flow doesn't include a screen for it, and
  a user's active/cancelled state is already visible per-concert on
  `/concerts` (Reserve vs. Cancel button). Revisit if a full history view is
  wanted later.

## Bonus: Theory Questions

### Performance Optimization

The right tool depends on where the bottleneck actually is — applying a
technique before its inflection point is wasted complexity. The progression, in
rough order of when each pays off:

1. **Database indexes first.** Cheapest, highest-leverage win. This project
   indexes `Concert.createdAt` (list ordering), `Reservation.userId` and
   `Reservation.concertId` (history lookups by user / by concert). This matters
   the moment any table grows past a few thousand rows; without indexes every
   list/history query degrades to a sequential scan.
2. **Query optimization.** Before reaching for infrastructure, remove N+1s and
   avoid fetching unused columns. Here `findMine`/`findAll` use `include` (a
   single join), not per-row lookups, and the admin view `select`s only
   `{ id, email }` from `User` rather than the whole row.
3. **Application caching (Redis, cache-aside).** Worth it once a read-heavy
   endpoint (`GET /concerts`) starts dominating load. This project does exactly
   that — short-TTL entries, invalidated on any concert/reservation mutation.
   Cached `reservedSeats` is display-only, so a stale count can never oversell:
   the reservation endpoint always re-checks capacity atomically in Postgres.
   Caching earlier than this is premature — Postgres + indexes already serve a
   small dataset in single-digit milliseconds.
4. **CDN for static assets.** Once users are geographically distributed, a CDN
   cuts TTFB for `/_next/static/*` and images. This project simulates that with
   Nginx (see Local CDN simulation above) — the point where it matters is when
   your edge is far from your origin, not when traffic is low and local.
5. **Horizontal scaling.** Last resort, after the above are exhausted. The app
   is stateless (JWT + Postgres as shared state), so it scales horizontally
   without code changes; add pagination before scaling, or each instance still
   returns unbounded result sets.

### Concurrency Control

The invariant: with 1,000 concurrent users and 10 available seats, at most 10
reservations succeed. The implementation guarantees this with **two
complementary database-level mechanisms**, neither of which trusts application
logic:

1. **Atomic conditional UPDATE for capacity** (prevents overbooking). The seat
   increment is a single statement inside the reservation transaction:

   ```sql
   UPDATE "Concert" SET "reservedSeats" = "reservedSeats" + 1
   WHERE id = $1 AND "reservedSeats" < "totalSeats"
   ```

   PostgreSQL takes an exclusive row lock on the `Concert` row, so concurrent
   transactions **serialize on that row**: each one re-evaluates the `WHERE`
   against the value committed by the prior transaction. The 11th transaction
   observes `reservedSeats = 10`, fails `10 < 10`, updates 0 rows, and the
   service returns 400. No `SELECT ... FOR UPDATE` or application-level lock is
   needed — the conditional `UPDATE` _is_ the lock. This is an instance of
   optimistic concurrency done right: the guard and the mutation are one
   statement, so there's no read-modify-write window to race in.

2. **Partial unique index for one-seat-per-user** (prevents duplicates). A
   database constraint, not an application check:

   ```sql
   UNIQUE ("userId", "concertId") WHERE "cancelledAt" IS NULL
   ```

   The `WHERE cancelledAt IS NULL` is essential: a _cancelled_ reservation must
   not block re-booking the same concert, so only active reservations are
   covered. If two concurrent requests for the same user+concert both pass the
   capacity UPDATE, the second INSERT hits this index and raises `P2002`; that
   error rolls the whole transaction back (including the seat increment), so a
   failed duplicate can never leak an incremented seat count.

Cancellation is symmetric: an atomic conditional UPDATE on `cancelledAt`
(`WHERE cancelledAt IS NULL`) ensures only one concurrent cancel wins, so a seat
is never double-freed.

No Redis lock or message queue is necessary at this scale — Postgres' row-level
locking is sufficient, and adding one would be distributed-systems complexity
for a problem a single conditional statement already solves. The e2e suite
proves all three properties (no overbooking at 1000→10, duplicate rejection,
no double-free at 50 concurrent cancels).
