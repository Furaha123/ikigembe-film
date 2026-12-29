# Authorization inventory and baseline

## Current behavior

Django mounts the API in `ikigembe_bn/urls.py`. All backend filenames below are relative to the sibling `ikigembe_backend` checkout. `apps/users/permissions.py` currently accepts role Admin, Django staff, or superuser for `IsAdminRole`. `CanCreateAdmin` currently requires active Django staff or superuser. `apps/users/authentication.py` loads the current user on each JWT request. `apps/users/views.py` uses `UserSerializer` for login and GET/PATCH `/api/auth/me/`. The serializer exposes role and staff status. The API schema is at `/api/schema/`.

Angular declares routes in `src/app/app.routes.ts`, `src/app/admin/admin.routes.ts`, and `src/app/producer/producer.routes.ts`. The admin shell uses `admin/guards/admin.guard.ts` and `admin/layout/admin-layout.component.*`. Session profile sync lives in `core/services/auth.service.ts`. `core/interceptors/auth.interceptor.ts` refreshes on 401 and handles the email-verification 403.

## Endpoint and route map

In the admin rows, `A` means `/api/admin/dashboard`. Path variables appear in braces.

| Angular route / action | Django endpoints | Source / intended gate |
| --- | --- | --- |
| `/admin/dashboard` | GET `A/overview/`, `A/transactions/` | `users/admin_urls.py`, `users/admin_views.py`. Overview mixes users, films and finances and stays full-admin. Transaction history uses finance read. |
| `/admin/users` | GET `A/users/` (including CSV), POST `A/users/create-admin/`, `A/users/{id}/suspend/`, `A/users/{id}/reset-password/`, DELETE `A/users/{id}/` | `users/admin_views.py`. Create and group assignment are distinct grants. Existing account mutations and unrestricted export stay full-admin. |
| `/admin/users` viewer details | GET `A/viewers/`, `A/viewers/{id}/`, `A/viewers/{id}/payments/` | `users/admin_views.py`. Contains viewer PII. Full-admin. |
| `/admin/payments` ledger | GET `A/payments/`, `A/payments/export/`, `A/payments/lookup/`, `A/payments/{id}/` | `payments/admin_views.py`, `users/admin_views.py`. Finance read. |
| `/admin/payments` mutations | POST `A/payments/{id}/recheck/`, `fee/`, `refunds/`, `resolve/`, `A/refunds/{id}/complete/`, `fail/` | Same views. Full-admin. |
| `/admin/withdrawals` | GET `A/withdrawals/`. POST `A/withdrawals/{id}/reject/`, `approve/`, `complete/` | `users/admin_views.py`. Finance read, review, approval, approval respectively. |
| `/admin/payouts` | GET `A/finance/payouts/`. POST `A/finance/payouts/send-all/`, `{id}/send/`, `{id}/mark-paid/`, `{id}/refresh/` | `finance/admin_urls.py`, `finance/views.py`. Finance read for the list, approval for mutations. |
| `/admin/finance` | GET `A/finance/periods/`, `periods/{id}/`, `periods/{id}/allocations.csv`, `statements/`, `fee-rules/`. POST `periods/`, `periods/{id}/close/`, `fee-rules/` under the same prefix. | `finance/views.py`. Finance read for GET. Full-admin for mutations. |
| `/admin/reports/monthly` | GET `A/finance/reports/`, `reports/{id}/`, `reports/{id}/report.csv`, `reports/{id}/report.pdf`. POST `A/finance/reports/`. | `finance/views.py`. Finance read for GET. Full-admin for generation. |
| `/admin/reports` | GET `A/reports/{revenue-trend,top-movies,user-growth,paying-users,withdrawal-summary,withdrawal-performance,genre-revenue,hls-health}/`, `/api/analytics/events/summary/` | Mixed report page and PII. Full-admin. |
| `/admin/contracts` | GET `A/contracts/`, `A/contracts/{id}/identity-document/`. POST `A/contracts/{id}/terminate/` | `users/admin_views.py`. Full-admin. Also check the admin branch of GET `/api/contracts/{id}/` in `contracts/views.py`. |
| `/admin/movies`, editor and moderation | GET `A/films/submissions/`, `A/movies/pending/`, `A/movies/{id}/hls-status/` and `revenue-shares/`. POST `A/movies/{id}/{approve,reject,request-changes,schedule,publish,unpublish,hls-force-ready,revenue-shares,subtitles}/`. PATCH/DELETE `A/movies/{id}/subtitles/{subtitle_id}/`. DELETE `A/films/{id}/remove/`. Editor uses POST `/api/movies/create/`, PATCH `/api/movies/{id}/update/`, DELETE `/api/movies/{id}/delete/`. | `users/admin_urls.py`, `movies/{views,admin_lifecycle}.py`. Full-admin on the admin branches. |
| Other admin surfaces | `A/film-requests/` and `{id}/{approve,reject}/`, `A/transcodes/` and `{id}/retry/`, `A/genres/` and `{id}/`, `A/platform-settings/`, `A/audit-logs/`, `A/watermark-lookup/`, `A/diagnostics/`, `A/jobs/` and `{name}/run/`, `A/usage/` and `{settings,refresh}/`, `A/email-outbox/` and `{id}/`, `A/cms/{pages,ads,homepage}/` and their detail/draft/publish operations. | `users/admin_urls.py`, `ops/admin_urls.py`, `cms/admin_urls.py`. Full-admin. |
| `/admin/producers` | `A/producers/`, `create/`, `{id}/`, `{id}/{movies,documents,suspend,reactivate,report}/`, `{id}/movies/{movie_id}/purchases/` | `users/admin_urls.py`. Full-admin. |
| `/admin/marketplace`, `/admin/marketplace/members`, `/admin/marketplace-settings`, `/admin/abuse-reports` | `/api/marketplace/admin/actor-videos/`, `casting-calls/`, their `{id}/remove/` operations, `members/`, `members/export/`, `settings/`. `A/abuse-reports/` and `{id}/resolve/`. | `marketplace/urls.py`, `abuse/admin_urls.py`. Full-admin. |
| `/producer/dashboard`, `/producer/settings` | `/api/producer/dashboard/{stats,movies,analytics,wallet,transactions}/`, `/api/producer/onboarding/`, `/api/auth/me/` | `movies/{producer_urls,producer_base_urls,producer_views}.py`. Active producer with owned data. |
| `/producer/contracts` and signing | GET `/api/contracts/`, `{id}/`, `status/`, `agreement/`. POST `/api/contracts/sign/`. | `contracts/{urls,views}.py`. Producer contract ownership and lifecycle. |
| `/producer/casting`, `/producer/applications` | `/api/marketplace/casting-calls/`, `mine/`, `{id}/`, `{id}/{poster,purchase,submit,close,applications}/`, `/api/marketplace/applications/{id}/` | `marketplace/{urls,views}.py`. Ready producer, ownership and existing transitions. |
| `/browse`, `/films`, `/producers`, `/actors-casting` | `/api/movies/{catalog,discover,genres,producers}/`, producer detail and `/api/marketplace/casting-calls/` | `movies/urls.py`, `marketplace/urls.py`. Angular guards `/browse` for viewers. Public discovery uses visibility rules. |
| `/actor/profile`, `/actor/talent/new` | `/api/marketplace/profile/` and `/api/marketplace/actor-videos/`, `{id}/`, and `{id}/upload/{initiate,sign-part,complete,abort}/` | `marketplace/{urls,views}.py`, Angular marketplace guard. Active viewer with actor ownership and workflow checks. |

