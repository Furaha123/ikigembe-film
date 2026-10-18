# Production experience demo

The objective is to demonstrate the complete viewer, actor, producer and administrator experience on the existing infrastructure. Unavailable providers should have explicit demo adapters while application rules, permissions, prices and access checks still run on the server.

This is a presentation plan, not confirmation that the hosted deployment is ready.

## Provider boundaries

| Service | Demo approach | Production acceptance |
|---|---|---|
| Render / Supabase | Use the existing API and database; rehearse on the same deployment before presenting. | Verify availability, capacity, backups and recovery against launch requirements. |
| R2 | Store actual sample posters, trailers and playable films; exercise real upload and playback. | Verify private media, CORS, range requests and signed playback from the deployed frontend. |
| DPO | Use server-controlled simulated checkout and the normal purchase completion path. No merchant credentials required. | Test merchant credentials, hosted checkout, callbacks, reconciliation and refunds with DPO. |
| Email | Capture verification and password-reset messages in an administrator-only preview; open the actual links. | Connect a sending provider and verify delivery with the sending domain. |
| DRM | Demonstrate purchase checks and playback restrictions using sample media. Explain that DRM integration is pending. | Integrate the selected provider, packaging and license server, then test supported browsers/devices. Signed URLs and HLS encryption alone are not DRM. |

Do not simulate successful access by bypassing authentication, purchasing or server authorization. Keep demo payments and reports visibly labelled; an email capture must not claim delivery.

## Local integration status — 2026-10-15, after backend pull

The adjacent backend is now at `10e85e8`, which includes demo implementation commit `7c88d60`. The earlier checkout mismatch is resolved:

- The frontend includes the demo banner, DPO demo checkout, advanced payment scenario controls and administrator email-outbox screens.
- Backend settings include `PAYMENT_DEMO_MODE`, `PAYMENT_GATEWAY=dpo` and the frontend return URL. Demo mode rejects configured PawaPay/DPO credentials.
- The backend now contains `seed_demo`, `make_demo_media` and `apps/payments/demo.py`, including all seven outcomes expected by the frontend.
- `EMAIL_DELIVERY=captured` is supported, and administrator list/detail email-outbox endpoints match the frontend service. Sensitive email previews are audit-logged.
- Simulated receipts/ledger entries, diagnostics and job endpoints are present.
- The local `.env` explicitly enables `PAYMENT_DEMO_MODE=True`; it does not explicitly select `PAYMENT_GATEWAY` or `EMAIL_DELIVERY`. Set `PAYMENT_GATEWAY=dpo` for the hosted-checkout demonstration and `EMAIL_DELIVERY=captured` for deterministic email capture. Keep provider payment credentials empty.
- Automated E2E setup deliberately uses fake media storage and aborts media requests. Passing it would not demonstrate actual film playback on R2.

This verification inspected source, routes and selected configuration entries only. Database migration state, runtime configuration, tests and hosted behavior have not been verified in this check. Historic test counts in `demo-readiness.md` are not fresh test results.

## Rehearsal and presentation

Prepare separate administrator, viewer, actor and producer browser sessions. Populate a released film with real sample playback, a coming-soon film, a producer submission awaiting review, a casting call and representative talent profiles. Use sample media you have permission to show.

1. Viewer: register, open the captured verification message, verify, sign in, browse/search, view a trailer and open a coming-soon title.
2. Purchase: demonstrate a decline with no access, then a successful simulated DPO redirect and return. Show the receipt and purchase history. Exercise duplicate confirmation once the backend supports it.
3. Playback: play actual media, seek, pause, resume and show unauthorized access being denied in a different account. Describe DRM as a pending production integration.
4. Actor: complete the profile, purchase membership, publish a talent video and apply to a casting call.
5. Producer: complete setup and agreement, submit a film, respond to review, inspect statistics, statements and wallet, then publish a paid casting call and review applicants.
6. Administrator: review a film, manage users/content, inspect payments, refund a demo purchase, check reports and audit records, and inspect captured emails and operational diagnostics when their API support is available.
7. Close with a visible list of pending provider integrations: live DPO, email delivery and DRM. Describe infrastructure readiness separately from demonstrated product behavior.

Before presenting, run every step on the deployed frontend/API pair. Confirm actual playback, successful and declined payments, verification/reset links, role restrictions and agreement between purchases and reports. Record failures as demo blockers rather than describing them as working.
