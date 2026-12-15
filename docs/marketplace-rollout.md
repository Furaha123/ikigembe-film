# Email, talent upload and casting rollout

## Render and frontend routing

Set `FRONTEND_URL` to the bare frontend origin on every Render service and cron that loads Django settings. Use `http://localhost:4200` locally with `DEBUG=True`. Give staging its own origin and set `DEPLOYMENT_ENV=staging`. The proposed production value is `https://ikigembefilmarts.rw`. The repository blueprint leaves the value to the Render dashboard. Confirm domain ownership, TLS and frontend assignment before changing it.

`EMAIL_ASSET_ORIGIN` is optional and defaults to `FRONTEND_URL`. If set, serve `/assets/ikigembe.log.png` publicly over HTTPS at that origin. Use the same value for email-producing web services and jobs. Changing `FRONTEND_URL` also changes the origin of payment return URLs. Check the provider configuration and test the existing `/payment/return` route in the sandbox.

Set the frontend deployment’s `BACKEND_ORIGIN` to the matching Django origin and include the frontend origin in Render’s `EXTRA_CSRF_TRUSTED_ORIGINS` where needed. Test direct navigation to `/verify-email` and `/reset-password`, plus an `/api` request through the frontend. With authorized environment access, run `python manage.py inspect_outdated_email_urls` before enabling new email traffic. The command returns pending counts by message type and leaves the queue untouched.

## Private R2 bucket

- Allow the exact frontend origin for each environment on its respective bucket. Keep the bucket private.
- Allow `PUT` for uploads and preserve required `GET` and `HEAD` rules for signed playback. Allow `Content-Type` and any additional request headers observed in the browser’s preflight. Expose `ETag` on successful part responses.
- Keep an R2 lifecycle rule to abort incomplete multipart uploads after seven days. For fully completed but unlinked actor objects, review the dry run from `python manage.py cleanup_actor_uploads`. Run with `--apply` during a scheduled maintenance job after validating the dry run. The command checks database references and locks the slot before deleting.
- Capture a staging upload with an already-entitled actor and a valid MP4. Record origin, request method, status, duration, part number, ETag presence, slot ID and final state. Omit signed URLs, ETag values, cookies and tokens. Repeat with a producer and confirm signed playback.

## Application API and enablement

`POST /api/marketplace/actor-videos/` accepts omitted `title` and `description`. It uses the database ID for a stable generated label and retains a replacement’s label. Older clients can still submit explicit metadata. `submission_key` resumes a slot without another payment.

`POST /api/marketplace/casting-calls/<id>/apply/` requires a nonempty `video_ids` array of positive integers once `CASTING_REQUIRE_TALENT_VIDEO=True`. The server checks owned, approved videos and stored objects. Clients can handle `invalid_video_ids`, `video_required`, `video_unavailable` and retryable `video_check_unavailable` errors. Existing applications retain their original attachments.

The actor profile API retains `is_listed`. Angular presents consent and withdrawal actions for eligible adults, saved through the actor profile form. The server forces unlisted visibility for minors and unknown ages and defaults newly created profiles to unlisted.

1. Configure Render and R2 in staging. Deploy Django with casting enforcement disabled, then deploy Angular.
2. Verify actor and producer uploads, email links, payment sandbox returns and profile consent. Enable casting enforcement in staging and check valid and missing attachments.
3. Configure production and deploy Django with casting enforcement disabled. Deploy Angular and confirm that the upload and casting flows are available and serving the updated version before enabling the server flag.
4. Verify the talent heading and wizard at mobile and desktop widths, in English and Kinyarwanda and at 200% zoom. Confirm consent withdrawal and historic application visibility.
