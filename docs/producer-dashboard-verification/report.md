# Producer Dashboard implementation

## Phase 1 · Full-film runtime

- Full films accept 600 through 2100 seconds inclusive. Django parses the measured duration as a decimal, checks for a video stream, and applies the limits before any rounding. The probe has a 15-second subprocess timeout. Downloads use conditional S3 reads and check the expected byte count.
- Verification records bind the measured duration or rejection to the source key, ETag and version ID when the storage provider supplies one. Browser metadata provides an early check. Unreadable browser metadata falls through to Django. Both the first multipart completion and its recovery path verify full films.
- Producer and admin create and replacement APIs, both producer resubmit endpoints, draft submission, admin approval, scheduling, publication, scheduled release, contract-triggered activation and Django Admin use the server-side rule. Force-ready returns a conflict directing the operator to retry processing.
- Replacement jobs keep the previous source and playlist available. A worker publishes its own output directory and swaps it in only if its database claim still matches. The catalog field `duration_minutes` remains editable metadata. Measured duration drives the direct playback URL lifetime and watch-progress calculation. Existing catalog duration remains the fallback for legacy sources.
- The migration preserves original sources for already-released films and past purchases, including old HLS-only records. Scheduled and review-stage films must verify before the next gated transition. Trailer, advertisement and actor talent validation retain their existing paths.
- The cleanup command skips referenced and previously attached sources, uses conditional object deletion, and aborts incomplete multipart uploads older than seven days. It starts in dry-run mode.

## Phase 2 · Agreement confirmation

The success route now reads authenticated contract status on every visit. It shows approval only for an active agreement, displays the actual expiry date in the active locale and Kigali time, and handles expiring, expired, inactive, loading and unavailable states. The neutral card uses a gold approval icon, one renewal reminder covering 30, 14 and 7 days, and the existing movie and dashboard destinations. Signing, agreement contents and renewal timing use the existing contract flow.

## Phases 3 and 4 · Color, loading and focus

- Replaced Producer and toast `#4ade80` with `--ik-success` where the state conveys success. Decorative earnings and analytics treatments use `--ik-gold`, `--ik-text` and neutral surfaces.
- Replaced sky and teal chart colors, including `#2dd4bf`, `#4f9ef7` and `#93c5fd`, with gold, white and muted token values. Movie-detail series also use distinct markers and line styles. Payment and marketplace informational styles use `--ik-surface-raised`, `--ik-border` or `--ik-border-strong` and muted text.
- Toasts use surface, border, text, gold, focus, success and danger tokens. Primary actions use gold and on-gold. Focus rings use `--ik-focus`. Upload and agreement states have live feedback. Wallet loading reserves room for the balance card, movie screens expose busy states, and charts and loaders respect reduced motion.

## Migration, API and deployment

Apply `movies.0030_full_film_duration` before starting the updated web and transcode processes. Restart both together so only workers that understand staged replacements can publish new HLS output. Provide FFmpeg and FFprobe on the worker and FFprobe on the API host. Confirm the web request timeout can accommodate a full-file read and a 15-second probe. Keep application-minted full-film keys immutable and allow conditional reads and deletes on the private bucket. Older scheduled sources can be verified by the existing release job. The upload API returns 422 for invalid media and 503 for retryable storage or probe failures.

Run `manage.py cleanup_full_film_uploads` in dry-run mode against staging before scheduling `manage.py cleanup_full_film_uploads --apply`. Private bucket credentials need object and multipart listing, conditional deletion and multipart abort permissions. Previously attached media and superseded HLS trees are retained to protect playback. PostgreSQL concurrency and conditional deletes against production R2 still need staging verification. Nothing was deployed and no live bucket was cleaned.

## Verification

- 192 Django workflow, probe, cleanup, media playback, contract, ad and actor tests passed. The media tests exercised real FFmpeg and FFprobe.
- 102 Angular ChromeHeadless tests passed, including exact fractional boundaries, unreadable browser metadata, upload and replacement flows, toast and payment modal. The local headless launcher needed GPU and sandbox flags to start in this environment.
- 11 Playwright tests passed across the relevant Producer, Viewer and Admin routes, Producer setup with zero films, slow and failed status requests, language formatting, reduced motion, focus and mobile and desktop layouts. Actor upload behavior was checked in Django. Playwright used its isolated SQLite and local backend stack.
- Production build and E2E type checking passed. The wallet stylesheet is 22.57 kB against the 20 kB budget. It was already over budget before these changes. Repository lint still reports 32 errors and one warning in existing code.
- The translation checker still reports the existing missing `admin.payments.fulfillmentPending` and `admin.payments.nextReconcileAt` keys and existing untranslated Kinyarwanda strings. The full-film and agreement strings added here have English and Kinyarwanda values.

