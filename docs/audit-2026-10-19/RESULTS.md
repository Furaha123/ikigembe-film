# Execution record

Historical audit baseline. Current repairs are documented in [the remediation record](../audit-fixes-2026-10-19.md).
The `probes.py` entry point now runs acceptance regressions instead of asserting the old adverse behaviours.

Audit date: 2026-10-19, Africa/Kigali. Results belong to the current working trees, not just their base commits. No assertion of hosted deployment parity.

| Command / environment | Final result |
|---|---|
| Backend `.venv/Scripts/python.exe manage.py test --noinput -v 0`, backend working directory | Exit 0; 757 tests, 34.803 seconds, OK |
| `npx ng build` | Exit 0; 28.485 seconds; initial raw 448.35 kB / estimated transfer 129.51 kB, plus lazy chunks |
| `npm run lint` | One error: monthly-reports HTML line 48, interactive-supports-focus |
| `npm run i18n:check` | Key parity/static-key validation passes; 3,223 keys, 1,034 differ between languages, 2,189 identical values reported pending |
| `npm run e2e:typecheck` | Exit 0 |
| `npm run test:scripts` | Exit 0; 4 passed |
| `npm run e2e` | Exit 0; 12 passed, 2.5 minutes; `test-results/.last-run.json` reports passed and no failedTests |
| Django makemigrations check/dry-run with test-mode settings | Exit 0; No changes detected |
| `git diff --check` | Exit 0; unrelated existing line-ending warning, no whitespace error |
| Audit probes, final run | Exit 0; 5 reproduction tests, 0.252 seconds |

## Frontend full-unit-suite failure persists outside the sandbox

First run, `npx ng test --watch=false --browsers=ChromeHeadless`: exit 1, 118/716 executed before the browser disconnected. Chart.js afterAll error:

```text
TypeError: Cannot read properties of null (reading 'ownerDocument')
getComputedStyle → getMaximumSize → DomPlatform.getMaximumSize
→ Chart._resize → detached → Chart.bindResponsiveEvents
→ Chart.bindEvents → Chart._checkEventBindings → Chart.update
```

Focused revenue-trend run initially encountered sandbox Chrome GPU/startup restrictions. Rerun outside the sandbox completed: 2/2 SUCCESS, exit 0. This did not establish which component originated the full-suite error.

Full-suite rerun **outside the sandbox** also exited 1. It reached **452/716**, recorded **1 failed** and the same Chart.js afterAll error, then disconnected after 30 seconds. Thus the full-unit acceptance gate is reproducibly not green and cannot be dismissed as only a Chrome sandbox-launch issue. The specific earlier failed assertion was not retained in the bounded console excerpt; its test name/cause is unverified. Do not infer 264 failed tests from the unexecuted remainder.

No application code was changed to suppress the failure. Two failed full runs plus a passing focused subset are sufficient to record an unresolved suite/lifecycle issue; further reruns without a new hypothesis would add little.

## Browser journeys executed

The suite ran all 12 tests from access, casting-call, demo-journey, film-publication, film-purchase, producer-setup and refund specs. These drive real Angular forms and a real Django local API. Not every subsequent assertion is a browser click: the specs also use API requests to inspect authorization, history and receipts.

The backend startup script explicitly overrides hosted database/payment/storage credentials: SQLite fixtures only; simulated payments; fake R2 endpoint on closed loopback port; email capture. No provider is contacted with real credentials. The script deletes/recreates only dedicated local e2e.sqlite3 and e2e-media fixtures as authorized, not the shared Supabase database.

Observed HLS proxy 502 against the fake storage endpoint is expected from this isolation. **A browser test named “plays it” passing does not prove a video frame decoded.** The suite verifies the stream authorization path; actual R2 media, range/CORS behaviour, codecs, HLS encryption, quality switching and subtitle synchronization require a real owned sample and separate checks.

## Reproduction probe results

Run from frontend workspace:

```powershell
../ikigembe_backend/.venv/Scripts/python.exe docs/audit-2026-10-19/probes.py ../ikigembe_backend
```

The script forces Django test mode before setup and uses the test runner's isolated database. It does not open the developer or hosted database. These assertions intentionally confirm failures, rather than expecting desired application behaviour:

```text
AUDIT completed_demo_entitlement_with_demo_off True
AUDIT delete_user_with_ledger HTTP 500
AUDIT demo_off_single_view_authorized_gateway demo
AUDIT receipt_rows_after_failed_creation_and_repeat_settlement 0
AUDIT same_rotated_refresh_response_statuses [200, 200, 200, 200, 200]
AUDIT rotation_marker_cache_set_calls 5
```

The receipt fault was injected intentionally; the logged audit-failure exception is expected. Demo/live transition probes use completed simulated purchases; they do not show that Pending demos can settle after demo mode is disabled. Existing tests confirm that Pending case fails closed.

No secret, reset/verification token, signed media URL or real personal data is included in this record. Generated browser traces/screenshots may contain isolated test-session data and should not be used as public demo assets.
