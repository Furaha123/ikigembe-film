# Playwright validation — 30 October 2026

Chromium tests ran against the isolated Angular/Django E2E stack, using a fresh SQLite database, seeded accounts, simulated payments, local uploads, and in-memory email.

## Final results

- Complete suite: **20 passed, 0 failed in one run** (3.7 minutes, including startup).
- Command: `npm run e2e`.
- Desktop and mobile layout checks passed at 1440px and 390px.
- Producer setup confirmed upload access after signing, without admin approval.
- Playwright TypeScript checks and Git whitespace checks passed.

## Fixes verified by the final full run

- Public casting posters now use local storage and a public route in the DEBUG-only E2E configuration. Private identity documents remain outside that route. Tests verify that the saved image renders after entering review.
- Populated billing history exposed document overflow: an absolutely positioned, visually hidden receipt-column label escaped its table. Giving the table wrapper a containing block fixed it. Both layout tests now explicitly wait for populated business-payment history and attach layout measurements, so the regression is tested independently of suite order.

Earlier runs reported two casting-storage failures, followed by two populated-billing layout failures after casting could create real test payments. These are resolved in the final 20-test run.

## Covered journeys

| Area | Coverage |
|---|---|
| Access control | Signed-out redirects; viewers denied admin/producer UI and API access |
| Producer setup | Profile completion, identity document, agreement consent, then upload access **without admin approval** |
| Casting | Poster upload/rendering; paid publication; publication included in the Full plan |
| Casting management | Applicant locations and public/admin producer filters at desktop and mobile widths |
| Purchases | Coming-soon purchase restrictions; released-film demo purchase, playback authorization, receipt |
| Film administration | Publication filtering, missing-poster rejection, scheduling, publishing, unpublishing |
| Finance | Demo refund with reason; withdrawal search and contract action alignment |
| Registration | New viewer verification through the test outbox and demo purchase |
| Producer layouts | Billing widths and scrolling; dashboard layout at 1440px and 390px |

## Artifacts

- [Successful full-run log](../test-results/playwright-full-suite.log)
- [HTML report for all 20 scenarios](../playwright-report/index.html)

Run `npm run e2e` for another complete run, or `npm run e2e:report` to inspect the latest HTML report. Reports now save automatically without opening a browser.

## Scope limits

This validates local application journeys, not live payment-provider callbacks, real R2 video uploads/transcoding, actual HLS media delivery, or email delivery. Some presentation tests use controlled API responses; backend permission and filtering tests are separate.
