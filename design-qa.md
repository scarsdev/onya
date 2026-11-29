# Design QA — ONYA runner Home, option 3

## Target and viewport

- Source visual truth: `/Users/spirit/.codex/generated_images/019f9cc9-9e29-7130-bbb8-9a02303a69af/exec-aedf544d-e1cd-4c7e-9135-d6f548c34e2e.png`
- Source pixels: 853 × 1844.
- Implementation: `http://localhost:8081/` using `apps/mobile/components/CarrierHome.tsx` and `apps/mobile/components/RouteMap.tsx`.
- Browser capture pixels: 1280 × 720 with the 480 × 720 app viewport centred at 1× device scale.
- Density normalization: source resized to 480 × 1038, then compared with matching 480 × 720 top and details crops.
- State: signed-in runner with the seeded active Marina Fresh Logistics delivery.

## Evidence

- Top implementation capture: `/Users/spirit/Documents/Onya/design-qa-home-top.png`
- Details implementation capture: `/Users/spirit/Documents/Onya/design-qa-home-details.png`
- Full top comparison: `/Users/spirit/Documents/Onya/design-qa-comparison-top.jpg`
- Focused map/details/stepper comparison: `/Users/spirit/Documents/Onya/design-qa-comparison-details.jpg`

## Required fidelity surfaces

- Fonts and typography: Inter weights, large compact heading, stronger business title, readable metadata, and dock labels now follow the source hierarchy.
- Spacing and layout rhythm: 28 px page gutters, taller map, 62 px primary action, larger section gaps, and 72 px dock produce the same calm vertical cadence.
- Colors and tokens: warm white, mint avatar, black actions, muted metadata, and cobalt progress/location accents match the selected direction.
- Image and map quality: the native MapLibre surface renders one road-following geometry between explicit A and B markers, with the Marina Fresh Logistics label anchored to B. The production path consumes the stored Google route polyline when available; development can geocode with Photon and request prototype routing geometry from OSRM.
- Copy and content: current delivery facts remain real: 18-minute ETA, Marina Fresh Logistics, pickup window, chilled handling, 24 kg, stop 2 of 6, and $214 expected today.

## Comparison history

1. Earlier P1/P2 findings: icons were too small and thin, progress was a generic continuous rail, map hierarchy lacked the source destination marker, typography was undersized, and the dock used weak outline icons.
2. Fixes: increased information and navigation icon sizes, added the pickup location icon, replaced the rail with six explicit milestone dots and segments, added the cube destination chip, enlarged the heading/detail typography, strengthened the CTA, and added filled active dock icons with a short cobalt marker.
3. Post-fix evidence: `design-qa-comparison-details.jpg` shows the details, action, stepper, and dock now track the selected mock closely.
4. Native A-to-B pass: the iPhone 17 Pro capture at `/var/folders/4x/7vynn_2d7vvb8hc48mwcd5h80000gn/T/onya-map-qa.7t6XrYK7Gh/final-native.png` was placed beside the source in `/var/folders/4x/7vynn_2d7vvb8hc48mwcd5h80000gn/T/onya-map-qa.7t6XrYK7Gh/comparison.png`. The rendered blue route visibly connects A to B, the business label is attached to B, and the time, temperature, and weight icons match the source's clock, snowflake, and shopping-bag language.
5. Origin-label pass: `/tmp/onya-origin-suburb-verified.png` confirms that A now reads `Jade - Surfers Paradise`, the B business label remains visible, and the OpenFreeMap name/logo is replaced by the compact required OpenMapTiles/OpenStreetMap data credit.

## Interaction and runtime checks

- Find jobs switches to Signals; Home restores the map-first screen.
- Navigate, View route, Activity, Account, and earnings retain their existing routes/actions.
- Browser console errors checked: 0.
- TypeScript: passed.
- Targeted ESLint: passed.
- Native iPhone 17 Pro build, install, launch, and rendered route inspection: passed at 1206 × 2622.
- Public development routing checks: Photon resolved the pickup locality/postcode and OSRM returned `Ok` route geometry.
- Git whitespace check: passed.

## Residual polish

- P3: the current native route is intentionally more zoomed-in than the concept map so the road-level A-to-B connection remains legible. Production reliability still depends on the stored provider polyline; Photon and public OSRM remain development fallbacks rather than a production routing SLA.

## App-wide calm-system rollout — 2026-08-02

- Shared foundations: every mobile route now consumes the warm canvas, neutral surface, quiet outline, restrained cobalt, 16–24 px radius and Inter-only type system in `apps/mobile/lib/theme.ts`.
- Typography: all Oswald usage was removed from the mobile route and component tree. Displays, labels, controls and body copy now use the shared Inter hierarchy.
- Geometry: hard zero-radius inputs/cards and heavy two-to-four-pixel frames were normalised into rounded cards, pill actions and one-pixel boundaries.
- Bespoke migrations: customer Home, sign-in, account onboarding, Activity, carrier verification, marketplace job detail, request creation, published-job status and payment return received layout-level changes in addition to shared tokens.
- Native evidence: `/tmp/onya-calm-system-home.png` verifies the selected runner Home; `/tmp/onya-calm-customer-home-current.png` verifies the new customer Home; `/tmp/onya-calm-activity.png` verifies list/card continuity; `/tmp/onya-calm-verification.png` verifies verification progress, evidence cards and actions.
- Runtime proof: Expo iOS Debug rebuilt, installed and launched on the iPhone 17 Pro simulator after the redesign. Customer Home, Activity and Verification deep links rendered without a React error overlay.
- Static proof: full mobile TypeScript and ESLint checks passed after the migration.
- Proof boundary: this pass has simulator rendering proof, not a fresh physical-iPhone interaction pass for every route and form state.

## Fact icon and Activity dock correction — 2026-08-02

- Reference target: the selected mock's thin clock, snowflake and handled shopping bag, separated by quiet vertical rules.
- Implementation: all three glyphs now share a 34 px optical slot and the same neutral ink colour; the clock and weight bag use matching Ionicons outlines, while temperature uses the Material Community snowflake.
- Layout correction: intrinsic-width fact groups and no-wrap values prevent the time range from colliding with the temperature icon on a 393-point iPhone viewport.
- Native evidence: `/tmp/onya-icons-reference-match-v2.png` verifies the final fact row and `/tmp/onya-activity-nav-fixed.png` verifies the role-aware four-item dock on Activity.
- Static proof: full mobile TypeScript and targeted ESLint checks passed after both corrections.
- Proof boundary: rendered on the iPhone 17 Pro simulator; this is not a fresh physical-iPhone interaction pass.

## Fact and dock typography correction — 2026-08-02

- Fact values now use 13 px Inter Regular with an 18 px line height, matching the mock's quieter time, handling and weight typography.
- Carrier, Activity, Customer and Business dock labels now use 12 px Inter Regular in sentence case with no artificial tracking; selected labels move only to Inter Medium.
- Native evidence: `/tmp/onya-typography-home-final.png` and `/tmp/onya-typography-activity-final.png` verify the typography on the iPhone 17 Pro simulator.
- Static proof: full mobile TypeScript and targeted ESLint checks passed.

final result: passed
