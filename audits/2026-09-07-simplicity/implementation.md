# Simplicity implementation — 7 September 2026

Implemented the review through progressive disclosure rather than deleting workflows.

- Driver Home: compact map, truthful next-step copy, active delivery count and confirmed net earnings.
- Find jobs: compact header, listings before optional run statistics, internal development jobs remain available through a toggle.
- Planning: honest "Plan another run" wording, expandable corridor towns and outward/return summary. This is still creation, not editing an existing run.
- Account: earnings/rating first; work preferences, performance and reviews remain expandable. Experience badges explicitly separated from identity verification.
- Delivery: next step before map, stale location labelled last known, saved evidence and location details expandable. Message shortcut opens and focuses the conversation. Capture/edit/remove controls retained.
- Sender: active requests prioritized, review prompt lower down; Home/Activity/Account navigation, with business and carrier tools accessible from Account.
- Posting: optional description/quantity expandable; required weight/value and conditional temperature fields retained.
- Business: clearer first-delivery explanation and empty state; large pending-run lists expandable with every action retained.

## Verification

- `pnpm check`: lint and typechecks pass; five shared tests pass. Two integration tests are skipped by their environment gate, not reported as passing.
- Web production export succeeds to `/tmp/onya-simplicity-web-check`.
- Nine direct assertions pass for next-step labels and fresh/stale/invalid/future location timestamps.
- Browser checked driver Home, Find jobs and expanded statistics, Account, delivery next step and stale timestamp, Message shortcut/focus, expanded evidence edit/remove actions, and run corridor expansion.
- Sender Account layout and business navigation checked in the local preview.
- No real payment, delivery transition, message, evidence deletion or run submission performed during this pass.
- No iPhone build/install performed. Native device acceptance and full transaction regression remain separate checks.
- Preview is on port 8084; port 8081 was occupied by another local service during this work.

Graft reported 89,109 tokens saved across context lookups; graph refreshed after implementation.
