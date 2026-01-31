# Implementation Plan - Stabilize Database Startup

## Goal
Fix `PoolTimedOut` crash loop on Render deployment by optimizing connection pool startup.

## Root Cause
Supabase Transaction Pooler + Free Tier = **High Latency Handshake**.
1.  `min_connections(1)` forces the app to open a connection immediately on boot.
2.  `after_connect` (`DEALLOCATE ALL`) adds extra network RTT.
3.  If this process takes >10s (common on cold boots), the app panics.

## Proposed Changes

### Backend (`src/db.rs`)
1.  **Set `min_connections(0)`:**
    *   App starts *instantly* without waiting for DB.
    *   First request pays the latency cost (which is fine).
2.  **Increase `acquire_timeout` to 30s:**
    *   Give Supabase plenty of time to wake up.
3.  **Remove `test_before_acquire`:**
    *   We already abuse `after_connect`. Adding `test_before_acquire` is redundant pinging that hurts performance.

## Verification Plan
### Remote Verification (User)
1.  Redeploy.
2.  App should say "Listening on port..." *before* trying to connect to DB.
3.  First request (Admin Dashboard) will trigger the connection.
