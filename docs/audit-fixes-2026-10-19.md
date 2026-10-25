# Audit remediation — 19 October 2026

Implementation following the [original audit](audit-2026-10-19/REPORT.md). Original evidence remains a baseline; the repairs do not establish complete compliance with the missing blueprint.

## Implemented

| Finding | Repair | Regression evidence |
|---|---|---|
| AUD-001, refresh replay | Serialize rotation per user; permit one recovery exchange of an old rotated token; never renew its original grace marker. Invalid signatures and deleted accounts return 401. | Repeated exact-token submissions return 200, 200, 401, 401; existing cookie/logout/expiry/session checks retained |
| AUD-002, demo access in live mode | Scope film ownership, stream authorization and HLS rechecks; scope actor/producer memberships, legacy video/search benefits, directory visibility and casting publication/list/detail/application/crawler boundaries. Keep simulated history. | Live-mode demo denials for both viewing policies and marketplace benefits; real purchases and enabled-demo access remain valid |
| AUD-003, deletion 500 | Catch protected financial/contractual records transactionally; return 409 `account_records_protected`; no success audit on refusal. UI keeps confirmation open and displays the explanation. | Protected account remains; no success audit; frontend error-state test |
| AUD-004, lost receipts | Indexed `Payment.receipt_pending` is committed with settlement. Clear it only after inbox/outbox persistence. Reconciliation retries generation; outbox retains delivery retries. | Generation/inbox/queue faults preserve committed settlement and pending work; idempotent retry; phone-only and already-refunded cases |
| AUD-005, lint | Make the Escape-handling export container programmatically focusable; retain native summary keyboard behaviour. | Lint check below |
| AUD-006, chart lifecycle | Remove the delayed resize update left pending by Chart.js after destroy. Add resize-then-destroy and resize-then-hide checks. | Full suite now completes rather than disconnecting |
| Film retry on web-only hosting | Register `retry_transcodes` every five minutes. Dispatch at most one queued/retryable film when none is processing; retain atomic claim, stale reset and attempt cap. | Dispatch/busy/exhausted-attempt tests and real FFmpeg smoke test |

## Local media evidence

`apps.movies.tests_media_smoke` generates an owned H.264/AAC sample, executes the application's real FFmpeg transcoder, stores output through a local S3-shaped adapter and decodes the resulting HLS with FFmpeg. It also checks unpaid denial, paid stream authorization, protected playlists and refund revocation.

This proves actual local encoding/decoding, not R2 or browser video decoding. Hosted multipart upload, R2 CORS/range requests, browser seek/quality/captions, long-film capacity and restart resilience still need deployment evidence.

## Release and operations

Apply **`payments/0011_payment_receipt_pending`** through the normal backed-up release process before running the new backend on an existing database. The migration marks existing Completed/Failed rows for idempotent receipt recovery. Existing inbox/outbox keys prevent duplicate records; older payments without receipts receive work. No shared Supabase migration or deployment was performed here.

After deployment, verify the external scheduler reaches the ops tick and diagnostics shows recent success for `reconcile_payments`, `send_outbox`, `reset_stale_transcodes` and `retry_transcodes`. Dispatch success does not prove encode completion: inspect HLS state/error. Sleeping/restarting web services can interrupt long processing. No current free-tier capacity/uptime guarantee is asserted.

Rehearse recovery by restoring a provider export into a newly created isolated PostgreSQL database, applying migrations there and checking account/catalog/ledger counts and readiness. Never restore over the shared database. Frequency, retention and recovery targets require approved operating policy; the source blueprint/cost documents remain unavailable.

## Still open

- Native Kinyarwanda review and the translation backlog. The new deletion fallback has both language keys; this does not complete localization.
- PPV price, existing-purchase policy and anonymization/retention policy. Prices and viewing-policy defaults were not changed.
- Hosted private-bucket/configuration and scheduler evidence, PostgreSQL concurrency, backup restoration, load and device/browser testing.
- Live DPO settlement, automated DPO refunds/payouts, email deliverability, custom domain and commercial DRM. These remain separate production work.
- Complete M1–M17 compliance: governing documents are unavailable.

## Verification

| Check | Result |
|---|---|
| Full backend suite | **776 passed**, 42.861 s, including actual local FFmpeg encoding/decoding |
| Full frontend suite | **717 passed**, including deletion-error and resize/teardown regressions |
| Browser journeys | **12 passed**, 2.2 min, real Angular/Django against isolated SQLite and simulated providers |
| Focused final backend regressions | **28 passed**, after the PostgreSQL-safe receipt lock and casting-route assertions |
| Production build after final UI change | **Passed**, 14.757 s |
| Lint | **Passed**, zero errors |
| Translation-key consistency | **Passed**, 3,224 keys; 2,189 identical values still reported pending translation |
| E2E TypeScript check | **Passed** |
| Migration/model drift | **No changes detected** |
| Whitespace checks | **Passed** for both repositories |

The receipt lock explicitly locks only the payment row, avoiding PostgreSQL's restriction on locking the nullable movie side of the related-data join. PostgreSQL runtime/concurrency remains unverified; SQLite passing does not establish it.

Fault-injection tests intentionally log receipt failures and then verify recovery. A prior full backend run exposed two expectations requiring updates: the new five-minute job participates in due scheduling, and simulated E2E plans require explicitly enabled demo mode. Those expectations were updated and the complete suite rerun successfully.

No credentials, tokens, personal data or signed media URLs are recorded. No application deployment, shared-database migration or live-provider call was performed.
