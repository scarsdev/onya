# ONYA invited-pilot build plan

Updated 2 October 2026. Target: a small invited pilot next week, not a public App Store launch.

## Scope

The pilot centres on two jobs: **Send something** and **Earn by delivering it**. Preserve the approved visual direction and existing business/onboarding functionality. Do not expand the homepage into an operations dashboard.

Letterbox distribution is a separate planning preview. Its runner flow, address/letterbox data, pricing and paid publication are deferred. The reference screenshots still needed are the runner's accept → collect → walk → proof screens, not the campaign-owner screens already supplied. They do not block the core Send/Earn pilot.

## Completed in this build pass

- Account-backed campaign drafts and plans in Supabase, replacing device-only saves.
- Owner-only reads; validated authenticated writes through an RPC. Client ownership fields and payment/publication flags are discarded.
- Explicit import of readable device drafts. Original local copies remain untouched; imports cannot replace newer server plans.
- Version checks, safe repeated saves, and a save-as-copy recovery action for conflicting edits.
- Cross-account session protection, invalid-date and map-coordinate validation, refresh/retry states and a bounded save request.
- Pilot/release builds cannot enable developer demo logins through an environment flag or the native developer link. Local development retains its existing opt-out setting.
- Development demo credentials are excluded from production code paths; a scan of the exported release web JavaScript confirmed neither demo password is present.
- `pnpm check:pilot` inspects native pilot configuration without printing credentials. It rejects demo auto-login, a local backend, simulated payments, missing push configuration and server keys placed in public variables.

These changes are implemented and migrated **locally**. They are not deployed to a hosted pilot backend or installed on a physical phone.

## Next-week critical path

| Order | Work | Completion evidence |
| --- | --- | --- |
| 1 | Prepare an isolated hosted pilot backend and ONYA Expo project. Configure Auth redirects, SMTP/SMS, invite-only signup, storage and Edge Function secrets. | A newly invited sender and courier can sign in from their own phones; an uninvited address cannot register. |
| 2 | Build the native pilot app against that backend. Keep demo access off and register actual push credentials. | Installable build plus push received while the app is foregrounded, backgrounded and closed. |
| 3 | Run the complete Send/Earn acceptance matrix below; fix reproducible failures. | Two real phones complete the workflow, with admin and server records matching each transition. |
| 4 | Verify payment mode, webhooks, failed payments, refunds and payout accounting. | Test-mode acceptance first. A paid pilot requires a separately verified live-mode implementation and explicit activation. |
| 5 | Add/verify operational error monitoring, support ownership, data/privacy handling and recovery procedures. | Actionable errors reach the operator; a participant can get help, stop location sharing and request account/data handling. |
| 6 | Invite a small cohort in waves, inspect failures, then freeze a pilot build. | No unresolved critical defects and an agreed rollback/pause procedure. |

This is the implementation order, not a guarantee that credentials, signing, device access or external review will be ready by a particular day. Do not let the deferred letterbox runner feature delay the core pilot.

## Important payment boundary

The existing Stripe integration and database payout/dispute routines deliberately reject live mode. Changing only a secret key is not sufficient and is not safe. Checkout, Connect account onboarding, webhook event validation, payout transfers, refunds, subscriptions and payment records need a coordinated test/live-mode review before real money can be enabled.

The current local database checkout and payout regression checks pass; they make **no Stripe network requests** and are not live-payment acceptance. No real charges or transfers were made in this pass. Stripe's [go-live checklist](https://docs.stripe.com/get-started/checklist/go-live) is the external release reference.

## Native pilot configuration

Use a separate ignored environment file rather than overwriting the developer preview. No credentials belong in this document or Git.

```dotenv
EXPO_PUBLIC_APP_STAGE=pilot
EXPO_PUBLIC_ENABLE_DEMO_ACCESS=false
EXPO_PUBLIC_AUTO_SIGN_IN_DEMO=
EXPO_PUBLIC_SUPABASE_URL=<pilot HTTPS backend>
EXPO_PUBLIC_SUPABASE_ANON_KEY=<publishable or anon key only>
EXPO_PUBLIC_AUTH_REDIRECT_URL=onya://auth/callback
EXPO_PUBLIC_PUSH_ADAPTER=expo
EXPO_PUBLIC_EAS_PROJECT_ID=<ONYA project UUID>
EXPO_PUBLIC_PAYMENT_PROVIDER=stripe
```

```sh
pnpm check
pnpm check:pilot --env-file apps/mobile/.env.pilot
```

The preflight validates configuration shape, not network reachability, server setup, key validity or access policy. Invite-only access must be enforced by Supabase Auth; a private app link and hidden signup controls are not sufficient. Do not seed public demo accounts into the pilot backend.

The current developer configuration intentionally fails seven preflight checks. It has not been changed to point at an unverified hosted backend.

## Send/Earn acceptance matrix

- [ ] Fresh invited sender and courier onboarding, sign-out, magic-link return, expired-link recovery and denied permissions.
- [ ] Create a pickup with item details, size/vehicle needs, fragile/temperature controls, address search, timing and photos.
- [ ] Publish and find the job from the other account; unassigned users cannot view protected addresses/contact/proof.
- [ ] Offer, accept, payment success/failure/abandonment, duplicate webhooks and assignment creation exactly once.
- [ ] Courier pickup PIN/QR, camera/photo permissions and proof upload.
- [ ] In-transit tracking while the phone is locked, stale-location display, offline queue recovery and explicit tracking stop.
- [ ] Delivery proof, completion, receipt, review and correct spend/earnings/pickup/delivery/distance totals.
- [ ] Cancellation, dispute/refund, reassignment, carrier verification and operator support.
- [ ] Push notification opens the correct authorised job after a cold start.
- [ ] Narrow phone layouts, large text, screen-reader labels, loading/empty/error states and reconnect behaviour.

## Evidence from this pass

- `pnpm check`: lint, TypeScript, 25 shared unit tests and 6 preflight tests pass. The two existing integration tests remain skipped without their explicit test environment; do not count those as passed.
- Local SQL regression checks cover campaign ownership, direct-write denial, invalid fields/coordinates/dates, idempotent retries, legacy import protection and stale versions.
- Existing local Stripe checkout and payout SQL tests pass and roll back their changes.
- The older earned-badge test assumed exactly 25 deliveries, but the demo courier now has 26 and correctly remains eligible. The test now checks the actual 25-or-more rule and refreshes fixture recency only inside its rolled-back transaction; app badge rules are unchanged.
- Local account-progress privacy checks pass. The web export builds successfully; this is not a native install.
- Browser: account save and reload, second-tab visibility, stale-edit recovery and safe copy, map boundary → collection → review → saved plan at phone width, and impossible-date rejection.
- Two clearly labelled QA campaign plans remain in the local demo account for inspection. They are not published jobs.
- Screenshots: `artifacts/pilot-foundations-2026-10-02/`.

### Conflict-response regression

Browser testing found that using database SQLSTATE `40001` for a human edit conflict could leave the API retrying until a generic error. Migration `202610020058` changes this to the explicit application response `PT409`; the SQL regression test enforces that code and the browser now shows recovery immediately. Supabase documents [why a custom 40001 can trigger retries](https://supabase.com/docs/guides/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b); PostgREST documents [custom HTTP error responses](https://docs.postgrest.org/en/stable/references/errors.html#raise-errors-with-http-status-codes).

## Deliberately not represented as finished

Hosted deployment, external credentials/signing, real-money mode, physical-device push/background-GPS acceptance, runner job execution, letterbox counts and letterbox prices. Public-store submission and public-launch compliance are a later release gate.
