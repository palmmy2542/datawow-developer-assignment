// Single source of truth for Redis cache keys and TTLs.
//
// Centralizing key construction here is what "centralize the cache keys" means
// in practice: business code never hand-concatenates `"concert:" + id` strings,
// so a key-shape change is a one-line edit instead of a repo-wide search.
//
// Note on the list key: the app has no query params on GET /concerts today, so
// there is exactly one list entry (`default`). If pagination/filter params are
// added later, invalidateConcert()'s single-DEL list strategy should move to a
// version-stamp scheme (e.g. `concerts:list:v{N}:{query}` + INCR on mutation)
// so unknown query-suffixed keys can be retired without SCAN.

export const CacheKeys = {
  concert: (id: string) => `concert:${id}`,
  concertList: (query = '') => `concerts:list:${query || 'default'}`,
} as const;

// TTLs in seconds. Kept short: cached `reservedSeats` is display-only, so a
// stale "1 seat left" is harmless (the reservation endpoint re-checks capacity
// atomically in Postgres), but we still want it to refresh promptly.
export const CacheTtl = {
  concert: 60,
  concertList: 30,
} as const;
