import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

// Runs `fn` over `items` concurrently, but in batches: at this test's scale,
// throwing everything at one ephemeral test server via a single Promise.all
// exhausts sockets and fails with ECONNRESET — a limit of the test harness,
// not of the app's atomic-UPDATE concurrency guarantee that's actually under
// test. Each batch is still fully concurrent, which is what matters for that.
async function runBatched<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += batchSize) {
    const batch = items.slice(start, start + batchSize);
    results.push(
      ...(await Promise.all(batch.map((item, i) => fn(item, start + i)))),
    );
  }
  return results;
}

describe('Reservations concurrency (e2e, real Postgres)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const runId = Date.now();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    await app.listen(0);

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('never overbooks under concurrent reservation attempts', async () => {
    const TOTAL_SEATS = 10;
    const CONCURRENT_USERS = 1000;

    const concert = await prisma.concert.create({
      data: {
        name: `Concurrency Test ${runId}`,
        description: 'e2e no-overbooking check',
        totalSeats: TOTAL_SEATS,
      },
    });

    // Provisioning is independent per user, so run it concurrently rather than
    // one-at-a-time — a sequential loop (each round trip including a bcrypt
    // hash) would be the slow part, not the reservation burst below that this
    // test actually exists to check.
    const BATCH_SIZE = 100;
    const tokens = await runBatched(
      Array.from({ length: CONCURRENT_USERS }, (_, i) => i),
      BATCH_SIZE,
      async (i) => {
        const email = `e2e-conc-${runId}-${i}@test.com`;
        await request(app.getHttpServer())
          .post('/auth/register')
          .send({ email, password: 'password123' });
        const res = await request(app.getHttpServer())
          .post('/auth/login')
          .send({ email, password: 'password123' });
        return res.body.accessToken as string;
      },
    );

    // Each 100-wide batch is still a genuine concurrent burst against the same
    // concert row — the atomic UPDATE has to hold up within every batch, and
    // the running seat count it checks is real DB state shared across
    // batches, so exhausting all 10 seats partway through is exactly the
    // scenario this test is proving out.
    const responses = await runBatched(tokens, BATCH_SIZE, (token) =>
      request(app.getHttpServer())
        .post('/reservations')
        .set('authorization', `Bearer ${token}`)
        .send({ concertId: concert.id }),
    );

    const succeeded = responses.filter((r) => r.status === 201).length;
    const rejected = responses.filter((r) => r.status === 400).length;

    expect(succeeded).toBe(TOTAL_SEATS);
    expect(rejected).toBe(CONCURRENT_USERS - TOTAL_SEATS);

    const finalConcert = await prisma.concert.findUniqueOrThrow({
      where: { id: concert.id },
    });
    expect(finalConcert.reservedSeats).toBe(TOTAL_SEATS);
  }, 120000);

  it('rejects a second reservation by the same user for the same concert', async () => {
    const concert = await prisma.concert.create({
      data: {
        name: `Duplicate Test ${runId}`,
        description: 'e2e duplicate-reservation check',
        totalSeats: 10,
      },
    });
    const email = `e2e-dup-${runId}@test.com`;
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password: 'password123' });
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'password123' });
    const token = login.body.accessToken;

    const first = await request(app.getHttpServer())
      .post('/reservations')
      .set('authorization', `Bearer ${token}`)
      .send({ concertId: concert.id });
    const second = await request(app.getHttpServer())
      .post('/reservations')
      .set('authorization', `Bearer ${token}`)
      .send({ concertId: concert.id });

    expect(first.status).toBe(201);
    expect(second.status).toBe(400);
  });

  it('allows the same user to reserve again after cancelling', async () => {
    const concert = await prisma.concert.create({
      data: {
        name: `Re-reservation Test ${runId}`,
        description: 'e2e cancel and reserve again check',
        totalSeats: 1,
      },
    });

    const email = `e2e-rereserve-${runId}@test.com`;

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password: 'password123' });

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'password123' });

    const token = login.body.accessToken as string;

    // First reservation
    const first = await request(app.getHttpServer())
      .post('/reservations')
      .set('authorization', `Bearer ${token}`)
      .send({ concertId: concert.id });

    expect(first.status).toBe(201);

    const firstReservationId = first.body.id as string;

    let currentConcert = await prisma.concert.findUniqueOrThrow({
      where: { id: concert.id },
    });

    expect(currentConcert.reservedSeats).toBe(1);

    // Cancel the first reservation
    const cancelled = await request(app.getHttpServer())
      .delete(`/reservations/${firstReservationId}`)
      .set('authorization', `Bearer ${token}`);

    expect(cancelled.status).toBe(204);

    currentConcert = await prisma.concert.findUniqueOrThrow({
      where: { id: concert.id },
    });

    expect(currentConcert.reservedSeats).toBe(0);

    // Reserve the same concert again
    const second = await request(app.getHttpServer())
      .post('/reservations')
      .set('authorization', `Bearer ${token}`)
      .send({ concertId: concert.id });

    expect(second.status).toBe(201);

    const secondReservationId = second.body.id as string;

    // It must create a new reservation, not reuse the cancelled one.
    expect(secondReservationId).not.toBe(firstReservationId);

    currentConcert = await prisma.concert.findUniqueOrThrow({
      where: { id: concert.id },
    });

    expect(currentConcert.reservedSeats).toBe(1);
  }, 30000);

  it('never double-frees a seat under concurrent cancel attempts on the same reservation', async () => {
    const concert = await prisma.concert.create({
      data: {
        name: `Cancel Race Test ${runId}`,
        description: 'e2e double-cancel check',
        totalSeats: 5,
      },
    });
    const email = `e2e-cancel-race-${runId}@test.com`;
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password: 'password123' });
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'password123' });
    const token = login.body.accessToken;

    const reserved = await request(app.getHttpServer())
      .post('/reservations')
      .set('authorization', `Bearer ${token}`)
      .send({ concertId: concert.id });
    const reservationId = reserved.body.id as string;

    // 50 concurrent DELETEs against the same reservation — only one may
    // actually free the seat; the rest must see it as already cancelled.
    const CONCURRENT_CANCELS = 50;
    const responses = await runBatched(
      Array.from({ length: CONCURRENT_CANCELS }, (_, i) => i),
      CONCURRENT_CANCELS,
      () =>
        request(app.getHttpServer())
          .delete(`/reservations/${reservationId}`)
          .set('authorization', `Bearer ${token}`),
    );

    const succeeded = responses.filter((r) => r.status === 204).length;
    const rejected = responses.filter((r) => r.status === 400).length;

    expect(succeeded).toBe(1);
    expect(rejected).toBe(CONCURRENT_CANCELS - 1);

    const finalConcert = await prisma.concert.findUniqueOrThrow({
      where: { id: concert.id },
    });
    expect(finalConcert.reservedSeats).toBe(0);
  }, 30000);
});
