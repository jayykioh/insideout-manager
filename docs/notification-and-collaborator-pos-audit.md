# Notifications and collaborator POS audit — 2026-12-13

## Findings

- Production VAPID public key matches the browser key. Active profiles have 4 admin subscriptions, 1 collaborator subscription and 2 staff subscriptions at audit time. These counts do not prove endpoint health or OS display.
- The browser previously unsubscribed a valid endpoint on every synchronization, ignored registration HTTP failures, and equated browser permission with successful server registration.
- The Edge worker caught push failures and still returned success. The webhook had no durable delivery receipts or retry queue; HTTP 200 alone did not prove device delivery.
- The original webhook accepted unauthenticated requests. The deployed dispatcher now uses a secret in Supabase Vault and Edge secrets; no secret is committed.
- Collaborators were blocked by page guards, checkout commands and order RLS. These restrictions are now relaxed only for their own consigned catalog and their own POS orders.

## Implemented

- Reuse matching push subscriptions, synchronize on login/focus/reconnect, surface registration failures, and distinguish permission from registered device status.
- Transactional push jobs, per-device sent checkpoints, expiry cleanup, bounded retries, a once-per-minute cron dispatcher and a 10-second webhook timeout. Completed jobs are claimed once. Successful devices are not retried after their receipt is persisted. As with push generally, process failure between transport acceptance and recording a receipt can be ambiguous.
- Collaborator notification contents still contain only their own order lines; expenses and unrelated orders are excluded. The actor is excluded from remote push and retains the existing local checkout confirmation.
- Shared POS UI and outbox for collaborators, without staff shifts. Only owned products can be sold, including through direct RPC calls. Existing staff/admin checkout code is retained.
- Idempotent checkout, inventory/cost/payment snapshots and consignment reporting. Raw mixed orders remain private. Collaborator order history now projects owned lines and allocated payments across all sellers, matching consignment reports.

## Verification

- 52 automated tests: PostgreSQL migrations/RLS, owned checkout, price/ownership attacks, retry idempotency, push filtering, partial delivery retries, registration failures and Edge entrypoint parsing.
- Next production build and OpenNext Cloudflare worker bundle passed.
- Mobile demo at 390px: consigned product 650,000 VND minus 50,000 VND discount = 600,000 VND transfer sale; history and report show 600,000 VND. No shift prompt. 320px has no horizontal document overflow.
- Mocked browser API returned HTTP 503, leaving exactly one durable outbox entry. Restoring the API and triggering focus emptied the outbox and applied exactly one order.
- Production SQL checkout probe was rolled back: stock unchanged, zero retained test orders and zero retained notification jobs.
- Production database dispatcher reached the authenticated Edge worker. A diagnostic nonexistent order produced a pending retry with attempts=1 and sent_count=0. The diagnostic job was removed; no real push was sent.
- Unsigned webhook requests receive 401. Cron retry schedule is active. Production migrations 202612130001–004 and the updated Edge worker are deployed.

## Release / remaining acceptance

- Frontend deployment requires Cloudflare sign-in; Wrangler reported no authenticated session. Worker bundle is ready.
- Physical-device display has not been confirmed. After frontend deployment, each affected device should reopen the PWA and confirm its profile shows registered notifications. Actual OS delivery must be verified on a real device.
- A browser push endpoint belongs to the active signed-in profile. Switching profiles unsubscribes the prior profile on that device to preserve privacy.

## Order history follow-up

The original POS history included only orders created by the collaborator. Migration 202612130004 replaces the API history with an owner-scoped projection of orders from all sellers, preserving raw-order RLS. Completed history revenue now agrees with consignment and period reports. A live verification returned 5 relevant orders and 2,200,000 VND completed revenue in all three views. Offline cache retains those scoped records and historical seller names.
