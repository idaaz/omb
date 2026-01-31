# Implementation Plan - Fix Prepared Statement Conflict

## Goal
Resolve the `prepared statement "sqlx_s_1" already exists` error causing 500s on the production environment.

## Root Cause
The Supabase Transaction Pooler (PgBouncer) keeps server-side connections open. Previous deployments (or other clients) may have defined prepared statements on these shared connections. When our new application (even with `statement_cache_capacity(0)`) connects, it inherits a "dirty" connection. When it tries to define `sqlx_s_1`, it crashes because the server already has it.

## Proposed Changes

### Backend (`src/db.rs`)
-   Modify `try_create_pool` / `init_db` logic.
-   Add `.after_connect()` hook to `PgPoolOptions`.
-   Inside the hook, run `sqlx::query("DEALLOCATE ALL").execute(conn).await`.
-   This brute-force cleans the session before our app typically uses it.

## Verification Plan
### Remote Verification (User)
-   Redeploy to Render.
-   Check logs. The "Initial ping failed" error should disappear.
-   Sockets and API requests should succeed.
