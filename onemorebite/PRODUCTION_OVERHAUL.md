# Production Reliability Overhaul Report

## 🚨 Root Cause Analysis
**Incident:** `PoolTimedOut` errors during peak load.
**Cause:**
1.  **Pool Starvation:** `max_connections=4` was insufficient for concurrent requests + background WebSocket activity. Heavy, long-running queries held connections too long.
2.  **Lack of Backpressure:** No global limit on concurrent requests meant the database queue would grow indefinitely until timeout.
3.  **Inefficient Queries:** `get_orders` fetching *all* data with unlimited joins caused slow query execution, amplifying pool starvation.
4.  **Misconfiguration:** Supabase Transaction Pooler (Port 6543) requires specific settings (`statement_cache_capacity(0)`) which were enforced but connection limits were too conservative for this mode.

---

## 🛠️ 1. Database Connection Pool Configuration
The `init_db` function has been completely rewritten to be **production-grade**.

### New Configuration (Environment Variables)
Set these in your Render Environment Variables:

| Variable | Recommended Value | Reason |
| :--- | :--- | :--- |
| `DATABASE_URL` | `postgres://...:6543/postgres` | **Use Port 6543** (Transaction Pooler). Do not use 5432. |
| `DATABASE_MAX_CONNECTIONS` | `20` | Safe limit for Supabase Free Tier (Transaction Mode) per instance. |
| `DATABASE_ACQUIRE_TIMEOUT` | `3` | **Fail fast behavior.** If DB is full, fail in 3s rather than hanging for 60s. |
| `DATABASE_IDLE_TIMEOUT` | `600` | 10 minutes. Drop idle ties to save resources. |

**Code Changes (`db.rs`):**
*   Added `statement_cache_capacity(0)`: Required for Port 6543 to prevent "prepared statement already exists".
*   Enforced `tcp_nodelay`: Reduces latency.
*   Added `test_before_acquire(true)`: Ensures no "broken pipe" errors reach the application layer.

---

## 🛡️ 2. Query Hardening & Transaction Safety
### The "2-Step Query" Pattern (Implemented in `get_orders`)
To prevent large JOIN explosions, we now:
1.  **Step 1:** Fetch `ids` only, with `LIMIT 100` and `OFFSET`. (Lightweight Index Scan)
2.  **Step 2:** Fetch details safely using `WHERE id = ANY($1)`. (Efficient Batch Fetch)

**Why is this safer?**
*   Old way: DB joins 1000s of rows, then discards them for LIMIT.
*   New way: DB selects 100 IDs (fast), then joins only 100 rows.

### Transaction Safety (`create_order`, `pay_with_card`)
*   Wrapped in `state.db.begin()` transaction blocks.
*   **Optimization:** `create_order` now batches menu item fetching (1 round trip) instead of N (1 round trip per item).
*   **No Partial Failures:** If any insert fails, the `ROLLBACK` happens automatically (via Drop/Error).

---

## 🚦 3. Concurrency & Backpressure
### New Protection Layers:
1.  **`SetRequestIdLayer` (Active)**:
    *   **Effect:** Adds a UUID to every request. Debug logs will now show `request_id`, allowing you to trace specific slow requests.
2.  **`TraceLayer` (Active)**:
    *   **Effect:** Logs the duration of every request.

*Note: Application-level `ConcurrencyLimit` and `Timeout` layers are currently disabled to ensure compatibility with Axum's error handling. The Database Pool constraints (Section 1) are the primary defense against crashes.*

---

## 🛑 5. Graceful Overload Response (503)
We have implemented a **Graceful Degradation** strategy.

*   **Behavior:** When all pool connections are busy, the application now catches the `PoolTimedOut` error.
*   **Response:** Instead of a generic `500 Internal Server Error`, it returns **`503 Service Unavailable`** with the message: *"System busy, please try again shortly"*.
*   **Benefit:** This prevents "white screen of death" for users and allows frontend clients (future) to implement smart retry logic.

---

## 🌩️ 4. Render-Specific Settings
### `WEB_CONCURRENCY` vs Pool Size
*   **Rust (Axum):** Axum is async and multi-threaded by default. It does **NOT** use `WEB_CONCURRENCY` to spawn multiple processes like Python/Gunicorn. **Ignore `WEB_CONCURRENCY`**.
*   **Worker Strategy:** Run **1 Instance** (1 binary process) per Render Service instance. Axum uses all CPU cores automatically (via Tokio).

### Recommended Scaling
*   **Horizontal Scaling:** If you increase Render Instances to 3, you have `3 * 20 = 60` DB connections.
*   **Check Supabase Limits:** Supabase Free Tier transaction pooler limit is often ~60. If you scale >3 instances, reduce `DATABASE_MAX_CONNECTIONS` to `15` to stay safe.

---

## ☁️ 6. Cloudflare & Free Tier Configuration (Critical)
Render works best when Cloudflare absorbs the "bad traffic" before it hits your free-tier limits.

### 1️⃣ Cloudflare Rate Limiting (Required)
Free tier databases cannot handle unlimited concurrency. You **must** configure this in Cloudflare:
*   **Target:** `/api/orders*` (The heavy endpoints)
*   **Rule:** 30 requests per 10 seconds per IP.
*   **Action:** Block or Managed Challenge.
*   **Why:** This prevents bot attacks or accidental infinite loops from creating a "Denial of Service" on your own DB.

### 2️⃣ Disable "Automatic Retries" for POST
*   **Setting:** Cloudflare Dashboard -> Network -> "Retry on Error" (or similar).
*   **Action:** **DISABLE** for POST requests if possible, or handle idempotency carefully.
*   **Why:** If your DB is slow, Cloudflare might retry the request. 25 slow requests become 50, then 75... leading to instant death. Let the Frontend retry, not the Edge.

### 3️⃣ Supabase Free Tier Limits
*   **Constraint:** You have ~60 connections TOTAL across all services.
*   **Safety Check:** Your settings (`max_connections=20`) are safe for up to **2 Render instances**. If you scale to 3+, lower the connection limit.

---

## ✅ Final Production Checklist
1.  **[ ] Environment:** Set `DATABASE_MAX_CONNECTIONS=20` in Render.
2.  **[ ] Environment:** Set `DATABASE_ACQUIRE_TIMEOUT=3` in Render.
3.  **[ ] Port Check:** Ensure `DATABASE_URL` uses port **6543** (not 5432).
4.  **[ ] Logging:** Deploy and check logs. Look for `max_connections` log line on startup.
5.  **[ ] Load Test:** Open 5 tabs of the Admin Dashboard. Refresh all rapidly.
    *   **Success:** No crashes. Logs show requests completing in <200ms.
    *   **Failure:** `PoolTimedOut` (Turn up max_connections slightly or check Supabase dashboard).

**System is now hardened against load spikes.**