## Proposed permission matrix

| Capability | Finance Reviewer | Payout Approver | Admin Manager | Full Admin |
| --- | --- | --- | --- | --- |
| View finance and permitted exports | Yes | Yes | | Yes |
| Review withdrawals (reject) | Yes | | | Yes |
| Approve/complete withdrawals and execute payouts | | Yes | | Yes |
| Create an unprivileged Admin and manage approved group grants | | | Yes | Existing staff/superuser capability |
| Other administration | | | | Yes |

Finance permissions are additive across Django groups and direct grants. New delegated accounts start without grants. Finance access requires an active, verified account and a matching permission. The API resolves current permissions on each request, so group removal takes effect after commit without a new sign-in.

## Pre-change tests

- Django `manage.py test apps.users.tests_admin apps.users.test_user_management apps.users.tests_security apps.users.tests_producer_setup apps.finance apps.payments apps.contracts apps.marketplace.test_dashboard_workflows --noinput` passed all 272 tests.
- Angular `npx ng test --watch=false --browsers=ChromeHeadless` ran 788 tests, with 787 passing and one failing. The failing MarketplaceNavComponent test expects no admin tabs, while the fixture renders /casting.

## Deployment and rollback

1. Deploy Django migration `users.0046_admin_authorization` before serving the new authorization code. It gives the Full Admin group to existing Admin-role and staff accounts. It records which accounts have been evaluated so rerunning the backfill cannot grant legacy access to a new or revoked account. If a reserved group already exists with unrelated permissions, resolve the conflict before applying the migration.
2. Deploy the updated API and then Angular. GET `/api/auth/me/` and the login response expose the active application capabilities as `users.<codename>` strings, plus Django group names. JWT requests resolve the current user and permissions in Django.
3. Finance flags default to true. Explicit false pauses the corresponding capability for every application admin, including Full Admin, superusers, and direct grants. Invalid boolean values fail startup. Group assignments remain saved. `ADMIN_DELEGATION_ENABLED` still defaults to false.

   | Flag | Delegated API access |
   | --- | --- |
   | `ADMIN_FINANCE_READ_ENABLED` | Finance Reviewer and Payout Approver can read finance data and configured exports. |
   | `ADMIN_WITHDRAWAL_REVIEW_ENABLED` | Finance Reviewer can reject a withdrawal in an eligible state. |
   | `ADMIN_WITHDRAWAL_APPROVAL_ENABLED` | Payout Approver can approve and complete withdrawals and run payout mutations. |
   | `ADMIN_DELEGATION_ENABLED` | Enables Admin Managers to create an unprivileged Admin and grant or revoke Finance Reviewer. Full Admin staff and superusers can use account lookup and manage Finance Reviewer and Payout Approver grants regardless of this flag. |

