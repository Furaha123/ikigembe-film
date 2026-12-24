# Admin finance and reporting rollout

## Deploy

1. Deploy the Django changes and apply finance migration `0007_report_mail_no_recipients`. Its two nullable fields track scheduled email requests and the last no-recipient outcome. Existing report versions and finance records need no data migration.
2. Deploy the Angular admin. Its compact Marketplace requests opt in with `page_size=6`. The payments ledger already accepts `page_size=5`. Existing Marketplace requests retain their default page sizes.
3. Keep the existing authenticated ops tick on deployments without workers. The tick now runs the same scheduled monthly report command as the existing Render cron, using the job registry. The report remains eligible at 06:00 Kigali time on the second day of the following month. Finance period closing follows the existing, separately configured payout day.
4. Configure and verify recipients in Monthly Reports using authorized finance accounts, or use the existing fallback configuration before the recipient list is saved. Keep the existing delivery and tracking configuration. Provider acceptance and delivery confirmation are separate states.

## Historical report email

Use the report's version and email history together. Historical candidates are finalized versions with no related outbox rows, including periods with `mail_queued_at` set despite an empty sender list. Ordinary drafts, regenerated versions and historical gaps can also lack email rows. That alone does not establish that a version was intended to be sent.

An authorized operator can identify candidates with a read-only Django query.

```python
from django.db.models import CharField, Exists, OuterRef, Subquery
from django.db.models.functions import Cast
from apps.finance.models import MonthlyReport, MonthlyReportPeriod
from apps.users.models import EmailOutbox

outbox = EmailOutbox.objects.filter(related_type='monthly_report')

periods = MonthlyReportPeriod.objects.filter(pk=OuterRef('month'))
candidates = (
    MonthlyReport.objects.filter(finalized=True)
    .annotate(report_key=Cast('pk', CharField()))
    .annotate(queued_at=Subquery(periods.values('mail_queued_at')[:1]))
    .filter(~Exists(outbox.filter(related_id=OuterRef('report_key'))))
    .order_by('month')
    .values_list('id', 'month', 'version', 'queued_at')
)
```

Review the intended version, operational mail records and authorized recipients before using **Resend** on that version in Monthly Reports. Leave queued rows to the existing retry process and check delivery evidence before repeating an accepted send. New scheduled send requests with no recipients recover automatically after recipient configuration is corrected. Existing historical versions receive no new scheduled send merely from deploying the patch.

## Withdrawal and settlement terminology

`/admin/payouts` is the on-demand withdrawal queue. The previous `/admin/payouts?period=YYYY-MM` link opened this same queue and ignored the period query parameter. The monthly settlement endpoint is `/api/admin/dashboard/finance/payouts/?period=YYYY-MM` and serves `ProducerPayout` records. Revenue Periods shows the selected period's producer statements and settlement status. A dedicated monthly settlement screen and any payment initiation controls require a product owner decision.

Approved and Rejected legacy withdrawals remain visible under **All** and through the existing search and API status filters. Existing approval and completion permission checks apply.

## Financial reconciliation follow-up

**High priority.** A RWF 1,000 film purchase with a RWF 200 confirmed partial refund books RWF 800. At the standard 70% producer split and with zero tax in the regression fixture, the preview allocates RWF 560 to the producer. The current wallet still calculates RWF 700 before reservations. A requested RWF 100 refund in the same fixture has no effect on entitlement. See `DashboardLedgerTests.test_refund_entitlement_fixture_exposes_legacy_wallet_overstatement`.

Affected entry points include `get_producer_wallet` in `apps/payments/serializers.py`, the producer wallet and withdrawal endpoints in `apps/movies/producer_views.py`, withdrawal amount validation in `apps/payments/withdrawals.py`, and the separate wallet estimate in `AdminWithdrawalsListView`. Producer sale dashboards also have legacy gross-based metrics. The withdrawal list estimate and wallet have different reservation inputs, so replacing one from the other could change eligibility.

Reconcile by producer and booking period using confirmed payment and refund facts and ledger reversal entries, preserving the original sale's contractual split. Use finalized allocations and statements for closed periods, including recorded offsets and carried balances. Compute provisional entitlement for open periods from booked movements with existing whole-RWF allocation rules. Compare this entitlement with completed withdrawals, paid monthly payouts, in-flight commitments, and previously applied withdrawal offsets. Keep unavailable information separate from zero. Review negative differences and cash already sent before any change to locked validation or adjustment entries. Any approved correction belongs in an open period with an audit trail.

The legacy dashboard `total_paid_to_producers` includes Approved and Completed withdrawals and paid monthly payouts. The current Angular dashboard uses the separate completion-based finance metric. The mobile source search found no direct reference to the legacy field. External API consumers and semantics are unverified, so the field remains a compatibility metric. The monthly preparation code also includes Approved and Processing in its existing withdrawal offsets. That is a separate business rule requiring finance owner review. Any decision on cash reporting must distinguish approvals and in-flight transfers from actual disbursement.

