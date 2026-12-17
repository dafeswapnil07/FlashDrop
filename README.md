# FlashDrop · Concurrency-Safe Flash Sale & Inventory Management Platform

A production-oriented full-stack flash-sale e-commerce platform engineered to prevent overselling, negative inventory, and duplicate orders under hundreds of simultaneous purchase requests.

---

## 1. Architecture & Technology Stack

- **Frontend:** React 19, Vite, React Router, Lucide React icons, custom responsive CSS (`client/`)
- **Backend:** Node.js, Express 4, REST APIs, HS256 JWT authentication, `scrypt` password hashing, rate limiting, security headers (`server/`)
- **Database:** Dual transactional adapter supporting **Node built-in SQLite** (`BEGIN IMMEDIATE`) locally and **PostgreSQL** (`SELECT ... FOR UPDATE` + `pg_advisory_xact_lock`) for cloud deployment on Render / Neon
- **Background Worker:** Periodic reservation expiry worker (`server/src/workers/reservationWorker.js`) with atomic state transitions
- **Testing:** `node:test` + `node:assert/strict` automated suite (`server/tests/concurrency.test.js`) and standalone stress benchmark (`scripts/concurrency-test.js`)

```text
React SPA (Customer & Admin)
   │
   ├── GET  /api/products, /api/flash-sales
   ├── POST /api/reservations            ──▶ Atomic stock -> reserved_stock hold (10 min TTL)
   ├── POST /api/orders (Idempotency-Key)──▶ Transactional lock + idempotency_records + payment gateway
   ├── GET  /api/orders/my-orders        ──▶ Customer order history
   └── /api/admin/*                      ──▶ RBAC Admin Console (Products, Flash Sales, Orders, Logs)
```

---

## 2. How FlashDrop Prevents Overselling & Duplicate Orders

1. **Database-Enforced Invariants**:
   - `products` enforces `CHECK (stock >= 0)`, `CHECK (reserved_stock >= 0)`, and `CHECK (sold_stock >= 0)`.
   - `orders` enforces `UNIQUE (user_id, idempotency_key)`.
2. **Conditional Atomic Updates inside Serialized Transactions**:
   - SQLite opens `BEGIN IMMEDIATE` (with `busy_timeout = 10000`); PostgreSQL locks the product row with `SELECT ... FOR UPDATE`.
   - Stock deduction uses a single conditional SQL update (`WHERE id = ? AND is_active = 1 AND stock >= ?`), eliminating read-then-write race conditions.
3. **Database-Backed Idempotency (`Idempotency-Key`)**:
   - Checked and stored inside `idempotency_records` in the **same transaction** as inventory deduction.
   - Replaying the same key + payload returns the exact original response without deducting stock twice (`409 IDEMPOTENCY_CONFLICT` if reused with a different payload).
4. **Atomic Reservation Expiry Worker**:
   - Releases expired `pending` reservations only when `UPDATE reservations SET status = 'expired' WHERE id = ? AND status = 'pending' AND expires_at <= ?` affects `1` row, guaranteeing concurrent workers never double-release inventory.

---

## 3. Measured Concurrency Stress-Test Results

Measured using `npm run stress` (`scripts/concurrency-test.js`) and `npm test` (`server/tests/concurrency.test.js`):

- **500 simultaneous purchases (100 initial stock):** `100` succeeded (`HTTP 201`), `400` rejected (`HTTP 409 INSUFFICIENT_STOCK`), remaining stock `0`, sold `100` — **694 ms**
- **100 simultaneous purchases (10 initial stock):** `10` succeeded (`HTTP 201`), `90` rejected (`HTTP 409`), remaining stock `0`
- **20 simultaneous retries sharing one `Idempotency-Key`:** `1` order created, all `20` responses identical — **34 ms**
- **Simulated payment failure:** Reserved inventory released back to available stock (`0` sold)
- **2 concurrent expiry workers on 1 expired reservation:** Released exactly `1` time
- **Purchase exceeding available stock:** Rejected with `HTTP 409 Conflict`, stock unchanged

---

## 4. Local Setup & Commands

```bash
# 1. Install backend and frontend dependencies
npm.cmd run install:all

# 2. Run Express API (4000) and Vite React dev server (5173)
npm.cmd run dev

# 3. Run all 8 automated API, RBAC, and concurrency tests
npm.cmd test

# 4. Run standalone 500-concurrent stress benchmark
npm.cmd run stress
```

### Seeded Accounts (Local Development)
- **Admin:** `admin@flashdrop.io` / `FlashDrop@Admin2026`
- **Customer:** `aarav@flashdrop.io` / `Customer@123`

*(Override `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `JWT_SECRET`, and `DATABASE_URL` in Render Environment Variables before deploying publicly.)*

---

## 5. Render Deployment

1. Push `flashdrop/` to a GitHub repository.
2. Connect the repository on **Render** (`render.yaml` is pre-configured):
   - **Build Command:** `npm install --prefix server && npm install --prefix client --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
3. Add `DATABASE_URL` (PostgreSQL), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `JWT_SECRET` in Render's **Environment Variables**.
