# ONYA simplicity audit

## Scope

Runner navigation across the Run, Signals, and Me tabs at the current mobile viewport. This is a combined UX and visible-accessibility audit based on the three captured screens below.

## User goal

Understand what needs attention now, complete a delivery safely, find suitable work, and check earnings or account status without learning ONYA's internal operational vocabulary.

## Flow evidence

1. **Run — functional, visually overloaded**
   - Screenshot: `01-run-home.png`
   - The next pickup and navigation action are present and useful.
   - Route progress, job facts, money, capacity, safety, workspace, and planning compete at the same visual weight.
   - Dense all-caps typography and frequent borders make scanning harder than the task requires.

2. **Signals — understandable concept, weak empty-state path**
   - Screenshot: `02-signals.png`
   - The page explains that jobs are matched to a route.
   - “Signals” is internal language; “Find jobs” describes the user outcome more directly.
   - The empty state tells the runner to plan a route but does not make that action the obvious next tap.

3. **Me — useful information, alarming hierarchy**
   - Screenshot: `03-me.png`
   - Earnings, rating, verification, and payouts are all valuable.
   - Black, bright blue, and red divide the screen into high-alert zones even when most information is routine.
   - “Carrier control,” “earned trust,” and “power carrier” add branded terminology where plain account language would be easier.

## Main risks

- Everything looks equally important, so the user has to read the whole screen to find the next action.
- The industrial-brutalist language communicates energy but not calm, trust, or approachability.
- Red is used as a large decorative surface rather than being reserved for genuine problems.
- Small condensed all-caps labels and dense information blocks are harder to scan, especially outdoors or while moving.
- Role switching, notifications, delivery activity, run planning, and job discovery are distributed across several controls with overlapping meanings.

## Recommended information architecture

Use four plain-language destinations:

1. **Home** — one adaptive next-action screen for active delivery, open request, or no current work.
2. **Find jobs** — marketplace, route matching, saved routes, and offers.
3. **Activity** — current and past deliveries, messages, proofs, payment status, and exceptions.
4. **Account** — earnings, reviews, verification, payout setup, vehicle, safety, and settings.

Do not expose customer and runner tools simultaneously. Keep one current mode, with a clearly labelled mode switch inside Account.

## Recommended visual direction

- Warm off-white or very pale grey app background.
- White cards with subtle separators and restrained corner rounding.
- Deep ink text, ONYA blue for primary actions, and muted blue-grey for supporting information.
- Red only for destructive actions, late deliveries, failed checks, and urgent safety states.
- Sentence case for almost all copy; keep the condensed display face only for occasional section labels or key numbers.
- One primary action per screen, visually dominant and placed near the user's thumb.
- Progressive disclosure: show the next stop first; tuck route details, capacity, money breakdown, and operations evidence behind expandable rows.

## Accessibility evidence limits

The screenshots reveal likely contrast, text-size, target-priority, and scanning risks. They do not prove keyboard navigation, screen-reader order, dynamic-type support, or touch-target dimensions; those need implementation testing.
