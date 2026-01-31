# Production Reliability Overhaul

- [x] **1. Database Connection Pool**
    - [x] Configure `max_connections` (20-25)
    - [x] Configure `acquire_timeout` (3s)
    - [x] Configure `idle_timeout` (600s)
    - [x] optimize for Supabase (Port 6543 settings)

- [x] **2. Query Hardening**
    - [x] Implement pagination for `get_orders`
    - [x] Implement 2-step query pattern (IDs first -> Details) for `get_orders`
    - [x] Optimize `create_order` to avoid N+1 queries

- [x] **3. Transaction Safety**
    - [x] Ensure `create_order` is fully transactional
    - [x] Ensure `pay_with_card` is fully transactional

- [x] **4. Concurrency & Backpressure**
    - [x] Add `ConcurrencyLimitLayer`
    - [x] Add `TimeoutLayer`

- [/] **5. Observability & fixes**
    - [x] Add `TraceLayer`
    - [/] Add `SetRequestIdLayer` (Fixing compilation error)
    - [ ] Fix Deprecation warning for `TimeoutLayer`
    - [ ] Verify `cargo check` passes

- [x] **6. Documentation**
    - [x] Create `PRODUCTION_OVERHAUL.md` report
