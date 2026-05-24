# Allo Health — Inventory Reservations

Take-home project: a multi-warehouse inventory system with **checkout reservations**. When a customer proceeds to checkout, stock is held for **10 minutes**. If payment succeeds, the reservation is confirmed and stock is permanently decremented. If payment fails, the user cancels, or the timer expires, the hold is released and units become available again.

## Live demo

> **Add your deployed URL here after publishing to Vercel.**

Example: `https://your-app.vercel.app`

---

## Features

- Product catalog with **available stock per warehouse**
- **Reserve** → checkout page with live countdown
- **Confirm purchase** / **Cancel** with UI updates (no manual refresh)
- User-visible **409** (insufficient stock) and **410** (reservation expired)
- **Concurrency-safe** reservations (atomic Postgres + Redis distributed locks)
- **Idempotency** on reserve and confirm (`Idempotency-Key` header)
- Automatic reservation **expiry** (cron + lazy cleanup)

---

## Stack

| Layer | Technology |
|--------|----------------|
| Framework | Next.js 16 (App Router), TypeScript |
| Database | PostgreSQL (hosted — Neon, Supabase, etc.) |
| ORM | Prisma 6 |
| Cache / locks | Upstash Redis (`@upstash/redis`, `@upstash/lock`) |
| Validation | Zod |
| UI | Tailwind CSS, shadcn-style components |

---

## Prerequisites

