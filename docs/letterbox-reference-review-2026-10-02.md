# Letterbox drop references for ONYA

Reviewed 2 October 2026 from the 11 Realrun screenshots supplied by the user. This is a screenshot-based design review, not a live interaction or accessibility audit. No app code, campaign records, pricing or publishing behaviour was changed in this pass.

## Direction

Borrow the useful workflow patterns, not the branding, illustrations, customer records or desktop-heavy presentation. Keep ONYA's existing Send/Earn home simple. Put the richer campaign controls inside Letterbox Drops, with mobile cards and one clear next action per run.

These references show the business's campaign management, collection preparation and route evidence. They do not show the runner's own accept-job, collect, start/pause, issue-report or proof-submission controls. We can design those independently, but should not claim the screenshots specify them.

## 1. Choose an audience and delivery areas

**Visible health: clear structure; dense at larger scale.** Screenshots 4 and 10 make the map the main workspace, with houses/units filters, named boundaries and a compact summary. The multi-area example becomes visually busy with labels and address dots.

For ONYA: retain multiple named areas and audience choices; show a selected-area list alongside an overview map on larger screens, and a list/map switch on phones. Keep letterbox totals and prices unavailable until real data and pricing are connected. Do not substitute polygon size or perimeter for letterbox count or walking distance.

Accessibility risks to test: map controls need meaningful labels, keyboard access and a non-map way to review the saved areas. Screenshot contrast and pin size alone cannot establish accessibility.

![Reference 1: audience and delivery areas](</Users/spirit/Desktop/Screenshot 2026-10-02 at 3.02.26 pm.png>)

## 2. See each run within a campaign

**Visible health: informative on desktop; too wide to copy directly to phones.** Screenshots 1 and 5 group named runs under one campaign and expose runner, status and verification separately. Small segmented bars have no visible explanation of what each segment means.

For ONYA: expandable campaign cards with one compact row/card per area. Use explicit stages such as Awaiting runner, Ready for collection, In progress and Submitted for review. Keep delivery progress separate from verification. These are proposed future lifecycle states, not capabilities of the current saved-plan feature.

Accessibility risks to test: stage labels must remain readable without colour, and opening a campaign should expose its expanded state to assistive technology. Avoid squeezing seven columns into a phone layout.

![Reference 2: campaign runs and assignments](</Users/spirit/Desktop/Screenshot 2026-10-02 at 3.02.34 pm.png>)

## 3. Prepare the collection

**Visible health: strong task focus.** Screenshot 6 gives the business a concrete preparation queue: campaign, quantity, person collecting and collection state.

For ONYA: a collection card that answers what to prepare, who is coming and what happens next. Show contact actions only for authorised participants. Quantities must come from a genuine campaign/run record, not reference screenshot values. A collection event needs an explicit confirmation mechanism; contact or arrival alone is not confirmation of collection.

Accessibility risks to test: the faded collected rows may be harder to read. Use a clear status label while retaining readable text contrast.

![Reference 3: collection preparation](</Users/spirit/Desktop/Screenshot 2026-10-02 at 3.02.41 pm.png>)

## 4. Follow the route

**Visible health: useful evidence presentation; interpretation needs care.** Screenshots 7–9 show a route progressing inside a boundary; screenshot 11 shows a more complex trace. A speed legend and warning marker highlight sections for attention.

For ONYA: show the agreed boundary, recorded route, last update time and any gaps. Distinguish planned area, GPS coverage, runner-reported delivery quantity and verified outcome. A route trace alone does not confirm delivery into every letterbox. Suspicious speed or missing GPS should trigger review, not an automatic accusation or failed job.

Runner location needs job-scoped access, explicit start/stop controls and clear paused/offline states. Those behaviours cannot be confirmed from these screenshots.

Accessibility risks to test: route colours need accompanying labels or a text summary. Do not communicate an issue through a red segment alone.

![Reference 4: route evidence and review marker](</Users/spirit/Desktop/Screenshot 2026-10-02 at 3.02.52 pm.png>)

## 5. Review completed work

**Visible health: useful separation of completion and verification.** Screenshot 3 places Completed and Success in different columns and keeps past campaigns accessible. It does not reveal the evidence or rules behind Success.

For ONYA: show Submitted, Needs review and Verified as distinct outcomes. Link the outcome to the relevant route/proof and issue history. Do not award verified status merely because the runner pressed Finish. Receipts and refunds belong to a later payment-enabled phase.

Accessibility risks to test: result text must accompany icons and colours; expanded campaign navigation and evidence actions need keyboard/focus checks.

![Reference 5: completed runs](</Users/spirit/Desktop/Screenshot 2026-10-02 at 3.00.57 pm.png>)

## 6. Look back at performance

**Visible health: useful for business reporting, not the main ONYA home.** Screenshot 2 combines volume, active runs, results and support. Its success-rate card gives a denominator, and unfinished runs are excluded in the results legend.

For ONYA: start with a compact campaign summary. Add active runs, completed drops and unresolved issues only when the underlying execution data exists. Put historical charts in a secondary business view. Use unavailable states rather than invented totals, zero-valued missing data or a misleading success percentage with no reviewed runs.

Accessibility risks to test: charts require readable labels and a text/data alternative; keyboard, screen-reader behaviour and responsive layout are not observable here.

![Reference 6: business reporting](</Users/spirit/Desktop/Screenshot 2026-10-02 at 3.00.45 pm.png>)

## Current ONYA fit and next implementation boundary

The existing planner supports Campaign → Audience → Collection → Review and account-saved draft/planned records. The relevant source is `apps/mobile/app/distribution.tsx:18–125`; the boundary editor is `apps/mobile/components/CampaignAreaMap.tsx:5–30`. Neither saved-plan status should be presented as a published or assigned run.

The next contained UI increment is a mobile-first campaign hub with expandable saved areas and clear draft/planned status. This can use the existing real plan data without pretending runner assignment, tracking, verification, counts or pricing are already connected. The operational run lifecycle is a separate backend and permissions increment.

For the invited pilot, the core Send/Earn release gates remain the priority. These references refine the letterbox direction; they do not change the agreed deferral of letterbox data and pricing.

## Evidence limits

- Supplied screenshots show appearance and selected states, not live behaviour, actual backend enforcement or reliable performance.
- No runner-side phone journey, permission denial, offline recovery, support resolution or verification criteria are visible.
- No WCAG compliance claim, speed-threshold recommendation, pricing recommendation or delivery-success claim is made.
- Repeated screenshots were grouped into the six distinct surfaces above. The originals remain at their user-supplied locations; no assets or customer data were copied into the app.
