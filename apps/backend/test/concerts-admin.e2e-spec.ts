import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { Role } from '../src/generated/prisma/enums.js';

// Pins down the auth matrix on an admin-only endpoint: the JwtAuthGuard on the
// controller must reject a missing token with 401 before anything else, and
// the RolesGuard must reject a USER token with 403, while an ADMIN token
// succeeds. This guards against a regression that accidentally widens
// `DELETE /concerts/:id` (e.g. dropping @Roles, or letting the client dictate
// its own role) — the worst-case outcome for this app being a regular user
// deleting concerts.
describe('Admin-only concert delete — auth matrix (e2e, real Postgres)', () => {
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

  it('returns 401 without a token, 403 with a USER token, and 204 with an ADMIN token', async () => {
    const concert = await prisma.concert.create({
      data: {
        name: `Admin Delete Matrix ${runId}`,
        description: 'e2e auth matrix on DELETE /concerts/:id',
        totalSeats: 10,
      },
    });

    // Provision a regular USER and a seeded ADMIN directly (there is no public
    // way to create an admin — by design), then log in to obtain real signed
    // tokens so the full JwtStrategy path is exercised, not bypassed.
    const userEmail = `e2e-admin-matrix-user-${runId}@test.com`;
    const adminEmail = `e2e-admin-matrix-admin-${runId}@test.com`;
    const password = 'password123';
    const passwordHash = await bcrypt.hash(password, 10);

    await prisma.user.create({ data: { email: userEmail, passwordHash, role: Role.USER } });
    await prisma.user.create({ data: { email: adminEmail, passwordHash, role: Role.ADMIN } });

    const userLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: userEmail, password });
    const adminLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: adminEmail, password });
    const userToken = userLogin.body.accessToken as string;
    const adminToken = adminLogin.body.accessToken as string;

    // 401 — no Authorization header at all (JwtAuthGuard rejects first).
    const noTokenRes = await request(app.getHttpServer()).delete(
      `/concerts/${concert.id}`,
    );
    expect(noTokenRes.status).toBe(401);

    // 403 — authenticated, but the role is USER (RolesGuard rejects).
    const userRes = await request(app.getHttpServer())
      .delete(`/concerts/${concert.id}`)
      .set('authorization', `Bearer ${userToken}`);
    expect(userRes.status).toBe(403);

    // The USER attempt must not have deleted it.
    const stillPresent = await prisma.concert.findUnique({
      where: { id: concert.id },
    });
    expect(stillPresent).not.toBeNull();

    // 204 — ADMIN may delete.
    const adminRes = await request(app.getHttpServer())
      .delete(`/concerts/${concert.id}`)
      .set('authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(204);

    const gone = await prisma.concert.findUnique({
      where: { id: concert.id },
    });
    expect(gone).toBeNull();
  });
});
