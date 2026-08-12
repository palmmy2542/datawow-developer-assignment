"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { useToast } from "@/lib/toast";
import { api, ApiError, type AdminReservation, type Concert } from "@/lib/api";
import { DashboardShell } from "@/components/DashboardShell";
import { StatCard } from "@/components/StatCard";
import { Tabs } from "@/components/Tabs";
import { ConcertCard } from "@/components/ConcertCard";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FormField } from "@/components/FormField";
import { UserIcon, AwardIcon, XCircleIcon, SaveIcon } from "@/components/icons";

export default function AdminConcertsPage() {
  const { session, ready } = useRequireAuth("ADMIN");
  const showToast = useToast();

  const [tab, setTab] = useState<"overview" | "create">("overview");
  const [concerts, setConcerts] = useState<Concert[]>([]);
  const [reservations, setReservations] = useState<AdminReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [concertToDelete, setConcertToDelete] = useState<Concert | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [totalSeats, setTotalSeats] = useState("");
  const [errors, setErrors] = useState<{ name?: string; description?: string; totalSeats?: string }>(
    {},
  );
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const [concertsData, reservationsData] = await Promise.all([
        api.getConcerts(session.token),
        api.getAllReservations(session.token),
      ]);
      setConcerts(concertsData);
      setReservations(reservationsData);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to load concerts.");
    } finally {
      setLoading(false);
    }
  }, [session, showToast]);

  useEffect(() => {
    // Data fetch triggered once auth is ready — legitimate effect use, not derivable state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (ready) load();
  }, [ready, load]);

  const stats = useMemo(
    () => ({
      totalSeats: concerts.reduce((sum, c) => sum + c.totalSeats, 0),
      reserved: reservations.filter((r) => !r.cancelledAt).length,
      cancelled: reservations.filter((r) => r.cancelledAt).length,
    }),
    [concerts, reservations],
  );

  if (!ready) return null;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;

    const seats = Number(totalSeats);
    const nextErrors: typeof errors = {};
    if (!name.trim()) nextErrors.name = "Name is required";
    if (!description.trim()) nextErrors.description = "Description is required";
    if (!Number.isInteger(seats) || seats < 1) nextErrors.totalSeats = "Must be a positive whole number";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setCreating(true);
    try {
      await api.createConcert(session.token, { name, description, totalSeats: seats });
      showToast("Concert created!", "success");
      setName("");
      setDescription("");
      setTotalSeats("");
      setTab("overview");
      await load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not create the concert.");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    if (!session || !concertToDelete) return;
    setDeleting(true);
    try {
      await api.deleteConcert(session.token, concertToDelete.id);
      showToast("Concert deleted.", "success");
      setConcertToDelete(null);
      await load();
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : "Could not delete this concert — it may still have reservations.",
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <DashboardShell shell="ADMIN">
      <h1 className="text-3xl font-semibold sm:text-4xl">{tab === "create" ? "Create" : "Overview"}</h1>

      <div className="mt-6 flex flex-col gap-4 sm:flex-row">
        <StatCard label="Total of seats" value={stats.totalSeats} icon={UserIcon} tone="brand" />
        <StatCard label="Reserve" value={stats.reserved} icon={AwardIcon} tone="success" />
        <StatCard label="Cancel" value={stats.cancelled} icon={XCircleIcon} tone="danger" />
      </div>

      <div className="mt-8">
        <Tabs
          tabs={[
            { key: "overview", label: "Overview" },
            { key: "create", label: "Create" },
          ]}
          active={tab}
          onChange={(key) => setTab(key as "overview" | "create")}
        />
      </div>

      {tab === "overview" ? (
        <div className="mt-6 flex flex-col gap-6">
          {loading ? (
            <p className="text-base text-border-strong">Loading…</p>
          ) : concerts.length === 0 ? (
            <p className="text-base text-border-strong">No concerts yet — use the Create tab.</p>
          ) : (
            concerts.map((concert) => (
              <ConcertCard
                key={concert.id}
                name={concert.name}
                description={concert.description}
                seatsLabel={`${concert.totalSeats - concert.reservedSeats} seats available`}
                action={
                  <button className="btn btn--danger" onClick={() => setConcertToDelete(concert)}>
                    Delete
                  </button>
                }
              />
            ))
          )}
        </div>
      ) : (
        <form onSubmit={handleCreate} noValidate className="card mt-6 flex flex-col gap-6 p-6 sm:p-10">
          <div className="grid gap-6 sm:grid-cols-2">
            <FormField
              label="Concert Name"
              name="name"
              placeholder="Please input concert name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={errors.name}
            />
            <FormField
              label="Total of seat"
              name="totalSeats"
              type="number"
              min={1}
              icon={UserIcon}
              value={totalSeats}
              onChange={(e) => setTotalSeats(e.target.value)}
              error={errors.totalSeats}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="description" className="text-base font-normal">
              Description
            </label>
            <textarea
              id="description"
              placeholder="Please input description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              className={`w-full rounded-[4px] border bg-surface px-3 py-3 text-base outline-none placeholder:text-placeholder focus:ring-2 focus:ring-accent/30 ${
                errors.description ? "border-danger" : "border-border-strong"
              }`}
            />
            {errors.description && <span className="text-xs text-danger">{errors.description}</span>}
          </div>
          <div className="flex justify-end">
            <button type="submit" className="btn btn--primary w-40" disabled={creating}>
              <SaveIcon size={18} />
              {creating ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={!!concertToDelete}
        title={`Are you sure to delete? "${concertToDelete?.name ?? ""}"`}
        onCancel={() => setConcertToDelete(null)}
        onConfirm={handleDelete}
        pending={deleting}
      />
    </DashboardShell>
  );
}
