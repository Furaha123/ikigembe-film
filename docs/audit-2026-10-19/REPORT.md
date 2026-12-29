# IKIGEMBE implementation and demo audit — 19 October 2026

This is the original audit baseline. Subsequent repairs and fresh verification are tracked in
[the remediation record](../audit-fixes-2026-10-19.md); the findings below are not the current fix status.

**Verdict: all requirements are NOT established as met. Selected local demo journeys pass; a complete hosted demo is UNVERIFIED.** Production readiness is not asserted. Application defects and deferred full-scope capabilities remain below even where they do not prevent a controlled presentation.

## Scope, sources and limits

Audited the current working trees, including pre-existing uncommitted frontend edits. Frontend base commit `4ff28bb`; adjacent backend base commit `10e85e8`. No application fixes, dependency changes, deployments, external messages, live payments or hosted database mutations were performed. Only audit artifacts were added here. Existing E2E fixtures were recreated by the authorized local suite; custom probes used an in-memory SQLite database.

No AGENTS.md was found in the two repository file searches. Read both CLAUDE.md files as project instructions, plus relevant operational, architecture, policy and demo documents. Searches covered the adjacent repositories, Documents, Desktop and Downloads. A broader home-directory search was access-denied; absence everywhere on the computer is not asserted.

| Requested source | Result | Consequence |
|---|---|---|
| Pasted text.txt / strategic plan | MISSING | Cannot extract its website requirements, dates or financial assumptions |
| IKIGEMBE_Website_Master_Blueprint(1).md | MISSING | Cannot reconstruct M1–M17, feature tables, backlog, numeric NFRs, testing strategy or Definition of Done faithfully |
| IKIGEMBE_Website_Operating_Cost_Plan(1).md | MISSING | Cannot reconcile its prices, exchange rates, retention periods, timeline or free-plan assumptions |

The user instructed the audit to continue without waiting for these documents and permitted streaming-app comparisons. [INVENTORY.md](INVENTORY.md) therefore inventories available prompt requirements and inspected repository behaviour. **It is not the complete blueprint inventory.** No invented M1–M17 names or compliance percentage is supplied. Business production, staffing, fundraising and offline operations are excluded.

Status meanings: **PASS-local** = supported by code and successful isolated execution for the stated slice; **PARTIAL** = working portions with material limits; **FAIL** = observed failure; **UNVERIFIED** = insufficient execution/deployment evidence; **BLOCKED-source** = governing source unavailable; **DEFERRED** = explicit incomplete full-scope capability. Passing tests do not establish every combination of UI, provider and database behaviour.

## Fresh execution evidence

| Check | Observed result | What it establishes |
|---|---|---|
| Backend: `.venv/Scripts/python.exe manage.py test --noinput -v 0`, from backend directory | **757 tests passed**, 34.803 s | Application tests against in-memory SQLite, with providers mocked; not hosted PostgreSQL concurrency or real storage/provider compatibility |
| Frontend: `npx ng build` | **PASS**, 28.485 s | Production compilation; initial bundle 448.35 kB raw / 129.51 kB estimated transfer, with additional lazy chunks |
| Frontend: `npx ng test --watch=false --browsers=ChromeHeadless` | Initial run **interrupted**, 118/716 executed; afterAll Chart.js `ownerDocument` null error then browser disconnect | Full unit gate did not pass on this run; not proof of a production UI crash |
| Focused revenue-trend specs outside sandbox | **2 passed** | Does not reproduce the full-suite teardown error in this isolated subset |
| `npm run lint` | **FAIL**, one error | `admin-monthly-reports.component.html:48`, interactive-supports-focus on `<details>` with Escape handler |
| `npm run i18n:check` | Keys consistent; **2,189 / 3,223 values identical to English** | Translation-key integrity passes; complete Kinyarwanda translation is not established. Some identical values are legitimate brand names |
| `npm run e2e:typecheck` | **PASS** | Browser-suite TypeScript compiles |
| `npm run test:scripts` | **4 passed** | Vercel API origin selection and route ordering logic |
| `npm run e2e` | **12 passed**, 2.5 min | Real Angular + Django browser journeys on isolated seeded SQLite; fake storage, simulated payments, captured email |
| Migration drift check, Django loaded in test mode | **No changes detected** | Models agree with migration files; hosted migration application remains unverified |
| [probes.py](probes.py) | **5 reproduction probes passed** | Confirms the adverse behaviours described below, not acceptance success |

An initial backend command from the frontend directory discovered zero tests; it was discarded and rerun correctly from the backend directory. Do not count that zero-test invocation as verification. Focused Chrome initially failed to launch under sandbox GPU restrictions, then passed outside the sandbox. These environmental failures are separate from application findings. A full-suite rerun result is recorded in RESULTS.md.

