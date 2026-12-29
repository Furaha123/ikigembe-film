# IKIGEMBE — Demo Acceptance Checklist

**Date:** ****\_\_**** **Website:** ********\_\_\_\_******** **Checked by:** ****\_\_****

Use separate viewer, actor, producer and admin sessions. Mark each check **Pass / Fail / Blocked**.
Use test accounts, owned sample media and simulated payments only.

| Check             | What to do                                                                                              | Expected result                                                                                             | Status |
| ----------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------ |
| Preparation       | Deploy both updates, apply receipt migration `payments/0011`, open admin diagnostics.                   | Website/API respond; migration is applied; background jobs show recent successful runs.                     | ☐      |
| Public website    | Open Home, Films, a film detail page and legal/contact pages. Search and filter films.                  | Pages load; results match filters; posters, details and trailers display correctly.                         | ☐      |
| Viewer account    | Register, open verification email through the admin outbox, verify and sign in.                         | Verification works once; viewer reaches their account; protected admin/producer areas are denied.           | ☐     |
| Password recovery | Request a reset, open the captured link and set a new password.                                         | New password works; old password and reused reset link are rejected.                                        | ☐      |
| Coming soon       | Open an unreleased film.                                                                                | Release information and trailer appear; purchase/playback are unavailable.                                  | ☐      |
| Purchase          | Simulate a decline, then a successful payment for a released film.                                      | Decline grants no access; success grants access; history and receipt clearly say **SIMULATED**.             | ☐      |
| Actual playback   | Play the purchased R2 film, pause, seek, leave and resume. Try from an unpaid account.                  | Real video/audio play; seek/resume work; unpaid account is denied.                                          | ☐      |
| Actor             | Complete an actor profile, buy simulated membership, upload a talent video and apply to a casting call. | Video finishes processing and becomes available; submitted application appears in the actor’s list.         | ☐      |
| Producer          | Upgrade, complete onboarding, sign the agreement and submit a sample film.                              | Upload is locked until setup is complete; submitted film enters review and stays out of the public catalog. | ☐      |
| Casting           | Publish a call using simulated payment or a full plan; inspect an actor’s application.                  | Call appears to viewers; producer sees the application and can update its status.                           | ☐      |
| Admin             | Review the submitted film; schedule, publish and unpublish it. Inspect reports.                         | Film visibility follows the selected state; reports load and label simulated totals.                        | ☐      |
| Refund            | Refund a demo purchase with a reason, then retry playback as the buyer.                                 | Refund appears in history; refunded purchase no longer grants access.                                       | ☐      |

**Demo decision:** ☐ Ready ☐ Ready with disclosed limitations ☐ Not ready

**Issues / limitations:** ****************************\_\_****************************

**Presentation note:** Payments are simulated. Emails are captured for administrator inspection, not delivered.
Live settlement, email delivery and commercial DRM are outside this demo’s acceptance.
