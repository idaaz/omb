# 🚀 Final Deployment Action List

Follow these steps exactly to apply the production hardening settings.

## 1. Supabase (Database)
*   **[ ] Get Transaction Pooler URL:**
    1.  Go to Supabase Dashboard -> **Settings** -> **Database**.
    2.  Scroll to **Connection Pooling**.
    3.  Copy the connection string.
    4.  **Important:** Ensure port is **6543** and Mode is **Transaction**.
    *   *Example:* `postgres://postgres.xxxx:password@aws-0-region.pooler.supabase.com:6543/postgres`

## 2. Render (Backend Hosting)
*   **[ ] Update Environment Variables:**
    Go to your Render/Service Dashboard -> **Environment**. Update/Add these:
    
    | Key | Value | Notes |
    | :--- | :--- | :--- |
    | `DATABASE_URL` | *(Paste URL from Step 1)* | Must use port **6543** |
    | `DATABASE_MAX_CONNECTIONS` | `20` | Critical for stability |
    | `DATABASE_ACQUIRE_TIMEOUT` | `3` | Fail fast (seconds) |
    | `DATABASE_IDLE_TIMEOUT` | `600` | Cleanup idle (seconds) |

*   **[ ] Verify Instance Count:**
    *   Go to **Settings** -> **Scaling**. 
    *   Ensure **Instances** is set to `1` (unless you deliberately want to pay more).
    *   *Note: If you scale to 2+, change `DATABASE_MAX_CONNECTIONS` to `10`.*

## 3. Cloudflare (Protection)
*   **[ ] Add Rate Limiting Rule:**
    1.  Go to **Security** -> **WAF** -> **Rate Limiting rules**.
    2.  Click **Create rule**.
    3.  **Name:** `Protect Heavy APIs`
    4.  **If Incoming Request Matches:**
        *   Field: `URI Path`
        *   Operator: `starts with`
        *   Value: `/api/orders` (or `/api/create_order`, `/api/pay`)
    5.  **Rate Limit:**
        *   Requests: `30`
        *   Period: `10 seconds`
    6.  **Action:** `Block` or `Managed Challenge`.
    7.  **Save**.

*   **[ ] Disable POST Retries (Optional/Pro):**
    1.  Go to **Network**.
    2.  Uncheck/Disable **"Response Buffering"** or **"Retry on Error"** if visible in your plan (often implicitly handled, but good to check).
    *   *Goal:* Prevent Cloudflare from re-sending a payment request if the backend is slow.

## 4. Final Deploy
1.  Push your code changes (`handlers.rs` updates) to GitHub/GitLab.
2.  Render will auto-deploy.
3.  Watch Render logs -> Look for `"Initializing Database Pool... - Max Connections: 20"`.

**✅ Done! Your system is now enterprise-hardened.**