## Confirmed findings

### AUD-001 — High: rotation grace permits repeated refresh-token replay

`backend/apps/users/views.py:401–427` uses `cache.set(..., timeout=grace)` to mark rotation, and reads the marker without consuming it on replay. `TokenRefreshView` calls `_mark_rotated` again for the same submitted old token. The marker's lifetime therefore slides forward with each accepted replay rather than allowing the documented single retry.

**Reproduction:** issue one session-bound refresh token; submit the exact same value five times to `/api/auth/token/refresh/`. Observed statuses: `[200, 200, 200, 200, 200]`; five marker writes. No tokens are printed or retained in this report. An attacker already holding a recently rotated token can continue replaying within successive grace windows until other limits such as original token expiry or session revocation intervene. Existing tests cover one retry, marker expiry and logout, but not repeated renewal of the grace window.

**Suggested correction, not applied:** fixed original grace deadline and a bounded, atomic replay allowance, or idempotent replay of the original rotation result. Preserve concurrent-navigation recovery; add repeated-replay and fixed-deadline checks.

### AUD-002 — High at live transition: completed demo payments remain viewing entitlements

`backend/apps/movies/playback.py:174`, `:194` and `:262` select completed payments without excluding `gateway='demo'` when demo mode is off. Finance reporting does exclude simulated money, but playback does not use that scope.

**Reproduction:** a completed demo purchase still makes `has_viewing_right()` true with `PAYMENT_DEMO_MODE=False`; with the single-device policy enabled, `authorize_playback()` also accepts it using a server-issued device ID. Pending demo payments fail safely after the flag is switched off, which is useful but does not address completed ones. Marketplace membership selectors likewise do not filter the payment gateway; that extension was inspected in code, not separately runtime-probed.

Existing project guidance says to launch on a fresh database or remove demo rows. This makes the risk avoidable operationally, but toggling the flag alone is not a complete isolation boundary. The controlled demo checkout remains restricted to the owner, a Pending demo payment and the environment flag. This finding does not show a frontend client granting arbitrary live access.

**Suggested correction, not applied:** scope every entitlement to the active environment or enforce a tested, explicit database transition procedure. Prove that prior simulated memberships and purchases cannot authorize services on the live instance.

### AUD-003 — Medium: deleting an account with ledger history returns HTTP 500

`backend/apps/users/admin_views.py:574–593` calls `user.delete()` without handling protected related records. `Payment.user` cascades, while `LedgerEntry.payment` and relevant producer references use PROTECT (`backend/apps/finance/models.py:58`).

**Reproduction:** create an isolated viewer, completed purchase and ledger row; authenticate an admin; DELETE `/api/admin/dashboard/users/<id>/`. Observed **500**, rather than a deliberate refusal or supported deletion outcome. The ordinary empty-user deletion test does not cover this case. Financial-history preservation is appropriate; the unhandled error and advertised deletion behaviour are the gap.

**Suggested correction, not applied:** decide retention/anonymization policy, return a clear conflict when deletion is forbidden, and test accounts with financial and producer records. Do not delete accounting evidence to make the button work.

### AUD-004 — Medium: receipt creation can fail permanently before reaching the retry queue

`backend/apps/payments/services.py:116–168` commits settlement and then generates the receipt outside that transaction. If `send_receipt` raises, the exception is logged and settlement stays Completed. A repeated `resolve_deposit` returns early because the payment is already resolved. Reconciliation checks Pending payments and backfills ledger/fees, but does not reconstruct missing receipts. `outbox.queue_email()` also catches queue insertion errors and returns None.

**Reproduction:** inject receipt-generation failure during settlement, then repeat settlement. Payment is Completed, second settlement is a no-op, and **zero receipt outbox rows** exist. This is distinct from provider-send failure: once a row exists, outbox retry/backoff works.

**Suggested correction, not applied:** durable receipt-needed record in the settlement transaction, or an idempotent missing-receipt reconciliation job. Preserve entitlement and ledger atomicity.

### AUD-005 — Medium quality gate: accessibility lint fails

Fresh `npm run lint` reports the `<details>` Escape-handler element at `src/app/admin/pages/monthly-reports/admin-monthly-reports.component.html:48` as not focusable. This violates the repository's zero-error lint instruction. It is one concrete accessibility issue, not a complete WCAG assessment.

### AUD-006 — Unresolved test gate: frontend unit suite fails again outside sandbox

