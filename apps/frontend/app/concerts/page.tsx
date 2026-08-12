"use client";

import { useCallback, useEffect, useState } from "react";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { useToast } from "@/lib/toast";
import { api, ApiError, type Concert, type Reservation } from "@/lib/api";
import { DashboardShell } from "@/components/DashboardShell";
import { ConcertCard } from "@/components/ConcertCard";

export default function ConcertsPage() {
  const { session, ready } = useRequireAuth();
  const showToast = useToast();
  const isAdminViewing = session?.role === "ADMIN";

  const [concerts, setConcerts] = useState<Concert[]>([]);
  const [myReservations, setMyReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      if (isAdminViewing) {
        setConcerts(await api.getConcerts(session.token));
      } else {
        const [concertsData, reservationsData] = await Promise.all([
          api.getConcerts(session.token),
          api.getMyReservations(session.token),
        ]);
        setConcerts(concertsData);
        setMyReservations(reservationsData.filter((r) => !r.cancelledAt));
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load concerts.");
    } finally {
      setLoading(false);
    }
  }, [session, showToast, isAdminViewing]);

  useEffect(() => {
    // Data fetch triggered once auth is ready — legitimate effect use, not derivable state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (ready) load();
  }, [ready, load]);

  if (!ready) return null;

  const reservationFor = (concertId: string) =>
    myReservations.find((r) => r.concertId === concertId);

  const handleReserve = async (concertId: string) => {
    if (!session) return;
    setPendingId(concertId);
    try {
      await api.reserve(session.token, concertId);
      showToast("Seat reserved!", "success");
      await load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not reserve this concert.");
    } finally {
      setPendingId(null);
    }
  };

  const handleCancel = async (reservationId: string) => {
    if (!session) return;
    setPendingId(reservationId);
    try {
      await api.cancelReservation(session.token, reservationId);
      showToast("Reservation cancelled.", "success");
      await load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not cancel this reservation.");
    } finally {
      setPendingId(null);
    }
  };

  return (
    <DashboardShell shell="USER">
      <h1 className="text-3xl font-semibold sm:text-4xl">Concerts</h1>

      {isAdminViewing && (
        <p className="mt-3 text-sm text-border-strong">
          You&apos;re viewing this as an administrator — browsing only, reservations are made from a
          user account.
        </p>
      )}

      <div className="mt-8 flex flex-col gap-6">
        {loading ? (
          <p className="text-base text-border-strong">Loading…</p>
        ) : concerts.length === 0 ? (
          <p className="text-base text-border-strong">No concerts have been listed yet.</p>
        ) : (
          concerts.map((concert) => {
            const reservation = reservationFor(concert.id);
            const seatsLeft = concert.totalSeats - concert.reservedSeats;
            const isFull = seatsLeft <= 0;
            const isPending = pendingId === concert.id || pendingId === reservation?.id;

            return (
              <ConcertCard
                key={concert.id}
                name={concert.name}
                description={concert.description}
                seatsLabel={`${seatsLeft} seats available`}
                action={
                  isAdminViewing ? (
                    <span className="btn btn--ghost cursor-default opacity-60">Read-only</span>
                  ) : reservation ? (
                    <button
                      className="btn btn--danger"
                      disabled={isPending}
                      onClick={() => handleCancel(reservation.id)}
                    >
                      {isPending ? "Cancelling…" : "Cancel"}
                    </button>
                  ) : (
                    <button
                      className="btn btn--primary"
                      disabled={isFull || isPending}
                      onClick={() => handleReserve(concert.id)}
                    >
                      {isFull ? "Fully booked" : isPending ? "Reserving…" : "Reserve"}
                    </button>
                  )
                }
              />
            );
          })
        )}
      </div>
    </DashboardShell>
  );
}
