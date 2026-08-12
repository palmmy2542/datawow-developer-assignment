# Local CDN simulation (Nginx reverse proxy + cache)

This documents a **local development CDN simulation** built with Nginx running in
Docker. It is **not** a production CDN and does not use any cloud CDN
(CloudFront, Cloud CDN, Cloudflare, etc.). Nginx here plays the *role* of a CDN
edge node: a single entry point that reverse-proxies the frontend and backend
and caches static assets.

## Architecture

```
                         Browser
                            |
                            v
            +-------------------------------+
            |  Nginx :8080  (entry point)   |
            |  reverse proxy + edge cache   |
            +---------------+---------------+
                            |
        +-------------------+-------------------+
        | /_next/static/*                      | /api/*
        v   (GET/HEAD cached, 1h TTL)          v   (never cached)
  frontend:3000                          backend:3001
  (Next.js)                              (NestJS) --> Redis (app cache)
                                                   --> PostgreSQL
```

- All non-static frontend routes (`/`, `/login`, `/register`, `/concerts`, ...)
  are proxied to Next.js (`frontend:3000`) **without** caching.
- `/_next/static/*` is proxied to Next.js and **cached** by Nginx.
- `/api/*` is proxied to the backend (`backend:3001`), with the `/api` prefix
  stripped, **without** caching. Redis remains responsible for application-level
  caching (e.g. `GET /concerts`).
- Containers talk to each other by Docker service name (`frontend`, `backend`),
  never `localhost`.

## Start the stack

From the repo root (requires Docker + Docker Compose, and a `.env` with
`ADMIN_PASSWORD`):

```bash
docker compose up --build
```

Then open the application **through Nginx**:

```
http://localhost:8080
```

The frontend container is not published to the host on purpose — Nginx is the
single browser entry point. The backend remains reachable directly on
`http://localhost:3001` for ad-hoc API debugging (e.g. to observe the Redis
application cache independently of the Nginx edge cache).

## What is cached vs. bypassed

| Path                  | Method        | Behavior                                  | `X-Cache` |
| --------------------- | ------------- | ----------------------------------------- | --------- |
| `/_next/static/*`     | GET / HEAD    | **Cached** by Nginx, 1h TTL               | `MISS` then `HIT` |
| `/_next/static/*`     | POST/PUT/...  | Not cached (`proxy_cache_methods GET HEAD`) | `BYPASS`  |
| `/api/*`              | any           | Proxied to backend, **never cached**       | `BYPASS`  |
| `/`, `/login`, ...    | any           | Proxied to Next.js (HTML), **never cached**| `BYPASS`  |

Cache key: `$scheme$request_method$host$request_uri` — query strings are part of
the key, so differing query strings never collide. Responses carrying an
`Authorization` header are never stored (`proxy_no_cache`).

## Verify HIT / MISS

Pick any static asset referenced by the page, e.g.:

```bash
# First request: populates the cache
curl -I http://localhost:8080/_next/static/chunks/main.js
# -> X-Cache: MISS

# Second request: served from Nginx cache
curl -I http://localhost:8080/_next/static/chunks/main.js
# -> X-Cache: HIT
```

(Tip: open `http://localhost:8080` in a browser, open DevTools → Network, and
copy the path of any request under `/_next/static/`. Chunk names are
content-hashed and change between builds.)

You can discover a real asset path without a browser:

```bash
curl -s http://localhost:8080/ \
  | grep -oE '/_next/static/[^"]+' | head
```

### Verify the API is never cached

```bash
curl -I http://localhost:8080/api/concerts     # not authenticated -> 401, but:
# -> X-Cache: BYPASS   (on every request)
```

### Verify POST is never cached

```bash
curl -I -X POST http://localhost:8080/_next/static/chunks/main.js
# -> X-Cache: BYPASS
```

## Clear the Nginx cache

The cache lives in the persistent named volume `nginx_cache`. To clear it:

```bash
# Stop the stack and remove the cache volume only:
docker compose down
docker volume rm assignment_nginx_cache

# (postgres data is untouched — that's a separate volume.)
```

For a quick in-place purge without removing other volumes, you can also empty the
cache dir from inside the container and reload:

```bash
docker compose exec nginx sh -c 'rm -rf /var/cache/nginx/cdn/* && nginx -s reload'
```

## Trade-offs & production notes

- The 1h TTL on `/_next/static/*` is a **deliberate** local-demo override
  (`proxy_ignore_headers Cache-Control Expires`). It is safe here because
  Next.js itself marks these assets `public, immutable`. In production you would
  normally **respect** the origin `Cache-Control` instead of forcing a TTL.
- Only `GET`/`HEAD` on `/_next/static/*` is cacheable. HTML pages, API
  responses, and all other methods are never cached.
- This setup intentionally does **not** move the Redis application cache into
  Nginx. Redis still owns `GET /concerts` caching; Nginx only owns static-asset
  edge caching.
- Nginx `enableCors` is not required on the backend because the browser now
  talks same-origin to Nginx for `/api` (no cross-origin request).
