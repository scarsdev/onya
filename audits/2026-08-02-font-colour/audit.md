# ONYA font and colour continuity audit

Date: 2026-08-02

## Scope

Representative signed-in mobile surfaces were reviewed on the iPhone 17 Pro simulator: runner Home, Find jobs, Activity, Account, customer Home, and carrier Verification. The code scan covered `apps/mobile/app` and `apps/mobile/components`.

## Overall verdict

The calm redesign is complete on runner Home and substantially present on customer Home and Verification. Find jobs and Account still use the earlier high-contrast blue/black system. Activity mixes the new canvas and dock with old all-caps, heavy card typography. The app therefore feels like two related products rather than one coherent system.

## Evidence steps

1. `01-carrier-home.png` — healthy. Warm canvas, neutral facts, restrained blue progress and a clear regular-weight navigation system.
2. `02-find-jobs.png` — needs redesign. Full cobalt hero, white all-caps controls and very large display copy reintroduce the old visual language.
3. `03-activity.png` — mixed. Canvas and dock are aligned, but headings, routes, statuses and rows remain heavily uppercase and visually dense.
4. `04-account.png` — needs redesign. Large cobalt hero, black statistic slab, blue verification slab and repeated all-caps labels are the strongest continuity break.
5. `05-customer-home.png` — mostly healthy. Structure and surfaces are calm, but section headers and action copy remain more tracked and uppercase than the runner Home.
6. `06-verification.png` — mostly healthy. Rounded cards and neutral surfaces fit the new system; title, statuses and button labels remain over-weighted and heavily capitalised.

## Code findings

- Inter is the only named font family, which is good, but 510 of 581 explicit Inter declarations use Semibold or heavier. Regular appears only 64 times and Medium 7 times, so the interface still defaults to visual shouting.
- 40 styles still use raw `fontWeight` instead of a loaded Inter family. `app/business.tsx` contains 21 of these; `app/requests/[id]/published.tsx` contains 13. These are the clearest system-font continuity risks.
- 92 raw hex colour declarations remain outside the central theme. `CarrierHome.tsx` contains 34 and `deliveries/[id].tsx` contains 15. Some are legitimate map/status colours, but many duplicate theme values.
- `palette.cobalt`, `palette.coral`, `palette.brand`, and `palette.accent` currently resolve to the same blue. The aliases preserve legacy intent and make it easy for future screens to reintroduce full-blue surfaces.
- `palette.subtle` (`#81847F`) on white has approximately 3.79:1 contrast; the dock grey `#7A807D` is approximately 4.03:1. Both are below the 4.5:1 target for normal-size text. `#6E7471` is approximately 4.77:1 and is a suitable minimum neutral.

## Priority tidy-up plan

### P1 — make the four main runner tabs one product

1. Rebuild Find jobs in the calm white/neutral shell. Reserve blue for match score, selected filters and primary actions.
2. Rebuild Account with white cards, a quiet earnings summary and small blue trust/status accents instead of blue and black full-width slabs.
3. Restyle Activity titles and row metadata in sentence case; keep uppercase only for short eyebrows and compact statuses.

### P2 — enforce one typography contract

1. Body and navigation: Inter Regular.
2. Selected navigation and field labels: Inter Medium.
3. Card titles and section titles: Inter Semibold or Bold, sentence case.
4. Page display headings: Inter ExtraBold; reserve Black for the ONYA wordmark only.
5. Replace every raw `fontWeight` with the matching loaded Inter family.
6. Cap general-purpose tracking at 0–0.4; reserve 0.8–1.2 for small uppercase eyebrows only.

### P2 — enforce semantic colour tokens

1. Keep `canvas`, `surface`, `surfaceMuted`, `ink`, `muted`, `outline`, `brand`, `brandSoft`, `success`, `warning`, and `danger` as the public palette.
2. Deprecate `cobalt`, `coral`, `black`, and `white` aliases in feature code.
3. Replace repeated raw neutrals with theme tokens.
4. Darken small secondary text to at least `#6E7471` on white.
5. Limit large blue surfaces to rare state-setting moments; normal pages should remain warm white and grey.

### P3 — finish secondary flows

Bring Business, Business Runs, Notifications, Navigation, delivery workspace, request publishing and preferences through the same sentence-case and semantic-token pass after the four primary tabs are stable.

## Accessibility limits

The screenshots support visual contrast, hierarchy and consistency findings only. Dynamic Type, VoiceOver reading order, focus movement, touch target sizes and error announcements still need interactive testing. The development LogBox banner obscures bottom navigation in these debug captures; it is not evidence of a production UI defect.