The initial 716-test suite stopped after 118 executions, with Chart.js responsive resize touching a detached/null canvas in afterAll and then a disconnect. The focused revenue-trend subset passed outside the sandbox. The full rerun outside the sandbox also failed, after 452/716 executions with one failed assertion plus the same Chart.js error and disconnect. Thus the full-suite failure cannot be dismissed as solely a browser sandbox-launch restriction. The exact originating component, prior assertion and production impact were not established; do not claim the entire frontend unit suite passed from the focused result. See RESULTS.md.

### AUD-007 — Partial localization

Both language files have matching keys, but the checker reports 2,189 identical values, including many marketplace, producer, contract and admin strings. `docs/i18n-review.md` explicitly records pending marketplace translations and native review. Complete bilingual behaviour is not demonstrated. The exact required languages/screen coverage must eventually be reconciled with the missing blueprint; English fallback is working policy, not completed translation.

### AUD-008 — Deferred provider functionality is explicit in code

`backend/apps/finance/payouts.py:82–100`: DPO payout adapter's `ready()`/`send()` raise 503 and `check()` returns None. This is a deliberately disconnected adapter, not a completed payout integration. Manual transfer-reference recording and simulated payouts are separate implemented paths.

`backend/apps/payments/refunds.py:1–18`, `:54`: DPO automated refunds are not wired; only PawaPay/demo support the provider path. DPO refunds use a manual record. Live DPO purchase settlement, refunds and payout transfer must remain separate acceptance items. Missing merchant credentials alone do not explain these unimplemented adapter paths.

## Verified chains and boundaries

| Journey | Trace inspected | Execution and limit |
|---|---|---|
| Register and verify | Registration form → AuthService → RegisterView/serializer → User + EmailVerificationToken digest → verification outbox → admin-only detail → VerifyEmailView.consume → session cookie + visible confirmation | Browser demo journey passes. Tokens expire (verification 24 h, reset 1 h); conditional consumption and replacement revocation covered in backend tests. Hashed token table does not mean email bodies are token-free: captured messages necessarily contain links and require protected access |
| Password reset/change/logout | AuthService/forms → auth views → password validators + conditional token consume → password/session-key update + refresh blacklist/cookie clearing | Backend tests pass for generation, single use, expiry, validators and immediate session revocation. Real delivery absent by current demo design; full reset UI was not a browser journey |
| Unverified protected action | Interceptor prompt + banner → SingleSessionJWTAuthentication.enforce_email_verification → current User row → allowlisted recovery endpoints only | Backend email-verification suite passes, including protected purchases and refreshed-token restrictions; verification is not merely a login check |
| Producer setup | Viewer upgrade → onboarding → agreement fetched from versioned API → identity document/name/consent validation → private document + ProducerContract audit → IsReadyProducer | Browser setup passes; role is Producer immediately, no admin approval. Contract signing/storage tests use local or in-memory storage; real R2 document privacy unverified |
| Discover film | Public home/catalog/filter UI → MovieService → CatalogView/genres/featured/related → listed/released querysets → MovieSerializer → cards/details | Backend tests cover filtering/paging/private-field omission. Browser suite visits film pages; not every public filter/share combination was browser-tested |
| Buy film | PaymentModal → PaymentService/config/initiate → verification + listed/release/ownership/pending guards → server movie.price → Payment Pending → controlled demo outcome → resolve_deposit atomic status/service/ledger → receipt + history + UI success | Browser paid/declined/duplicate journeys and backend scenarios pass. Client submits no authoritative price or entitlement. Provider failures after queue insertion differ from AUD-004 |
| Live callback boundary | Public webhook/redirect → payment lookup → provider verify API → amount + RWF comparison → resolve_deposit | DPO/PawaPay mocked tests pass for hostile/untrusted bodies, amount mismatch and idempotency. No live provider credentials, authenticity or settlement verified |
| Playback | Detail watch action → getStream + server device ID → release/entitlement/usage/session gate → signed HLS proxy → token entitlement recheck → private R2 playlist + signed segments/key → hls.js/native player | Backend tests pass for tamper/expiry/traversal/refund and policy. Browser suite proves authorization only; fake R2 intentionally returns failures. Actual decoding, seeking, ABR and subtitles remain UNVERIFIED on real media |
| Film publication | Producer draft/submit → ownership/setup checks → Movie approval lifecycle → admin schedule/publish/unpublish → timezone-aware release_at + audit → public/query and stream gating | Browser publication flows pass, including missing-poster refusal and persisted status after reload. Release access uses current time at request, not a scheduler's punctuality |
| Marketplace | Role-aware UI/services → Viewer or ready-producer API permissions → membership/payment/call/application ownership → settlement grant/publication → jobs for expiry/reminders → list/inbox | Backend membership/pricing/lifecycle tests and browser paid casting pass. Actor membership/video upload/directory/application entire UI chain not independently browser-verified; real ffprobe/R2 processing unverified |
| CMS and sponsors | Admin forms → admin-only CMS/homepage/ads API → validation, draft/publish, campaign windows + audit → public API → sanitized HTML/structured page/ad slots → counters | Backend CMS/homepage tests pass. Angular innerHTML sanitation is retained. Hosted legal content, campaign assets and every browser CRUD path unverified |
| Finance/reporting | Settlement/refund → append-only application models + ledger → period allocation/statement/report snapshots → producer/admin authorization → CSV/PDF/manual or simulated payout | Backend tests pass for sums, splits, refunds, frozen reports and role isolation. No real transfer verified; DPO automatic payout is deferred. AppendOnly overrides instance methods; database-enforced immutability was not established |
| Jobs and diagnostics | GitHub workflow or admin Run now → token/admin boundary → job registry → DB lock + JobRun → command → recorded result | Backend job/lock/authorization tests pass. Workflow skips successfully if its secrets are absent. Hosted scheduler secrets, recent successful runs, clock behaviour and alerts were not inspected |

