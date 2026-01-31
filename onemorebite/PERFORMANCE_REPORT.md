# System Performance & Interaction Report

This report details the interaction between the Client (PWA), Backend (Render), and Database (Supabase) for every major feature in the application. It maps out *when* the backend and database are hit and provides a breakdown of the operations.

## 1. Authentication Flow
**When it happens:** User opens the app (if token exists) or submits Login/Register forms.

### A. Login
*   **Trigger:** User clicks "Login" in `student_pwa`.
*   **Frontend Action:** `POST /api/auth/login`
*   **Backend Interaction:**
    1.  **Receive Request:** deserializes JSON (username, password).
    2.  **Database Hit 1 (Read):** `SELECT * FROM users WHERE username = $1`
        *   *Purpose:* Fetch user details and password hash.
        *   *Latency Impact:* Low (Index scan on username).
    3.  **Compute:** Verify password (Argon2/Bcrypt).
    4.  **Compute:** Generate JWT token.
*   **Total "Hits":** 1 API Call, 1 DB Read.

### B. Register (Verify & Register)
*   **Trigger:** User clicks "Register".
*   **Frontend Action:** `POST /api/auth/verify-and-register`
*   **Backend Interaction:**
    1.  **External Call:** Call Supabase Auth/User Client to verify existence (network call).
    2.  **Compute:** Hash password.
    3.  **Database Hit 1 (Write):** `INSERT INTO users ... RETURNING *`
        *   *Purpose:* Create local user record.
        *   *Latency Impact:* Medium (Write operation).
*   **Total "Hits":** 1 API Call, 1 External API Call, 1 DB Write.

---

## 2. Menu Application Flow
**When it happens:** User opens the main dashboard or refreshes the page.

### A. Fetching Menu
*   **Trigger:** `student.js` initializes or user refreshes.
*   **Frontend Action:** `GET /api/menu?outlet_id=...`
*   **Backend Interaction:**
    1.  **Database Hit 1 (Read):** `SELECT * FROM menu_items WHERE outlet_id = $1` (or all if no ID).
        *   *Purpose:* Retrieve all products.
        *   *Latency Impact:* Depends on menu size. Currently fetches *all* columns.
*   **Total "Hits":** 1 API Call, 1 DB Read.

---

## 3. Order Placement Flow (Critical Path)
**When it happens:** Student completes checkout.

### A. Create Order
*   **Trigger:** User confirms payment/order.
*   **Frontend Action:** `POST /api/orders`
*   **Backend Interaction:**
    1.  **Database Transaction Start:** `BEGIN`
    2.  **Database Hit 1 (Write):** `INSERT INTO orders ... RETURNING id`
        *   *Purpose:* Create order record.
    3.  **Loop (For each item):**
        *   **Database Hit 2a (Read):** `SELECT * FROM menu_items WHERE id = $1`
            *   *Purpose:* Get current price to lock it in.
        *   **Database Hit 2b (Write):** `INSERT INTO order_items ...`
            *   *Purpose:* Record line item.
    4.  **Database Hit 3 (Write):** `UPDATE orders SET total_price = ...`
    5.  **If Prepaid:**
        *   **Database Hit 4 (Read):** `SELECT balance FROM users ...`
        *   **Database Hit 5 (Write):** `UPDATE users SET balance ...`
    6.  **Database Transaction Commit:** `COMMIT`
    7.  **WebSocket Emit:** Broadcast `order:new`.
*   **Total "Hits":** 1 API Call, 5+ DB Operations (Transactional).
*   **Performance Note:** This is the heaviest operation. Network latency between Backend (Render) and DB (Supabase) is critical here due to multiple round-trips in the transaction.

---

## 4. Order Management (Admin/Chef)
**When it happens:** Admin views dashboard or updates status.

