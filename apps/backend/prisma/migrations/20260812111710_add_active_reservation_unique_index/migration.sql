-- "1 seat per user per concert" applies only to active reservations: a cancelled
-- reservation (cancelledAt IS NOT NULL) must not block re-reserving the same concert.
-- Prisma's schema DSL has no partial-unique-index syntax, so this constraint is
-- hand-written here rather than generated.
CREATE UNIQUE INDEX "Reservation_active_userId_concertId_key" ON "Reservation"("userId", "concertId") WHERE "cancelledAt" IS NULL;