4. Use `/admin/access` for delegated account creation and explicit group assignment. For an existing account, enter the Admin account ID. GET `A/users/delegation/` returns grantable groups. GET and PUT `A/users/{id}/authorization/` read and replace group assignments within the actor's authority. Reserved groups, direct permissions, staff accounts, and self-grants are outside this API. Provision Admin Manager or Full Admin through trusted Django operations.
5. Before rollout, review existing assignments, payout approvers, explicit environment values, pending payouts, and report recipients. Keep applicable flags consistent across web and workers. To pause a capability, set its flag to false and restart those services. Restore the previous setting to resume. `ADMIN_FINANCE_READ_ENABLED` controls reads and report-recipient eligibility. Review and approval have independent overrides. To pause all finance access and operator actions, disable all three. Already initiated payouts continue provider reconciliation. A pause does not cancel pending records or reverse a provider submission.

Authorization audit events are stored in `users_adminaccessaudit` with immutable account IDs, grant snapshots, a timestamp and request context. PostgreSQL enforces append-only writes with a trigger. SQLite development and test environments enforce append-only writes through the model API. The finance reports for revenue trend, top movies, genre revenue and withdrawal statistics use finance-read permissions. The mixed reports page and reports containing user or operational data remain full-admin.

Finance pauses apply to admin capabilities. Automated report generation may still create snapshots. Report delivery rechecks recipient access in the outbox. Provider reconciliation continues for submitted payouts. Producer-initiated automatic withdrawals follow the producer wallet workflow and require a separate operational decision if a system-wide transfer stop is needed.

## Implementation verification

- Django full suite passed all 831 tests, including legacy migration replay, non-superuser role checks, permitted withdrawal transitions, denied alternate actions, immutable audit writes, and JWT revocation and rollback.
- Angular development build and TypeScript checks passed. Angular unit tests finished with 788 passing and the same MarketplaceNavComponent failure as the baseline.
- Five Playwright tests passed across signed-out and viewer access, staff admin account creation, and producer onboarding and contract signing.
- The generated OpenAPI document contains the new delegation routes and user permission fields.
