# Available-source inventory

This is the audit baseline. See [the remediation record](../audit-fixes-2026-10-19.md) for subsequent fixes and current test results.

This inventory is limited to the user's audit prompt and the repository sources inspected. The three requested input documents are unavailable. It does not claim complete M1–M17 coverage. Stable IDs below must be retained when the missing documents are supplied; add source mappings rather than renumbering.

Types: **E** explicit user requirement; **R** repository policy/implemented feature, not a newly inferred business requirement; **D** unresolved business/configuration decision; **O** optional industry comparison. PASS-local is restricted to the execution slice in REPORT.md. B paths are relative to adjacent `ikigembe_backend`; F paths are relative to frontend repository. Test evidence refers to the fresh executed suites; API tests using mocks are not full browser/provider acceptance.

## Source completeness

| ID | Type | Requirement/source | Status/evidence |
|---|---|---|---|
| SRC-001 | E | User Input documents: strategic website requirements | BLOCKED-source; strategic plan missing |
| SRC-002 | E | User A: blueprint M1–M17 atomic requirements | BLOCKED-source; names and acceptance criteria unknown |
| SRC-003 | E | User A: feature tables and backlog | BLOCKED-source |
| SRC-004 | E | User A: blueprint security requirements | BLOCKED-source; security implementation assessed separately |
| SRC-005 | E | User A: NFR targets | BLOCKED-source; no numeric compliance claim |
| SRC-006 | E | User A: testing strategy | BLOCKED-source |
| SRC-007 | E | User A: Definition of Done | BLOCKED-source |
| SRC-008 | E | User A: cost controls and operating assumptions | BLOCKED-source; implemented usage features assessed separately |
| SRC-009 | E | User A: document dates and financial conflicts | BLOCKED-source |
| SRC-010 | E | User A: backup retention/free-plan conflicts | BLOCKED-source; no invented retention or current-tier claim |

## Accounts and permissions

| ID | Type | Atomic requirement / source | Trace and evidence | Status |
|---|---|---|---|---|
| ACC-001 | E | User C Accounts: register | F register form/AuthService → B users.views.RegisterView:112 → RegisterSerializer → User; demo-journey browser test | PASS-local |
| ACC-002 | E | Login | F login → B LoginView:229 → password + verification + lock checks → session; browser and security tests | PASS-local |
| ACC-003 | E | Logout/revoke session | AuthService → B LogoutView:683 → session-key + blacklist + cookie; users.tests_security | PASS-local API; not standalone browser logout acceptance |
| ACC-004 | E | Generate verification message through real logic | RegisterView → EmailVerificationToken → emails → EmailOutbox; demo-journey reads admin capture and verifies | PASS-local capture |
| ACC-005 | E | Verification expiry | B users.models.EmailVerificationToken:316, 24 hours; tests_email_verification | PASS-local API |
| ACC-006 | E | Verification single use | B users.models._OneTimeToken.consume:287 conditional update + VerifyEmailView:807; tests_email_verification | PASS-local API |
| ACC-007 | E | Verification secure token storage | B users.models:237 uses purpose-specific digest; migrations 0042/0043; tests_email_verification | PASS-local token table; protected captured bodies still contain links |
| ACC-008 | E | Resend replaces old verification link | B ResendVerificationView:870 + token.make; tests_email_outbox | PASS-local API |
| ACC-009 | E | Reset email generated | ForgotPasswordView:567 → token + queue; tests_email_outbox | PASS-local capture/API |
| ACC-010 | E | Reset expiry | PasswordResetToken:301, 1 hour; reset/token tests | PASS-local API |
| ACC-011 | E | Reset single use | ResetPasswordView:612 → conditional consume + password/session update; tests_email_outbox and verification/security suites | PASS-local API |
| ACC-012 | E | Change password | ChangePasswordView:726 → validate password → session rotation; tests_security | PASS-local API |
| ACC-013 | E | Refresh rotation | TokenRefreshView:430 → blacklist/new JTI/cookie; users.tests | PARTIAL; AUD-001 repeated replay |
| ACC-014 | E | Reused refresh refused outside intended allowance | _rotatable_refresh_token:408 + cache marker | FAIL; probe accepts same token five times and renews marker |
| ACC-015 | E | Revocation/logout or login elsewhere ends refresh | TokenRefreshView compares session key; users.tests cookie/session cases | PASS-local API within supported issued-token model |
| ACC-016 | E | Expired/invalid account tokens refused | Token signature/expiry + _OneTimeToken expiry; users test suites | PASS-local API; full race matrix not established |
| ACC-017 | E | Verification enforced on purchases/actions | users.authentication.enforce_email_verification uses current row; tests_email_verification protected endpoints | PASS-local API |
| ACC-018 | E | Viewer/actor permissions | IsViewerRole + marketplace ActorBaseView:192; marketplace tests, access browser tests | PASS-local tested routes; actor is Viewer + profile |
| ACC-019 | E | Producer permissions | IsProducerRole/IsReadyProducer + owner lookups; setup tests and browser journey | PASS-local tested routes |
| ACC-020 | E | Admin permissions | IsAdminRole + AdminBaseView, marketplace admin views, browser access tests | PASS-local tested routes; not exhaustive route penetration test |
| ACC-021 | E | Resource ownership | Upload metadata, producer/actor queries, payment owner queries; upload/marketplace/payment tests | PASS-local API tested operations |
| ACC-022 | E | Deactivation/suspension | B users.admin_views suspend endpoints → is_active/account_status; auth rejects inactive; tests_admin/setup | PASS-local API |
| ACC-023 | E | Account deletion | AdminUserDeleteView:574 → User.delete → protected ledger graph | FAIL for financially linked account; AUD-003 |
| ACC-024 | D | Producer approval/verification policy | users migration 0035 + IsReadyProducer; current no-admin-approval flow | DECISION/document reconciliation; implementation tests pass |
| ACC-025 | E | Producer public profile visibility | F producers-list/profile → MovieService → B movie producer public views/querysets | UNVERIFIED complete browser/privacy acceptance; inspected routes and API tests insufficient for all visibility states |
| ACC-026 | R | Producer onboarding cannot be skipped | readyProducerGuard → API IsReadyProducer → onboarding_completed + active contract | PASS-local browser + tests_producer_setup |
| ACC-027 | R | Signed versioned agreement with identity evidence | B contracts agreement/views/identity → private storage + contract hash/version/audit; tests_signing and producer browser journey | PASS-local logic; hosted private identity storage UNVERIFIED |
| ACC-028 | R | Google identity verification | B GoogleAuthView:293 verifies ID token/email_verified; tests_security | PASS-local mocked boundary; real Google sign-in UNVERIFIED |
| ACC-029 | R | Auth secrets kept out of browser persistent storage | F AuthService:92 + interceptor; B users.cookies | PARTIAL; in-memory access/httpOnly refresh, transitional refresh JSON exposure defaults on |

