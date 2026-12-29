# Premium advertising banner

## Placement and delivery

- `/` uses `home_banner` for guests and signed-in viewers. `/browse` uses `browse_inline`. The default position is below the cinematic hero and before movie rows.
- Published section order and visibility are read from the homepage configuration. The first visible `home_banner` wins if a layout contains multiple references to that placement. The campaigns remain eligible for rotation. A missing banner is inserted at the default position unless a custom section already controls `home_banner`.
- Existing explicit positions stay in effect. To move an existing published banner, move its section above the movie rows in the homepage editor, preview the draft, and publish. Each published revision remains intact in history.
- `AdCampaign`, `AdsService`, `AdSlotComponent`, the CMS ad editor, and the existing homepage and reporting APIs handle these banners. Other placement IDs remain available.
- The API filters campaigns by placement, schedule, active and draft flags, privacy, and frequency caps. In the two primary placements, the frontend selects the highest eligible priority and advances through peers in campaign-ID order using a per-tab cursor. This rotates repeat visits within the tab. A fresh tab starts with the lowest eligible ID at the highest priority. Aggregate exposure depends on traffic, schedules, eligibility, and creative availability.
- Delivery requests are shared while pending for the same navigation, placement, session, and visitor context. Response tokens are private and bypass Angular transfer caching. The default homepage frame can reserve space while configuration loads. Its delivery starts once the published layout is available. Empty responses and failed images collapse the frame. A valid poster can remain if video playback fails.
- Images use lazy loading, async decoding and containment. Desktop framing is 3:1 and mobile framing is 16:9. Videos are poster-first and attach the MP4 source when playback is requested. Visibility, document state, competing sponsored videos, reduced motion, and Data Saver govern autoplay. A mounted banner refreshes when its campaign expires. Empty placements get another delivery request on a later visit.

## CMS, storage and API

- `/admin/cms/ads` supports desktop and mobile previews, uploads and upload progress, video posters, optional mobile creative files, and scheduling in Africa/Kigali. Status changes send a JSON PATCH with only `is_active`.
- Use JPEG, PNG or WebP for images and posters, and H.264 MP4 for video. The existing validation ceilings are 5 MiB for images, 25 MiB and 60 seconds for MP4, and 4096 × 4096 pixels. Suggested sizes are 1200 × 400 desktop and 960 × 540 mobile. Aim for 250 KiB or less per image or poster and 6–15 seconds and 3 MiB or less per video.
- The existing admin campaign endpoints accept multipart `poster` and `mobile_creative`. Mobile media matches the campaign's creative type. A video poster is required on creation and when converting or replacing video media without an existing poster. Legacy posterless video campaigns still deliver and permit schedule or status edits. The CMS uses an administrator-provided poster.
- Admin and public delivery responses include nullable `poster_url` and `mobile_creative_url`. Public delivery also includes `priority` and `ends_at`. The signed token, placement parameter, tracking endpoints, and `private, no-store` response policy are retained. HTTPS destinations are recommended. Valid legacy HTTP destinations remain accepted.
- `cms.0004_ad_banner_media` adds nullable file fields and the `RetiredAdMedia` table. It requires no campaign or homepage backfill. Uploads use existing UUID R2 keys. Failed writes roll back the campaign and clean up successfully uploaded objects from that write. Replaced or deleted assets are retained until the later of their old campaign end or 24 hours after retirement. Cleanup checks references in all three campaign media fields. The built-in Django admin routes media changes through the CMS by exposing the fields read-only and disabling direct campaign creation and deletion there.

## Reporting

- Impressions still require a successfully rendered creative at 50% visibility for one continuous second. The component and signed-event store deduplicate events. Video start comes from `playing`, and completion from `ended` after start. Admin previews generate no public events.
- Campaign and placement reporting, browser reach, CTR, video metrics, privacy exclusions and CSV export retain their existing definitions. Lifetime campaign counters can exceed event reports because the legacy unsigned path can increment counters without producing reporting events. Historical events and billing were left intact.

