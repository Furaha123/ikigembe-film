# Admin visitor, playback, and financial analytics

## Metric audit

| Metric | Previous source | Dashboard now |
| --- | --- | --- |
| Web Visitors / Online Now | Distinct random browser IDs with a client page-view event in the preceding 30 days. Authentication was optional, but this was historical traffic rather than presence. | Distinct active browsers and signed-in accounts with a valid heartbeat in the preceding 90 seconds. |
| Watching Now | No live playback measure. | Online identities with an entitlement-checked playback progress report that credited new time within 45 seconds. A pause, buffer, stop, or end clears the current tab marker. A watching identity is excluded from browsing. |
| Film views | Lifetime movie counters incremented when a stream was authorized, even if playback never started. | One recorded film view per player watch session with at least one credited second. Repeated progress and signed URL refreshes do not make another view. The legacy counter remains available for earlier clients and catalogue sorting. |
| Total Watching Time | Sum of cumulative watch-session seconds, with coverage only once the player reports measured progress. | Same underlying accumulator, with measured start and resume reports, playback-state boundaries, and server-side elapsed-time bounds for the new client. |
| Registered viewers and producers | Count of current Viewer and Producer account records. | Same counts, labelled as accounts. |
| Library and film review | Total movie records and movies with pending-review approval status. | Same definitions. |
| Pending payouts | Count from the monthly producer-payout workflow. | Same workflow count, independently loaded from finance. Legacy withdrawals are not used as a substitute. |
| Revenue today and this month | Gross completed film payments, dated to completion or creation. Some modes could include demo transactions. | Real film ledger entries booked since midnight or month start in Kigali, net of booked refunds. |
| Revenue and commission | Gross completed film payments and the portion outside the producer split, including other contract parties. | Real net booked film sales and the film contract's platform share before tax and provider costs. Service sales are shown separately. |
| Producer earnings and payouts | The producer share was labelled payouts. A legacy API field summed approved and completed withdrawals with paid monthly payouts. | Producer contract earnings are separate from completed settlement records. Monthly settlement rows are split by recorded provider. Legacy withdrawals and unknown providers remain unclassified. |
| Plans and provider fees | Completed plan payments in the active payment mode. Provider fee totals combined modes in demo. | Real completed plan payments and a separate simulated count. Real provider fees retain the actual, estimated and unknown categories, including confirmed real payments without a fee record. |
| Period comparison | Compared the current partial month against a full month. | Compares two complete Kigali calendar months. The current month-to-date remains visible as a separate value. |

Backend financial data comes from the append-only finance ledger. Refunds reverse the original sale's contract share in the period when the refund was booked. If a confirmed real payment or refund lacks a ledger record, the dashboard shows revenue as unavailable. The Full Reports revenue view requests the same net booked-sale basis. Earlier API consumers keep their legacy gross-payment response unless they request `basis=booked`.

## Presence and attribution

Angular starts the tracker once on successful navigation to an eligible public route. The immediate heartbeat is followed by heartbeats every 30 seconds while visible. Visibility restoration and authentication changes trigger another heartbeat. Requests retry transient failures up to three times with exponential backoff. Live dashboard polling runs every 15 seconds while visible and retains the last known result with a stale or disconnected label when appropriate.

A browser stores a random ID and a shared session ID. The session rotates after 30 minutes without tracking activity. Each tab has a random in-memory tab ID. Django stores hashes of those IDs, a keyed account pseudonym for authenticated traffic, a sanitized route, and server timestamps. Storage-blocked browsers fall back to in-memory IDs, so reloads or separate tabs can inflate counts. Clearing storage, private browsing and separate browsers also create separate tracked IDs. Signed-in devices collapse to one account in Online Now. Historical unique visitors are tracked browsers and intentionally do not collapse different devices.

The existing cache configuration offers local memory and an optional shared database cache. The system uses an indexed, mutable presence table for consistent live state across workers and uses the existing cache for the 30-second historical counters. A heartbeat updates the tab row without appending an event. Public routes are allowlisted. Query parameters, fragments, admin areas, staff visits, recognized crawlers and ordinary automated browser tests are excluded. Bot detection is best-effort.

Historical reports use UTC timestamps and Kigali date boundaries. Today, Yesterday, Last 7 Days and Last 30 Days use calendar dates. Custom queries accept up to 90 inclusive dates. A browser is signed-in for a period if any recorded page view in that period authenticated it. A returning browser has earlier traffic within retained history. Session duration is the span between its first and last page view in the selected period, so single-page sessions contribute zero seconds and the estimate excludes time spent after the last page view. Hourly trends are available for single-day ranges.

Registration conversions require successful account creation carrying the browser identifier. Film purchase conversions use confirmed non-demo purchase events attributed to the latest matching signed-in browser page view earlier in the selected period. A purchase with no matching browser is unattributed. Conversion rates divide attributed browsers by unique tracked browsers in that period. Historical events created before session or attribution tracking cannot supply those fields retrospectively.

The player accrues media-time advancement constrained by elapsed wall time, ignoring pause, buffering and seeking boundaries. The progress endpoint checks purchase entitlement, deduplicates cumulative samples and caps newly credited time against server elapsed time. This is bounded player telemetry. Browser suspension, denied analytics consent, media errors and playback paths without saved progress can reduce coverage. The 90% completion rule for using a purchased view is preserved.

## API and operation

- `POST /api/analytics/presence/heartbeat/` refreshes a public tab. The payload is `{ visitor, session, tab, path, signed_out? }`.
- `POST /api/analytics/events/` continues to accept event batches. New page views include the session ID and use server time.
- `GET /api/admin/analytics/live/` returns aggregate online, watching, browsing and historical headline counts.
- `GET /api/admin/analytics/overview/?range=last30` serves Traffic Analytics. For a custom period, use `range=custom&start=YYYY-MM-DD&end=YYYY-MM-DD`.
- `GET /api/admin/dashboard/overview/` adds measured film views and `finance_kpis`. The revenue trend endpoint also supports `basis=booked`.

Apply Django migrations `analytics.0002`, `analytics.0003` and `movies.0029` before rolling out the frontend. Run the existing `finance_backfill` job for older imported payments if the dashboard detects missing ledger entries. The daily `prune_analytics` job is registered in the existing scheduler. Deployments that run individual scheduled commands can schedule `python manage.py run_jobs --job prune_analytics`. The cleanup removes inactive tab records after a day and product analytics beyond `ANALYTICS_RETENTION_DAYS`, which defaults to 90. Finance ledger records and watch progress used for viewing entitlement follow their own retention rules.

`ANALYTICS_ENABLED=False` disables public ingestion and makes live analytics unavailable. The browser honors Do Not Track, Global Privacy Control and a local consent setting of `ikigembe_analytics_consent=denied`. An opt-in deployment can set `<meta name="ikigembe-analytics-consent" content="required">` and have its consent UI set `ikigembe_analytics_consent=granted`. The app has no built-in consent prompt. No analytics record stores raw tokens, IP addresses, email addresses or URL query strings. Aggregate reports require full administrative access.

In the isolated Playwright environment, set `E2E_TRAFFIC_TEST=1` to run `visitor-analytics.spec.ts` with intentional synthetic visitor traffic. Other browser tests run with analytics disabled by default.
