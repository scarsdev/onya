# Letterbox campaign hub — 2 October 2026

## Delivered

The `/distribution` landing screen now presents cloud-saved letterbox campaigns in ONYA's existing visual style. The Realrun references informed the campaign/area hierarchy, not copied assets or delivery claims.

- Illustrated introduction and a prominent new-campaign action.
- Counts derived from saved records: drafts, drawn areas and saved plans.
- Combined status filtering and search across campaign names, areas and pickup addresses.
- Planning checklists and direct continuation from the first incomplete step.
- Expandable campaign cards with real boundary thumbnails, individual or combined area maps, and area-edit shortcuts.
- Collection address, availability and notes, with a direct edit shortcut.
- Loading, retry, empty, no-results and legacy-import states.
- Responsive desktop and phone layouts with accessible action labels and focus/pressed states.

The existing campaign editor, cloud save/version handling, validation and import flow remain in use. Saving a plan does not publish a job or book a courier.

## Deliberately deferred

- Letterbox/address inventory, dwelling counts and verified coverage.
- Prices, quotes, payments and receipts.
- Runner assignment, confirmed collection, execution and live GPS tracking.
- Delivery verification, distance travelled and completed-delivery KPIs.

Map geometry is taken from saved area coordinates. It does not represent a walked route or proof of delivery. Basemaps require network access; loading failures expose a retry state.

## Implementation

- `apps/mobile/components/LetterboxCampaignHub.tsx`
- `apps/mobile/components/CampaignCoverageMap.tsx`
- `apps/mobile/app/distribution.tsx`
- `packages/shared/src/distributionHub.ts`
- `packages/shared/src/distributionHub.test.ts`
- `packages/shared/src/index.ts`

The map uses DOM text content for user-supplied labels and safely serialised GeoJSON. The web iframe is sandboxed without same-origin permission. No schema migration or hosted deployment was performed in this pass.

## Verification

- `pnpm check`: passed ESLint, shared/mobile/admin TypeScript, 6 preflight tests and 31 shared tests. Total: 37 passed; 2 existing integration tests skipped.
- Expo web export: passed. The generated export is retained under `artifacts/letterbox-hub-2026-10-02/dist/`.
- Graft context graph refreshed after the code changes.
- Browser walkthrough verified desktop and a 390 × 844 CSS-pixel phone viewport, without horizontal overflow.
- Verified combined search/filter behavior and no-results reset.
- Verified incomplete-draft continuation and rejection of an empty area list.
- Verified direct collection editing and rejection of the invalid date `2026-02-30`.
- Added a second clearly labelled QA area through the existing planner, saved the plan, reloaded the page and verified both areas persisted.
- Verified individual and combined maps, area-edit shortcuts and cancellation without saving.
- A JSX whitespace warning found during testing was fixed; no new occurrences were observed during the final walkthrough.

This verifies the local web implementation. Native-device behavior, hosted deployment and end-to-end live runner operations were not verified by this work.

## QA data and screenshots

Only a clearly labelled local QA plan was changed: `QA pilot plan — final save verified`. It now contains two test boundaries and an explicit note that no real pickup, charge or runner booking is intended. No real campaign was published or charged.

Screenshots are in `artifacts/letterbox-hub-2026-10-02/`:

- `desktop-hub.png`: campaign overview.
- `desktop-multiple-areas.png`: expanded campaign and combined boundary map.
- `desktop-area-map.png`: individual boundary view.
- `phone-campaign-details.png`: responsive campaign checklist and area actions.
- `phone-map-collection.png`: combined map and collection plan on phone.