## Reporting example

For the fixture above, Revenue Trend shows RWF 800 net film sales before fees, RWF 560 producer film share, RWF 240 platform film share before tax and fees, and one film purchase. An unrelated RWF 100 membership payment is outside its scope. Monthly Reports includes eligible all-business revenue. Film results come from booked ledger buckets. Full real-only closed months use finalized film allocations when they reconcile to the ledger. Partial, open and nonmatching periods use contractual splits of the scoped ledger activity. Partner shares have their own column and are included in the export. Film purchase counts are booked purchase events, including purchases later refunded.

## File inventory

### Angular repository

- `src/app/admin/models/admin.interface.ts`
- `src/app/admin/pages/contracts/admin-contracts.component.html`
- `src/app/admin/pages/contracts/admin-contracts.component.spec.ts`
- `src/app/admin/pages/contracts/admin-contracts.component.ts`
- `src/app/admin/pages/dashboard/admin-dashboard.component.html`
- `src/app/admin/pages/finance/admin-finance.component.html`
- `src/app/admin/pages/finance/admin-finance.component.ts`
- `src/app/admin/pages/marketplace-members/admin-marketplace-members.component.html`
- `src/app/admin/pages/marketplace-members/admin-marketplace-members.component.spec.ts`
- `src/app/admin/pages/marketplace-members/admin-marketplace-members.component.ts`
- `src/app/admin/pages/marketplace/admin-marketplace.component.html`
- `src/app/admin/pages/marketplace/admin-marketplace.component.scss`
- `src/app/admin/pages/marketplace/admin-marketplace.component.spec.ts`
- `src/app/admin/pages/marketplace/admin-marketplace.component.ts`
- `src/app/admin/pages/monthly-reports/admin-monthly-reports.component.html`
- `src/app/admin/pages/payments/admin-payments.component.html`
- `src/app/admin/pages/payments/admin-payments.component.spec.ts`
- `src/app/admin/pages/payments/admin-payments.component.ts`
- `src/app/admin/pages/platform-settings/admin-platform-settings.component.html`
- `src/app/admin/pages/reports/admin-reports.component.ts`
- `src/app/admin/pages/reports/revenue-trend/revenue-trend.component.html`
- `src/app/admin/pages/reports/revenue-trend/revenue-trend.component.spec.ts`
- `src/app/admin/pages/reports/revenue-trend/revenue-trend.component.ts`
- `src/app/admin/pages/withdrawals/admin-withdrawals.component.html`
- `src/app/admin/pages/withdrawals/admin-withdrawals.component.scss`
- `src/app/admin/pages/withdrawals/admin-withdrawals.component.spec.ts`
- `src/app/admin/pages/withdrawals/admin-withdrawals.component.ts`
- `src/app/admin/services/admin-finance.service.ts`
- `src/app/admin/services/admin-marketplace.service.spec.ts`
- `src/app/admin/services/admin-marketplace.service.ts`
- `src/app/admin/shared/components/admin-page-numbers.ts`
- `src/app/admin/shared/components/admin-server-pager.component.ts`
- `src/app/admin/shared/components/admin-table/admin-table.component.ts`
- `src/app/shared/utils/local-date.ts`
- `src/assets/i18n/en.json`
- `src/assets/i18n/rw.json`

### Django repository

- `apps/contracts/serializers.py`
- `apps/contracts/tests_termination.py`
- `apps/finance/dashboard.py`
- `apps/finance/migrations/0007_report_mail_no_recipients.py`
- `apps/finance/models.py`
- `apps/finance/payouts.py`
- `apps/finance/report_mail.py`
- `apps/finance/reports.py`
- `apps/finance/tests.py`
- `apps/finance/tests_dashboard.py`
- `apps/finance/views.py`
- `apps/marketplace/members.py`
- `apps/marketplace/test_dashboard_workflows.py`
- `apps/marketplace/views.py`
- `apps/ops/jobs.py`
- `apps/payments/tests_refunds.py`
- `apps/users/admin_views.py`
- `render.yaml`

## Local verification

- Angular production build passed. The existing producer wallet stylesheet remains 2.57 kB above its warning budget.
- All 213 Angular admin tests passed in headless Chrome. The translation key check passed.
- Django targeted run completed 473 tests with three skips. It included the finance, marketplace, contracts, ops, refund, withdrawal, admin authorization and playback security suites.
- The isolated PostgreSQL run passed 38 tests, including report finalization concurrency, marketplace concurrency, withdrawals, refunds and delegated authorization.
- The broader payments and movies run encountered 82 failures or errors also seen by name on the unmodified backend revision. Checkout and device-policy fixtures reported release or access failures. The targeted playback security suites passed.
- The subscriptions profile measured five SQL queries and 8.1 ms for one warm SQLite request with 12 matching members. No extra subscriptions query optimization was added.
- The moderation startup path went from seven listing requests to one listing request with a status aggregate.
- No live deployment, production financial records or provider delivery were verified.