## Screenshots

- [Agreement before](agreement-before.png)
- [Agreement after](agreement-after.png)
- [Mobile Producer Dashboard](dashboard-mobile.png)

## Changed files

### Angular and Playwright

- `e2e/producer-contract-success.spec.ts`
- `e2e/producer-dashboard-layout.spec.ts`
- `e2e/producer-setup.spec.ts`
- `src/app/admin/pages/movie-form/admin-movie-form.component.html`
- `src/app/admin/pages/movie-form/admin-movie-form.component.ts`
- `src/app/producer/layout/producer-layout.component.scss`
- `src/app/producer/pages/contracts/_contract-flow.scss`
- `src/app/producer/pages/contracts/status-widget/contract-status-widget.component.html`
- `src/app/producer/pages/contracts/status-widget/contract-status-widget.component.scss`
- `src/app/producer/pages/contracts/success/contract-success.component.html`
- `src/app/producer/pages/contracts/success/contract-success.component.scss`
- `src/app/producer/pages/contracts/success/contract-success.component.ts`
- `src/app/producer/pages/contracts/verifying/contract-verification.component.html`
- `src/app/producer/pages/dashboard/producer-dashboard.component.html`
- `src/app/producer/pages/dashboard/producer-dashboard.component.scss`
- `src/app/producer/pages/dashboard/producer-dashboard.component.ts`
- `src/app/producer/pages/movies/movie-detail/producer-movie-detail.component.html`
- `src/app/producer/pages/movies/movie-detail/producer-movie-detail.component.scss`
- `src/app/producer/pages/movies/movie-detail/producer-movie-detail.component.spec.ts`
- `src/app/producer/pages/movies/movie-detail/producer-movie-detail.component.ts`
- `src/app/producer/pages/movies/movie-detail/producer-movie-detail.overlays.scss`
- `src/app/producer/pages/movies/producer-movies.component.html`
- `src/app/producer/pages/movies/producer-movies.component.scss`
- `src/app/producer/pages/upload/producer-upload.component.html`
- `src/app/producer/pages/upload/producer-upload.component.scss`
- `src/app/producer/pages/upload/producer-upload.component.spec.ts`
- `src/app/producer/pages/upload/producer-upload.component.ts`
- `src/app/producer/pages/wallet/producer-wallet.component.html`
- `src/app/producer/pages/wallet/producer-wallet.component.scss`
- `src/app/producer/pages/withdrawals/producer-withdrawals.component.scss`
- `src/app/shared/components/payment-modal/payment-modal.component.scss`
- `src/app/shared/components/toast/toast.component.scss`
- `src/app/shared/models/upload.interface.ts`
- `src/app/shared/services/movie-upload.service.ts`
- `src/app/shared/services/multipart-upload.service.ts`
- `src/app/shared/styles/marketplace-page.scss`
- `src/app/shared/utils/full-film-duration.spec.ts`
- `src/app/shared/utils/full-film-duration.ts`
- `src/app/shared/utils/upload-error.ts`
- `src/assets/i18n/en.json`
- `src/assets/i18n/rw.json`
- `src/styles.css`

### Django

- `apps/contracts/services.py`
- `apps/contracts/tests_signing.py`
- `apps/movies/admin.py`
- `apps/movies/full_film.py`
- `apps/movies/lifecycle.py`
- `apps/movies/management/commands/cleanup_full_film_uploads.py`
- `apps/movies/management/commands/transcode_movie.py`
- `apps/movies/management/commands/transcode_worker.py`
- `apps/movies/migrations/0030_full_film_duration.py`
- `apps/movies/models.py`
- `apps/movies/playback.py`
- `apps/movies/producer_views.py`
- `apps/movies/release.py`
- `apps/movies/testing.py`
- `apps/movies/tests_create.py`
- `apps/movies/tests_full_film.py`
- `apps/movies/tests_lifecycle.py`
- `apps/movies/tests_media_smoke.py`
- `apps/movies/tests_playback.py`
- `apps/movies/tests_release.py`
- `apps/movies/tests_upload.py`
- `apps/movies/transcoding.py`
- `apps/movies/views.py`
- `apps/users/admin_views.py`

The report and three screenshots are under `docs/producer-dashboard-verification/`.