## Actual architecture and deployment uncertainty

Angular 19 SPA uses standalone routes, Signals/RxJS, ngx-translate and hls.js. SSR source exists but angular.json does not enable SSR/prerendering. Vercel output code proxies same-origin `/api`, adds crawler metadata routes, then SPA fallback. JWT access tokens stay in memory; refresh uses httpOnly cookies, with transitional JSON-body exposure enabled by default. Django/DRF owns users, roles and data; Supabase Auth is not used.

Django settings select PostgreSQL via DATABASE_URL and isolated SQLite in test mode. `render.yaml` binds a Render database; CLAUDE.md and current user context describe Supabase. A dashboard override could explain this. **No hosted database connection was made and no provider identity is certified.** Tests prove SQLite behaviour only, including migration execution; PostgreSQL locking, collation and contention require separate evidence.

R2 public/private buckets are routed by object-key prefix. Non-debug startup refuses an omitted private bucket configuration, a newer protection missing from the old architecture notes. Configured bucket names do not prove the buckets are distinct/non-public or correctly permissioned. Actual bucket policy, CORS, byte-range access and expiry were not tested remotely.

FFmpeg runs in a daemon thread after upload, with a separate polling worker available. The free-tier tick registry resets stale transcodes to failed but does not run the film transcode worker. Automatic film retry after a killed web-process thread is therefore not supplied by that registry alone; without a running worker or explicit retry trigger, HLS can remain failed. The full Render file declares worker/crons, while its own comment instructs free deployments to use web-only plus an external tick. Actual services were not inspected.

EmailOutbox capture is a real application path: no provider backend is called in captured mode; admin-only body previews are audit logged for verification/reset and rendered sandboxed in the frontend. This satisfies the inspected demo slice, not external email delivery. Default selection depends on configured provider settings; operators should explicitly set captured mode for a deterministic provider-free demo.

## Conflicts and decisions kept open

| Item | Evidence | Audit treatment |
|---|---|---|
| PPV amount | User prompt says Frw 1,000; Movie.DEFAULT_FILM_PRICE is 500 at `backend/apps/movies/models.py:13`; frontend guidance still says 1,000; checkout charges the actual movie.price | Highlight for decision only, as requested. No price changed. Admin configuration and existing film rows can differ from defaults |
| One view/device or permanent ownership | `docs/pay-per-view-policy.md:3` records one view/device as decided, with existing-purchases question; settings default flag off; frontend instructions describe pending sign-off | Both implementations are tested; hosted effective policy UNVERIFIED. Do not silently call the default compliant with the original one-view brief |
| Producer approval | Old migration 0025 adds approval; migration 0035 removes it; current permissions and E2E permit upgrade after profile + contract, no admin approval | Current repository behaviour supersedes the old implemented workflow. Whether it replaces a blueprint acceptance criterion cannot be decided without that source |
| Marketplace moderation/fees | migrations 0008/0010 and current services use automatic publication and yearly memberships, retaining legacy rows; older comments describe per-video review/fees | Record current code, retain document reconciliation as unresolved; no silent switch back to an old plan |
| Database | Render blueprint vs Supabase instructions/user context | Deployment provider unverified; no migration recommendation |
| Architecture notes | Notes say private bucket may silently fall back and no CI exists; current settings fail closed outside debug and ops-tick workflow exists | Notes are stale for these claims. Ops workflow is scheduling, not a test/build CI gate |
| Backup retention/dates/financial assumptions | Governing business/blueprint/cost documents absent | BLOCKED-source; no invented retention period or financial/date comparison |

