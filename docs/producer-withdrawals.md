# Producer withdrawals

Producers can withdraw any whole RWF amount from 1 up to their available wallet balance to their saved Rwanda MTN or Airtel Mobile Money account. The API submits the transfer without admin approval. Bank transfers still use the existing finance workflow because an automatic bank payout provider is not connected.

The wallet calls `POST /api/producer/dashboard/withdrawals/` with `amount` and a UUID `request_id`. The destination comes from the authenticated producer's saved payout account. Retrying the same identifier and amount returns the existing withdrawal; it never submits a second transfer.

The API locks the producer row, checks the balance and creates a Processing reservation before contacting PawaPay. A submission response never marks funds as delivered. Provider-confirmed completion or failure is applied by the existing payout callback and `reconcile_payments` command. An uncertain network result keeps the reservation until reconciliation; do not manually release such a reservation without checking the provider's record.

Monthly payouts remain available for existing records. Their send and manual settlement paths share the producer lock and check available funds, preventing payment of earnings that have already been withdrawn or reserved. A monthly payout exceeding the remaining balance is refused and requires finance reconciliation.

## Live configuration

- Deploy the frontend and backend changes together.
- Configure `PAWAPAY_API_KEY` and `PAWAPAY_BASE_URL` for a funded merchant account with payouts enabled. The default URL is a sandbox URL; production requires the live endpoint.
- Keep the existing payout callback and scheduled `manage.py reconcile_payments` running so Processing withdrawals settle even when callbacks are delayed.
- `PAYMENT_DEMO_MODE=True` simulates transfers without contacting PawaPay. Demo withdrawal identifiers start with `demo-` and cannot be settled against a live provider. Demo transfers settle through reconciliation after `PAYMENT_DEMO_DELAY_SECONDS`; numbers ending in 0000 fail.

No live transfer was made during implementation. Tests mock provider responses and verify balance reservations, retries, failures, demo isolation, and monthly payout overlap.

## Dashboard and review UI

The producer dashboard displays the exact available RWF balance. Withdraw Funds opens the wallet with a confirmation dialog showing the saved destination and amount. The native modal traps focus, supports Escape and returns focus on close; closing is disabled while submitting. Amount and destination changes remain subject to server validation.

The admin payout screen separates Scheduled Batch Payouts from On-Demand Withdrawals. Pending requests retain confirmed approve/reject actions, while automatic Processing withdrawals cannot be approved, rejected or sent again from the UI. Completed transfers display as Disbursed. Both producer and admin withdrawal histories provide refresh and pagination controls; status filters apply to the current page.

The visual treatment uses a shared Sass mixin matching the requested Tailwind card values (`#18181b`, `#27272a`, 16px radius, 24px padding), with `#c3a250` primary actions and `#ab893c` hover states. This repository uses component SCSS rather than a Tailwind utility pipeline.
