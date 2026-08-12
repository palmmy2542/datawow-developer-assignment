"use client";

import { useCallback, useEffect, useState } from "react";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { useToast } from "@/lib/toast";
import { api, ApiError, type AdminReservation } from "@/lib/api";
import { DashboardShell } from "@/components/DashboardShell";

interface AuditRow {
  key: string;
  timestamp: string;
  username: string;
  concertName: string;
  action: "Reserve" | "Cancel";
}

export default function AdminAuditPage() {
  const { session, ready } = useRequireAuth("ADMIN");
  const showToast = useToast();

  const [reservations, setReservations] = useState<AdminReservation[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      setReservations(await api.getAllReservations(session.token));
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load the audit log.");
    } finally {
      setLoading(false);
    }
  }, [session, showToast]);

  useEffect(() => {
    // Data fetch triggered once auth is ready — legitimate effect use, not derivable state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (ready) load();
  }, [ready, load]);

  if (!ready) return null;

  // The backend stores one row per reservation (createdAt + nullable cancelledAt).
  // Figma's audit table shows one row per *event* instead — split each cancelled
  // reservation into its Reserve and Cancel moments so the table reads the same way.
  const rows: AuditRow[] = reservations
    .flatMap((r): AuditRow[] => {
      const shared = { username: r.user.email, concertName: r.concert.name };
      const events: AuditRow[] = [
        { key: `${r.id}-reserve`, timestamp: r.createdAt, action: "Reserve", ...shared },
      ];
      if (r.cancelledAt) {
        events.push({ key: `${r.id}-cancel`, timestamp: r.cancelledAt, action: "Cancel", ...shared });
      }
      return events;
    })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return (
    <DashboardShell shell="ADMIN">
      <h1 className="text-3xl font-semibold sm:text-4xl">History</h1>

      <div className="mt-8 overflow-x-auto">
        {loading ? (
          <p className="text-base text-border-strong">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="text-base text-border-strong">No reservations have been made yet.</p>
        ) : (
          <table className="w-full min-w-[40rem] border-collapse overflow-hidden rounded-[4px] border border-border-strong text-left text-sm">
            <thead>
              <tr className="bg-black/[0.02]">
                <th className="border-b border-border-strong px-3 py-2.5 font-semibold">Date time</th>
                <th className="border-b border-l border-border-strong px-3 py-2.5 font-semibold">
                  Username
                </th>
                <th className="border-b border-l border-border-strong px-3 py-2.5 font-semibold">
                  Concert name
                </th>
                <th className="border-b border-l border-border-strong px-3 py-2.5 font-semibold">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td className="border-t border-border-strong px-3 py-2.5">
                    {new Date(row.timestamp).toLocaleString()}
                  </td>
                  <td className="border-t border-l border-border-strong px-3 py-2.5">{row.username}</td>
                  <td className="border-t border-l border-border-strong px-3 py-2.5">
                    {row.concertName}
                  </td>
                  <td className="border-t border-l border-border-strong px-3 py-2.5">{row.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </DashboardShell>
  );
}