## Public site, films and media

| ID | Type | Atomic requirement / source | Trace and evidence | Status |
|---|---|---|---|---|
| FIL-001 | E | Home | F HomeComponent.load → featured/catalog/genres/HomepageService → B catalog/homepage → UI | PARTIAL; API and browser visits verified, all section/layout permutations not verified |
| FIL-002 | E | Featured films | Home → catalog.FeaturedMovieView or published config → listed/released MovieSerializer; CMS tests | PASS-local API |
| FIL-003 | E | Public trailers | Detail/preview/player → public trailer URL; paid media fields separate | PARTIAL; real trailer decoding/storage UNVERIFIED |
| FIL-004 | E | Coming-soon titles | catalog availability/upcoming → release_state and UI; film-purchase browser case | PASS-local |
| FIL-005 | E | Catalog | FilmsComponent → MovieService.getCatalog → catalog.CatalogView:48 → filtered Movie queryset | PASS-local API; full browser filters not covered |
| FIL-006 | E | Genres | Genre table + GenresView + editor validation; tests_genres/catalog | PASS-local API |
| FIL-007 | E | Filters | CatalogView q/genre/language/year/availability → queryset; tests_catalog | PASS-local API; UI request-order race not independently tested |
| FIL-008 | E | Sorting | CatalogView SORTS → stable queryset ordering; tests_catalog | PASS-local API |
| FIL-009 | E | Search | F FilmsComponent URL filter → B title/overview/cast/director query, 100-char cap; tests_catalog | PASS-local API |
| FIL-010 | E | Pagination | CatalogView._page caps page_size at 48, response counts; tests_catalog | PASS-local API |
| FIL-011 | E | Film detail | MovieDetailComponent:35 → MovieService → serialized Movie; browser film visits | PASS-local tested films |
| FIL-012 | E | Cast and crew | Movie fields/serializers + detail rendering; catalog search supports cast/director | PARTIAL; completeness against missing blueprint unknown |
| FIL-013 | E | Related films | B catalog.RelatedMoviesView:136 genre/producer scoring → MovieSerializer → detail UI | PASS-local API; ranking is deterministic, not personalized |
| FIL-014 | E | Share links | F share/SEO services + B crawler metadata + Vercel bot route tests | PARTIAL; actual external unfurl unverified; no external message sent |
| FIL-015 | E | Save draft | Producer editor → save_as_draft → Movie.approval_status=draft | PASS-local backend lifecycle tests |
| FIL-016 | E | Submit for review | producer submit API → lifecycle.submit validates assets → pending_review | PASS-local backend lifecycle tests |
| FIL-017 | E | Review/change request | Admin movies → B admin views → status + notification/audit | PASS-local backend editing/audit tests; all UI paths unverified |
| FIL-018 | E | Approve | Admin API → approved or awaiting contract → notification/publication constraints | PASS-local backend tests |
| FIL-019 | E | Reject | Admin API → rejection state + feedback/resubmit | PASS-local backend editing tests; full UI resubmit unverified |
| FIL-020 | E | Schedule | Admin dialog → lifecycle.schedule with offset and future validation → release_at | PASS-local browser persisted workflow |
| FIL-021 | E | Publish/unpublish | Admin dialog → lifecycle.publish/unpublish + blockers + audit → catalog visibility | PASS-local browser workflow |
| FIL-022 | E | Backend release gating | listed/released → initiate 409 / stream 403 before binding/counting; tests_release | PASS-local API/browser coming-soon case |
| FIL-023 | E | Direct paid media access gating | Private FileFields + serializers omit paid URLs → stream/proxy entitlement → R2 presigning | PARTIAL; local security tests pass, real bucket public-access policy UNVERIFIED |
| FIL-024 | R | Multipart upload ownership | UI upload service → initiate/sign/complete/abort → metadata uploader checks/private routing | PASS-local mocked API tests; browser-to-R2 flow UNVERIFIED |
| FIL-025 | R | Transcoding/renditions | file attachment → start_hls_transcode thread or worker → ffmpeg → R2 HLS → ready | UNVERIFIED real execution; failed-thread retry on free web-only stack not proven |
| FIL-026 | R | HLS token expiry/tampering/path safety | playback signing + _token_movie + rewrite_playlist → private object | PASS-local mocked tests; real network chain UNVERIFIED |
| FIL-027 | R | Encrypted film has no direct MP4 fallback | direct_mp4_allowed and stream readiness failure; tests_playback/hls_security | PASS-local API; encryption is not commercial DRM |
| FIL-028 | R | Playback pause/seek/quality/error controls | VideoPlayer component and specs | PARTIAL; real media/browser network session UNVERIFIED |
| FIL-029 | R | Progress/resume | WatchProgressService → progress endpoint/trusted duration → model → detail startAt | PASS-local API/unit slices; actual watch/resume UNVERIFIED |
| FIL-030 | R | Subtitles | private subtitle metadata → stream response → player tracks/menu | PASS-local mocked API/unit slices; actual subtitle synchronization UNVERIFIED |
| FIL-031 | R | My List | MovieService/list endpoint → per-user list model → cards | PASS-local API tested visibility/ownership; full UI add/remove unverified |
| FIL-032 | D | One view/one device policy | flag + server-issued ID + authorize_playback + progress consumption + session token | PASS-local policy tests when enabled; hosted flag and legacy-purchase decision UNVERIFIED |
| FIL-033 | E | CMS | Admin CmsService → admin-only CMS API → CmsPage → sanitized public body | PASS-local API; hosted content UNVERIFIED |
| FIL-034 | E | Legal pages | terms/privacy/refund routes → localized CMS; built-in terms/refund fallback | PARTIAL; legal adequacy and hosted content not certified |
| FIL-035 | E | Contact/about | public CMS slugs → published content or missing state | UNVERIFIED hosted actual content; route existence alone not PASS |
| FIL-036 | E | Ads/sponsors where required | AdSlot → live campaign API/window → creative + impression/click tracking | PASS-local API/unit slices; real creatives/visibility tracking UNVERIFIED |