## Lab measurements

Three paired Chromium runs with 1440 × 800 viewport, isolated local servers, reduced motion, the same two eligible MP4 campaigns, a published duplicate slot, and a 450 ms homepage configuration delay. The baseline used frontend commit `f8a797e`. Values are medians. Media bytes are encoded response-body bytes.

| Metric | Before | After |
| --- | ---: | ---: |
| Delivery GETs per visit | 3 | 1 |
| MP4 bytes before any requested playback | 755,917 | 0 |
| Poster bytes before any requested playback | 0 | 16,959 |
| LCP | 336 ms | 316 ms |
| CLS | 0.116 | 0.0109 |
| CTA interaction duration, lab INP proxy | 40 ms | 40 ms |
| SQLite delivery queries without caps / with a capped candidate | 1 / 2 | 1 / 2 |

Installed Chrome also played an actual H.264 MP4 muted inline at a 390 px viewport and paused when scrolled out. Production R2 throughput, field INP and physical iOS playback remain unmeasured. Layouts with a hidden, empty or repositioned primary banner can still shift when the temporary default frame collapses or moves.

## Verification

- Angular unit suite passed all 867 tests. Production build, spec and Playwright type checks, translation-key check and lint on changed runtime files passed. The full frontend lint still reports 39 errors in other files. The build still reports a producer-wallet stylesheet budget warning.
- Django CMS passed all 58 tests. `makemigrations cms --dry-run --check` found no drift. The separate visitor-presence progress test returned 404 in both the pre-change and current CMS snapshots.
- Playwright passed nine scenarios covering sponsored banners, access and casting. The three advertising scenarios were rerun after final updates and passed. They cover guest and signed-in landing, browse, desktop/tablet/phone framing, ad API failures, CMS media upload and pause, and preview event isolation.

## Rollout

1. Apply `python manage.py migrate cms` on the backend with the existing production settings. Deploy Django before Angular so that campaign priority, expiry and media URLs are available immediately.
2. Deploy the Angular production build. Open `/`, signed-in `/`, `/browse` and `/admin/cms/ads` in staging. Verify an image campaign, a video with a poster, and an empty placement. Check all applicable homepage revisions in the editor.
3. Review explicit published banner positions. Publish layout changes only where editorial owners want the new default order. Confirm booked campaign placements, priorities and schedules in the existing ad table.
4. Add `python manage.py cleanup_retired_ad_media --apply` to the existing maintenance schedule. Run `python manage.py cleanup_retired_ad_media` first to list eligible objects and confirm bucket permissions. Failed deletes remain queued for retry.
5. A frontend rollback can continue using the old creative field with the additive schema in place. If rolling back Django as well, keep the media schema and pause the retirement command until the advertising release is restored.

Editorial decisions are limited to whether to move existing published sections and when to run storage cleanup. No new placement or billing decisions are required.

## Changed files

- Angular delivery and layout — `core/services/ads.service.ts`, `shared/components/ad-slot/ad-slot.component.{ts,html,scss}`, `shared/models/{cms,homepage}.interface.ts`, `pages/home/home.component.{ts,html}`, and `pages/browse/browse.component.html`, all under `src/app`.
- Angular CMS — `src/app/admin/admin.routes.ts`, `src/app/admin/pages/cms/admin-cms-ads.component.{ts,html,scss}`, `src/app/admin/services/admin-cms.service.ts`, and `src/assets/i18n/{en,rw}.json`.
- Angular and browser verification — the ad service, ad slot, homepage, CMS and homepage editor specs and `e2e/sponsored-banner.spec.ts`.
- Django — `apps/cms/{ad_delivery,admin,homepage,models,serializers,views}.py`, `apps/cms/migrations/0004_ad_banner_media.py`, `apps/cms/management/commands/cleanup_retired_ad_media.py` and its package markers, and `apps/cms/{tests,tests_ad_delivery,tests_homepage}.py` in `ikigembe_backend`.