## Non-functional status and deferred full scope

| Area | Status | Remaining evidence/capability |
|---|---|---|
| Real upload/transcode/playback on current stack | UNVERIFIED, relevant to demo | One owned sample must complete actual upload → processing → private stream → decoding/seek/resume, including failure/retry, from the deployed frontend |
| Device/browser support | UNVERIFIED | Chromium local journey coverage only; no Safari/native HLS, iOS, Android or browser matrix established |
| Low bandwidth/data use | PARTIAL | ABR renditions 360p–1080p and player quality selection exist. DataSaverService suppresses selected presentation/media loading based on browser hints; it is not an account-level video bitrate policy. No measured slow-network session |
| Accessibility | FAIL/PARTIAL | Concrete lint error; captions/keyboard/focus code exists. No screen-reader audit or complete WCAG conformance result |
| Performance/capacity | UNVERIFIED | Build size known; no startup/rebuffer metrics, LCP/INP/CLS measurement or concurrency/load test against target. Missing blueprint prevents numeric pass/fail thresholds |
| Availability/job reliability | UNVERIFIED | Health/ready endpoints and DB job locks tested; no uptime history, sleeping-instance rehearsal or hosted recent JobRun evidence. Registry budget bounds job starts, not an already-running command |
| Backup/restore and retention | UNVERIFIED / BLOCKED-source | Operational docs recommend backup/restore; no executed restore, automated backup configuration or approved retention target found in inspected sources |
| Cost controls | PARTIAL | Usage estimates, assumptions and measured/estimated/unknown labels implemented/tested; not a provider billing feed or proven hard spending cap. No current prices/exchange rates/free-tier entitlement claimed |
| Monitoring and audit | PARTIAL | Request IDs, redaction, admin audit and job history tested; external alert delivery/on-call/dashboard configuration unverified |
| Security | PARTIAL | Auth, role/ownership, token hashing, media gating and private-storage routing tested; AUD-001/AUD-002 open; hosted bucket/proxy configuration and penetration testing unverified |
| Automated CI acceptance gate | UNVERIFIED/absent in inspected workflows | Backend workflow schedules ops; no checked-in test/build CI workflow found for either repo. Deployment Git integrations are not evidence of required tests being enforced |
| Custom domain | DEFERRED production dependency | User says absent; no demand to purchase one for a local demo |
| Live email | DEFERRED production dependency | Captured application messages verified; deliverability/domain validation not established |
| Live DPO | DEFERRED production dependency | Mocked purchase boundary and simulated settlement tested; no real settlement/refund/payout claim |
| Commercial DRM | DEFERRED in `docs/production-demo.md` | AES-128 HLS, signed URLs and watermark are implemented options; not Widevine/FairPlay/PlayReady/license-service integration |
| Full blueprint/security/NFR/DoD compliance | BLOCKED-source | Missing documents cannot be replaced with Netflix feature lists |

## Streaming-app comparison — optional, not new requirements

Netflix documents playback/data-use preferences, subtitles, profiles and compatible-device/offline options ([Getting started](https://help.netflix.com/en/node/102377), [data-use controls](https://help.netflix.com/en/node/87), [video quality](https://help.netflix.com/en/node/13444)). These are comparison references only; Netflix's subscription/device model is not automatically appropriate to IKIGEMBE's PPV and casting model.

IKIGEMBE already has catalog discovery, My List, progress/resume, quality selection, captions and explicit playback errors in code. The most useful immediate comparison is whether those controls work smoothly with real media and a weak connection; that remains unmeasured here. Persistent user-selectable data limits, household profiles/parental controls, offline downloads, TV apps and personalized ranking are optional product decisions. Their absence is not scored as a failed IKIGEMBE requirement without an authoritative source.

## Decision guidance

For a controlled local demo, the verified account/payment/publication/casting/refund paths are credible. Before declaring the hosted demo ready, obtain actual sample playback/upload evidence, hosted configuration and scheduler evidence, and rehearse the journeys with the effective PPV policy. Resolve the concrete quality/test failures or keep them explicitly visible.

Before a live transition, address token replay, simulated entitlements, deletion error handling and durable receipt creation; decide PPV price/policy; complete or explicitly defer localization and provider integrations; then validate PostgreSQL concurrency, private storage, restore and operational targets. Missing email, a domain or live payment keys alone are not grounds to reject the controlled demo. Conversely, a working simulator is not evidence that the complete blueprint is fulfilled.