## Payments, marketplace and administration

| ID | Type | Atomic requirement / source | Trace and evidence | Status |
|---|---|---|---|---|
| PAY-001 | D | PPV Frw 1,000, user permits discrepancy | Current model default 500; checkout uses stored Movie.price, admin-only pricing | DECISION; no change made |
| PAY-002 | E | Backend payment lifecycle in demo | PaymentModal → initiate → Payment → demo outcome → resolve_deposit → history | PASS-local simulated only |
| PAY-003 | E | Controlled simulator | DemoCheckoutView:448 owner + flag + demo gateway + Pending checks | PASS-local scenarios/security tests |
| PAY-004 | E | Production-safe demo boundary | settings disallow demo next to merchant keys; disabled endpoint 404; pending demos fail | PARTIAL; completed demo entitlement survives flag-off, AUD-002; no explicit production environment latch |
| PAY-005 | E | Webhook validation boundary | B views webhook/callback → gateway verify → amount/currency checks | PASS-local mocked boundary; live provider authenticity UNVERIFIED |
| PAY-006 | E | Ledger | resolve_deposit transaction → finance.ledger.record_payment + uniqueness/simulated flag | PASS-local API/tests |
| PAY-007 | E | Receipts generated and safely inspectable | resolve_deposit → receipts.send_receipt → inbox/outbox/owner receipt API | PARTIAL; successful capture/browser receipt passes; AUD-004 queue-creation failure |
| PAY-008 | E | Entitlement/service activation backend only | Completed Payment or membership grant in transaction; no client-owned paid flag | PASS-local tested settlement; live transition caveat AUD-002 |
| PAY-009 | E | Decline/cancel/expiry grants no access | demo scenarios + resolve_deposit Failed; tests_demo/DPO/browser decline | PASS-local simulated |
| PAY-010 | E | Pending/delayed outcome handling | demo scenario timestamp + polling/reconcile; tests_demo | PASS-local simulated API |
| PAY-011 | E | Duplicate confirmations idempotent | conditional status update + unique ledger/service; tests_demo + browser journey | PASS-local simulated/SQLite; PostgreSQL concurrent callbacks UNVERIFIED |
| PAY-012 | E | No self-granted live access | server price/ownership/release/status checks; external verifyToken/deposit read | PARTIAL; no arbitrary frontend grant found in inspected chain; AUD-002 inherited simulated access |
| PAY-013 | E | Live DPO integration/settlement distinct | gateways DpoGateway + mocked tests_dpo | DEFERRED/UNVERIFIED real merchant flow |
| PAY-014 | E | Refund capability distinct | refunds model/service → admin audit → provider/manual confirmation → ledger reversal → access revoked | PASS-local demo refund; DPO automatic adapter DEFERRED |
| PAY-015 | E | Real receipt deliverability distinct | outbox → configured EMAIL_BACKEND | DEFERRED; capture does not prove delivery |
| PAY-016 | R | Duplicate open purchase prevention | start_deposit user lock + one_open → 409 existing attempt | PASS-local tests; real DB contention UNVERIFIED |
| PAY-017 | R | Finance totals distinguish simulated money | LedgerEntry.simulated/in_scope + receipts/reports/admin totals | PASS-local tests; distinction does not remove entitlements |
| MKT-001 | R | Actor yearly membership | membership purchase → server quote → settlement → Membership validity → slot/apply gate | PASS-local API; entire purchase/video UI UNVERIFIED |
| MKT-002 | R | Producer directory plans | active Membership/legacy pass → SearchAccessBaseView → directory/detail/shortlist | PASS-local API; all browser/privacy combinations UNVERIFIED |
| MKT-003 | R | Paid casting publication | producer wizard → owner/setup validation → Payment or full plan → published call | PASS-local browser casting journey |
| MKT-004 | R | Casting application ownership/deadline | actor apply → membership and current deadline → CastingApplication + notification | PASS-local API tests; full UI UNVERIFIED |
| MKT-005 | R | Talent validation/replacement | multipart complete → ffprobe/container/duration/size → approved or upload_failed → replace old slot only on success | PASS-local mocked tests; real media UNVERIFIED |
| MKT-006 | R | Marketplace expiry/reminders | marketplace_jobs → calls/memberships → notifications/outbox | PASS-local job tests; hosted trigger UNVERIFIED |
| ADM-001 | R | Revenue allocation/statements | ledger → configured tax/contract split → closed period + producer statement | PASS-local finance tests; business rates unapproved by missing plan |
| ADM-002 | R | CSV/PDF reports | frozen MonthlyReport → admin download → CSV formula escaping/reportlab | PASS-local finance tests; all report browser paths UNVERIFIED |
| ADM-003 | R | Monthly payout | statement → payout details/admin → demo/manual/DPO adapter | PARTIAL; demo/manual tests pass, DPO transfer intentionally disconnected |
| ADM-004 | R | Abuse report moderation | ReportButton → authenticated report + uniqueness/rate limit → admin resolve/audit | PASS-local API tests; not full browser moderation acceptance |
| ADM-005 | R | Analytics truth boundary | client allowlist + dedup/no query/Do Not Track; server trusted settlement/playback events | PASS-local API tests; never used for entitlement |