- Node.js 20+
- A **hosted** PostgreSQL database (not SQLite)
- An [Upstash Redis](https://console.upstash.com) database (free tier)

---

## Environment variables

Copy the example file and fill in your values:

```bash
cp .env.example .env
```

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | PostgreSQL connection string (`?sslmode=require` for most hosts) |
| `UPSTASH_REDIS_REST_URL` | Yes (production) | Upstash REST API URL |
| `UPSTASH_REDIS_REST_TOKEN` | Yes (production) | Upstash REST API token |
| `CRON_SECRET` | Yes (production) | Random string; protects `/api/cron/release-expired` |

> **Security:** `.env` is gitignored. Only `.env.example` (empty placeholders) is committed. Never commit real credentials.

Verify Redis after starting the dev server:

```text
GET http://localhost:3000/api/health
```

Expected when configured correctly:

```json
{
  "redis": {
    "configured": true,
    "connected": true,
    "message": "Upstash Redis is connected and read/write works"
  }
}
```

---

## Run locally

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` with your `DATABASE_URL`, Upstash credentials, and a `CRON_SECRET`.

### 3. Apply database migrations

First time (creates tables):

```bash
npx prisma migrate dev
```

Or, if migrations already exist:

```bash
npx prisma migrate deploy
```

### 4. Seed sample data

```bash
npm run db:seed
```

This creates:

- **Warehouses:** East Coast DC (`EAST`), West Coast DC (`WEST`)
- **Products:** Organic Cotton Tee, Trail Running Shoes, Stainless Water Bottle
- **Low stock for testing:** Trail Running Shoes @ EAST has **only 1 unit** (useful for 409 / concurrency demos)

### 5. Start the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Other useful commands

```bash
npm run build          # Production build
npm run db:studio      # Prisma Studio (browse DB)
npm run lint           # ESLint
```

---

## Using the app

1. Open the **product catalog** (`/`).
2. Click **Reserve** on a product/warehouse with available stock.
3. On the **checkout** page (`/checkout/[id]`):
   - Watch the **countdown** (10-minute TTL).
   - **Confirm purchase** — permanently decrements stock.
   - **Cancel** — releases the hold immediately.
4. Open a second browser while a reservation is **pending** on the last unit — you should see **409** / “not enough stock” (the hold is working).

---

## API reference

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/products` | List products with stock per warehouse |
| `GET` | `/api/warehouses` | List warehouses |
| `GET` | `/api/reservations/:id` | Get reservation (checkout UI) |
| `POST` | `/api/reservations` | Reserve units — **409** if insufficient stock |
| `POST` | `/api/reservations/:id/confirm` | Confirm — **410** if expired |
| `POST` | `/api/reservations/:id/release` | Cancel / release early |
| `GET` | `/api/health` | Redis connectivity check |
| `GET` | `/api/cron/release-expired` | Release expired reservations (cron) |

### Reserve (example)

```bash
curl -X POST http://localhost:3000/api/reservations \
  -H "Content-Type: application/json" \
  -d '{"productId":"<id>","warehouseId":"<id>","quantity":1}'
```

### Idempotency (bonus)

Send the same header on retries:

```bash
curl -X POST http://localhost:3000/api/reservations \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: my-unique-key-123" \
  -d '{"productId":"<id>","warehouseId":"<id>","quantity":1}'
```

A retry with the same key returns the **original** response without creating a second reservation.

Supported on:

- `POST /api/reservations`
- `POST /api/reservations/:id/confirm`

---

## How concurrency is handled

Two layers ensure correctness under load:

### 1. Redis distributed lock (`lib/lock.ts`)

Before reserve/confirm/release, the app acquires an Upstash lock:

- Reserve: `inventory:{productId}:{warehouseId}`
- Confirm / release: `reservation:{id}`

This serializes critical sections across **multiple Vercel serverless instances**.

### 2. Atomic SQL `UPDATE` (`lib/inventory.ts`)

Stock is reserved with a single conditional update (source of truth):

```sql
UPDATE "Inventory"
SET "reservedUnits" = "reservedUnits" + $qty
WHERE "productId" = $pid
  AND "warehouseId" = $wid
  AND "totalUnits" - "reservedUnits" >= $qty
```

If **zero rows** are updated → **409 Conflict**.

Two simultaneous requests for the last unit cannot both succeed, even without Redis (Postgres enforces it). Redis reduces contention and ordering issues at scale.

---

## How idempotency is implemented

When `Idempotency-Key` is present:

1. Check Redis for a cached response (`idempotency:{method}:{path}:{key}`), TTL 24 hours.
2. If missing, acquire a short-lived `processing` key (`SET NX`).
3. Run the handler once, store `{ statusCode, body }` in Redis.
4. Concurrent duplicates wait and receive the same cached response.

If Upstash is not configured, responses fall back to the Postgres `IdempotencyRecord` table (local dev without Redis).

---

## Reservation expiry (production)

Expired `PENDING` reservations must release `reservedUnits` back to available stock. This app uses **three mechanisms**:

| Mechanism | When | Where |
|-----------|------|--------|
| **Vercel Cron** | Once per day (Hobby limit) | `vercel.json` → `GET /api/cron/release-expired` at `0 0 * * *` (midnight UTC) |
| **Lazy cleanup** | Before product list / new reserve | `lib/expiry.ts` inside the same DB transaction |
| **Read / confirm path** | On `GET` reservation or confirm if past `expiresAt` | Returns **410** and releases stock |

### Cron setup

1. Set `CRON_SECRET` in Vercel environment variables.
2. Vercel Cron calls `/api/cron/release-expired` with `Authorization: Bearer <CRON_SECRET>`.
3. The route releases all `PENDING` reservations where `expiresAt < now()`.

**Vercel Hobby:** cron jobs can only run **once per day** (not every minute). The schedule in `vercel.json` is `0 0 * * *` (daily). **Timely expiry does not depend on cron** — lazy cleanup runs whenever someone loads products or reserves, and checkout polling detects expiry within seconds. The daily cron is a safety net for abandoned reservations with no traffic.

On **Vercel Pro**, you can change the schedule to `*/5 * * * *` (every 5 minutes) or `* * * * *` (every minute) if desired.

---

## Deploy to Vercel

1. Push this repo to GitHub (public).
2. Import the project in [Vercel](https://vercel.com).
3. Add environment variables (same as `.env.example`).
4. Set **Build Command**:

   ```bash
   npx prisma migrate deploy && npm run build
   ```

5. Deploy, then **seed production once** (from your machine with production `DATABASE_URL`):

   ```bash
   npm run db:seed
   ```

6. Cron is configured in `vercel.json` (daily on Hobby; see expiry section above).
7. Update the **Live demo** URL at the top of this README.

---

## Trade-offs & what I’d improve with more time

| Decision | Why |
|----------|-----|
| Conditional `UPDATE` + Redis lock | DB guarantees correctness; Redis orders cross-instance work |
| 10-minute reservation TTL | Matches the exercise spec; configurable in `lib/validations.ts` |
| Lazy expiry + cron | Stock stays accurate without relying only on cron |
| Redis idempotency with Postgres fallback | Production-ready retries; local dev works without Upstash |
| Polling on checkout (5s) | Simple sync after expiry; no WebSockets |
| No authentication | Out of scope for the take-home |

**With more time:** automated concurrency tests, clearer UI when stock is held by another checkout, metrics on 409/410 rates, and an admin view of active reservations.

---

## Project structure

```text
app/
  api/                    # REST API routes
  checkout/[id]/          # Checkout UI
  page.tsx                # Product catalog
components/               # React UI (catalog, checkout)
lib/
  inventory.ts            # Reserve, confirm, release
  expiry.ts               # Expired reservation cleanup
  lock.ts                 # Upstash distributed locks
  idempotency.ts          # Idempotency-Key handling
  redis.ts                # Upstash Redis client
prisma/
  schema.prisma           # Data model
  seed.ts                 # Sample data
  migrations/             # SQL migrations
```

---

## Manual tests

### Concurrency (last unit)

1. Seed the database (`npm run db:seed`).
2. Reserve **Trail Running Shoes @ East Coast DC** in browser 1.
3. Try the same in browser 2 → expect **409**.
4. Cancel in browser 1 → browser 2 should be able to reserve after refresh.

### Idempotency

```powershell
$headers = @{
  "Content-Type" = "application/json"
  "Idempotency-Key" = "test-key-123"
}
$body = '{"productId":"<PRODUCT_ID>","warehouseId":"<WAREHOUSE_ID>","quantity":1}'

$r1 = Invoke-RestMethod -Method POST -Uri http://localhost:3000/api/reservations -Headers $headers -Body $body
$r2 = Invoke-RestMethod -Method POST -Uri http://localhost:3000/api/reservations -Headers $headers -Body $body

# Same reservation ID both times:
$r1.reservation.id -eq $r2.reservation.id
```

Get IDs from `GET /api/products` or `npm run db:studio`.

---

## License

Private take-home submission for Allo Engineering.
