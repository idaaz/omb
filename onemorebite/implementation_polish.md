# Implementation Plan - Final Polish

## Goal
Implement graceful overload responses (HTTP 503) when the database pool is exhausted, and confirm WebSocket safety.

## Proposed Changes

### Backend (`src/handlers.rs`)
-   Create a helper function `internal_error` or `map_db_error` that takes `sqlx::Error`.
-   If error is `PoolTimedOut`, return `(StatusCode::SERVICE_UNAVAILABLE, "System busy, please try again shortly")`.
-   Else, return `(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error")`.
-   Apply this to `create_order`, `get_orders` and `pay_with_card`.

## Verification Plan
### Automated Verification
-   `cargo check` to ensure `sqlx::Error` enum variants are correctly matched.

### Manual Verification
-   Reduce `DATABASE_MAX_CONNECTIONS` to 1 locally.
-   Spam requests to trigger timeout.
-   Verify response is 503.