## Non-functional and operational requirements

| ID | Type | Atomic requirement / source | Evidence/status |
|---|---|---|---|
| NFR-001 | E | Equivalent stack behaviour, not mandatory AWS | Current R2/Render/Vercel/Django inspected; no AWS migration required by this audit |
| NFR-002 | E | Judge actual architecture/integrations | Repository architecture established; deployed overrides UNVERIFIED |
| NFR-003 | E | No custom domain in demo | User-stated absence; production dependency DEFERRED, not local demo failure |
| NFR-004 | E | No live sending service in demo | Captured mode logic PASS-local; hosted effective mode UNVERIFIED |
| NFR-005 | E | No live merchant credentials in demo | Fake/blank provider environment in E2E; live merchant acceptance DEFERRED |
| NFR-006 | E | Safe account token handling | Digest/expiry/consume PASS-local; admin-only captured-body permission PASS-local; no public capture endpoint found in inspected routes |
| NFR-007 | E | Deployment/job chain verified rather than file existence | DB JobLock/JobRun and tick tests PASS-local; GitHub secret configuration/recent hosted execution UNVERIFIED |
| NFR-008 | E | Background jobs actually scheduled | Workflow cron exists, skips if secrets absent; installed external scheduler UNVERIFIED |
| NFR-009 | E | Migrations complete | Full backend tests apply graph and drift check finds none; hosted migration application UNVERIFIED |
| NFR-010 | E | Configuration-dependent failure handling | Private bucket and demo/live-key fail-closed checks inspected; complete hosted configuration UNVERIFIED |
| NFR-011 | R | Accessibility lint | FAIL at monthly-reports HTML:48; no blanket WCAG claim |
| NFR-012 | R | Complete Kinyarwanda | PARTIAL; 2,189 identical values and native review outstanding |
| NFR-013 | E | Non-functional performance targets | UNVERIFIED; build size measured, missing target/field/load measurements |
| NFR-014 | E | Security acceptance | PARTIAL; auth/media/ownership suites pass, replay and demo-transition findings open, no full penetration test |
| NFR-015 | E | Backup retention/recovery | UNVERIFIED operational recovery; exact target BLOCKED-source |
| NFR-016 | E | Free-plan capability vs assumptions | UNVERIFIED deployment compatibility; full Render file declares workers/crons, web-only alternative needs scheduler and transcode-retry evidence; no current pricing claims |
| NFR-017 | E | Cost controls | PARTIAL estimated usage/admin assumptions; no live provider bill/cap proof; source plan missing |
| NFR-018 | R | Request IDs/error redaction | PASS-local ops tests; actual provider/dashboard logging UNVERIFIED |
| NFR-019 | R | Health/readiness | PASS-local health, DB/cache failure and migration checks; hosted availability UNVERIFIED |
| NFR-020 | R | CI test/build gates | No checked-in test/build workflows found in inspected repos; ops scheduler is not test CI |
| NFR-021 | E | Test acceptance | Backend/browser/build pass; lint fails; full frontend unit run initially interrupted, rerun recorded in RESULTS.md |
| NFR-022 | R | Paid-media protection beyond signed links | AES-128/watermark code exists; commercial DRM explicitly DEFERRED by production-demo.md |
| NFR-023 | E | No false success on real playback | UNVERIFIED real playable sample; E2E storage intentionally fails and suite passes authorization, not decoding |
| NFR-024 | E | Privacy/permission end-to-end | Local role/ownership tests support selected endpoints; deployed storage policy, complete public-profile field review and retention remain UNVERIFIED |

## Optional comparisons, not unmet requirements

| ID | Type | Comparison | Treatment |
|---|---|---|---|
| OPT-001 | O | Persistent explicit data-use preference | Netflix comparison; IKIGEMBE ABR/manual quality exists, automatic DataSaver hints are narrower; product decision |
| OPT-002 | O | Household profiles/parental controls | Product decision, not failed requirement |
| OPT-003 | O | Offline download/TV applications | Product decision, not failed requirement |
| OPT-004 | O | Personalized recommendation ranking | Related films exist; advanced personalization is not required without source evidence |

For complete risk descriptions, reproduction steps, limitations and comparison sources, read [REPORT.md](REPORT.md). Deferred and unverified rows remain visible regardless of demo tolerance.
