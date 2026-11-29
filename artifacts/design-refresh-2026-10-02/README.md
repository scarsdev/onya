# ONYA design refresh — 2 October 2026

Implemented in the local ONYA preview at http://127.0.0.1:8084.

## Updated surfaces

- Earn home and onboarding: original ONYA-style illustration with dollar coins and banknotes; the approved Send artwork is unchanged.
- Pickup and item forms: illustrated headers, named progress steps, soft inset fields, searchable region/town sheets, and automatic postcode selection. Existing validation and back/forward form state are preserved.
- Activity: illustrated delivery cards, route progress, clear next actions, active/history tabs, and completed-handoff celebrations. Delivery links and offer withdrawal remain available.
- Account, for both Send and Earn: earnings, spending, verified pickups, completed deliveries, sent jobs, estimated route kilometres, points, levels, and milestone badges. Existing business, verification, payout, preference, review, and help tools are retained.

## Data meaning

- Earnings reflect released payouts; spending excludes refunds and keeps active authorisations separate.
- Old development-only simulated releases are read compatibly without changing payment records or live payment processing.
- Route kilometres are stored route estimates, **not GPS kilometres driven**. Missing distances remain unknown; coverage is displayed.
- Points are 100 per completed job, with no monetary value. Demo activity and simulated money are labelled.
- The account RPC only returns the signed-in participant's activity. Private verification rows and PIN material remain inaccessible to the client.

## Verification

- `pnpm check`: lint and all workspace TypeScript checks passed; 17 unit tests passed. Two existing integration tests are skipped by the default suite.
- Local SQL privacy checks passed for participant scoping, missing authentication, payout mapping, and restricted private verification data.
- Expo web export passed to `/private/tmp/onya-design-web.vKlKGR`.
- Live browser checks covered Send pickup/drop-off/item navigation, back/forward preservation, region/town/postcode search, special-handling controls, Activity history/detail navigation, both Earn artwork entry points, and both account roles.
- Checked 320px and 390px phone layouts and the normal desktop layout. Fixed narrow-screen money clipping; no horizontal page overflow on the checked surfaces.
- Browser error log was empty at the end of verification. Existing development warnings are not a production-release certification.
- Restored the original Sarah customer demo login. No jobs, payments, offers, profile preferences, or terms were submitted during these checks.
- Local database migration `202610020056_account_progress.sql` is applied. Production deployment and physical iPhone installation were not performed.

## Screenshots

- [Earn home](08-earn-home.jpg)
- [Earn onboarding](07-earn-onboarding.jpg)
- [Pickup form](04-pickup.jpg)
- [Searchable town picker](05-town-picker.jpg)
- [Activity](03-activity.jpg)
- [Customer account](01-account.jpg)
- [Milestones and account tools](02-account-milestones.jpg)
- [Courier account](09-carrier-account.jpg)

The item-form screenshot `06-item-form.jpg` predates the final named step indicators; it is not final visual evidence.
