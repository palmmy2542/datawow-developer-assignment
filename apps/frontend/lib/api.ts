const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

// A 401 means the JWT is no longer valid (expired, rotated, etc.). The auth
// layer registers a handler here so any request — without each caller having
// to check — can clear the stale session and bounce the user back to login.
let unauthorizedHandler: (() => void) | null = null;
export function registerUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string | null } = {},
): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "content-type": "application/json",
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    // A 401 invalidates the session centrally: clear the token so the app no
    // longer appears logged in, then surface the error as usual. The auth
    // layer's handler is responsible for the redirect (via useRequireAuth).
    if (res.status === 401) unauthorizedHandler?.();
    const message = Array.isArray(data?.message)
      ? data.message.join(", ")
      : (data?.message ?? "Something went wrong");
    throw new ApiError(res.status, message);
  }

  return data as T;
}

export type Role = "ADMIN" | "USER";

export interface Concert {
  id: string;
  name: string;
  description: string;
  totalSeats: number;
  reservedSeats: number;
  createdAt: string;
}

export interface Reservation {
  id: string;
  userId: string;
  concertId: string;
  createdAt: string;
  cancelledAt: string | null;
  concert: Concert;
}

export interface AdminReservation extends Reservation {
  user: { id: string; email: string };
}

export const api = {
  register: (email: string, password: string) =>
    request<{ id: string; email: string; role: Role }>("/auth/register", {
      method: "POST",
      body: { email, password },
    }),
  login: (email: string, password: string) =>
    request<{ accessToken: string }>("/auth/login", {
      method: "POST",
      body: { email, password },
    }),
  getConcerts: (token: string) => request<Concert[]>("/concerts", { token }),
  createConcert: (
    token: string,
    data: { name: string; description: string; totalSeats: number },
  ) => request<Concert>("/concerts", { method: "POST", body: data, token }),
  deleteConcert: (token: string, id: string) =>
    request<void>(`/concerts/${id}`, { method: "DELETE", token }),
  reserve: (token: string, concertId: string) =>
    request<Reservation>("/reservations", { method: "POST", body: { concertId }, token }),
  cancelReservation: (token: string, id: string) =>
    request<void>(`/reservations/${id}`, { method: "DELETE", token }),
  getMyReservations: (token: string) => request<Reservation[]>("/reservations/me", { token }),
  getAllReservations: (token: string) =>
    request<AdminReservation[]>("/admin/reservations", { token }),
};