### A. Fetch Outlet Orders
*   **Trigger:** Admin opens dashboard.
*   **Frontend Action:** `GET /api/orders/outlet/:outlet_id`
*   **Backend Interaction:**
    1.  **Database Hit 1 (Complex Read):** `SELECT o.*, out.name ... JOIN users ... JOIN order_items ...`
        *   *Purpose:* Fetch all orders with joined details.
        *   *Latency Impact:* High. As order history grows, this query will slow down because it fetches *all* history without pagination.
*   **Total "Hits":** 1 API Call, 1 DB Read (Heavy).

### B. Update Order Status
*   **Trigger:** Chef marks as "Ready".
*   **Frontend Action:** `PATCH /api/orders/:order_id`
*   **Backend Interaction:**
    1.  **Database Hit 1 (Write):** `UPDATE orders SET status = ... RETURNING ...`
    2.  **Database Hit 2 (Read):** `SELECT ... FROM order_items ...` (to return full object).
    3.  **WebSocket Emit:** Broadcast `order:update`.
*   **Total "Hits":** 1 API Call, 2 DB Ops.

---

## 5. Wallet & Payment
**When it happens:** Top-ups or NFC card usage.

### A. Admin Top-up
*   **Trigger:** Admin adds money.
*   **Frontend Action:** `POST /api/admin/topup`
*   **Backend Interaction:**
    1.  **Database Hit 1 (Write):** `UPDATE users SET balance = balance + $1 ...`
*   **Total "Hits":** 1 API Call, 1 DB Write.

### B. Pay with Card (NFC)
*   **Trigger:** POS system scans card.
*   **Frontend Action:** `POST /api/orders/pay-with-card`
*   **Backend Interaction:**
    1.  **Database Hit 1 (Read):** Fetch Order.
    2.  **Database Hit 2 (Read):** Fetch User by Card ID.
    3.  **Database Hit 3 (Write):** Deduct Balance.
    4.  **Database Hit 4 (Write):** Mark Order Complete.
*   **Total "Hits":** 1 API Call, 4 DB Ops.

---

## Performance Summary & Recommendations

| Action | API Latency (Est) | DB Load | Complexity |
| :--- | :--- | :--- | :--- |
| **Login** | < 200ms | Low | Simple Read |
| **Get Menu** | < 300ms | Low/Med | Bulk Read |
| **Create Order** | 500ms - 1s | High | Transactional Multi-write |
| **View Orders** | Varies (Risk) | High | **Unpaginated Join** (Optimization needed) |

### Immediate Optimizations
1.  **Add Request Logging:** Currently, the backend traces initialization but doesn't log the duration of every request. We should add `TraceLayer` to `main.rs` to see exactly "how much time" every request takes in the logs.
2.  **Pagination:** The `get_orders` query fetches *all* orders for an outlet. This will crash or timeout eventually. It should be `{ limit: 50, offset: 0 }`.

## Implemented Optimizations (Status: ✅ Done)

The following high-priority fixes have been applied:

1.  **Order Fetching Pagination (Critical):**
    *   The `GET /api/orders/outlet/:id` endpoint now supports `page`, `limit`, and `status` query parameters.
    *   **Default Behavior:** If no limit is specified, it defaults to **100** most recent orders to prevent server crashes.
    *   **Filter Support:** Backend now supports filtering by status natively in the SQL query (e.g., `?status=pending,preparing`).

2.  **Order Creation Logic (Performance):**
    *   **Reduced DB Calls:** Optimized `create_order` to fetch all item prices in a single `SELECT ... WHERE id = ANY(...)` query instead of N+1 database round-trips.
    *   **Payload Optimization:** Only fetches `id` and `price` columns for this operation.

3.  **Menu Caching:**
    *   Added `Cache-Control: public, max-age=60` header to the `GET /api/menu` response. Browsers will now cache the menu for 1 minute, reducing load on refresh.

4.  **Request Timing Logs:**
    *   Added `TraceLayer` to the application. The console logs will now show the exact duration of every HTTP request.

5.  **Efficient Data Selection:**
    *   Updated `get_menu` to explicitly select detailed columns (`name`, `price`, `description`, etc.) to ensure stability against schema changes.
