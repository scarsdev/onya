# ONYA implementation plan

## Delivery principles

- Ship one complete vertical workflow at a time.
- Introduce RLS with every user-facing table, not as a later security pass.
- Keep privileged state changes in database functions or Edge Functions.
- Treat Stripe, maps and push as development adapters until verified credentials
  are available.
- Verify mobile workflows on both iOS and Android development builds.

## Vertical slices

1. **Foundation**
   Monorepo, shared domain rules, migrations, RLS harness, design system and
   development accounts.
2. **Identity and request posting**
   Magic-link/mobile authentication, multi-role onboarding, customer request
   draft, item details, protected address entry, photos and publication.
3. **Trips, matching and offers**
   Carrier trips, server-side compatibility checks, request feed, offers and
   overlap prevention.
4. **Protected payment and assignment**
   Stripe Connect test mode, idempotent webhook ledger, exact-address reveal
   after payment and audited delivery state transitions.
5. **Pickup, transit and delivery proof**
   Single-use PIN/QR verification, photos, signatures, cold-chain readings,
   offline-safe event queue and receipts.
6. **Live location and messaging**
   Background location in an Expo development build, authorised realtime
   channels, stale-location handling, route history and per-delivery messages.
7. **Reviews, business tools and subscriptions**
   Blind reviews, earned badges, suppliers, templates, recurring drafts, team
   permissions, CSV reports and VIP convenience entitlements.
8. **Operations**
   Verification, controlled categories, disputes, refunds, audit logs, emergency
   location stop, moderation and feature flags.
9. **Release hardening**
   RLS attack tests, payment/GPS idempotency, offline recovery, accessibility,
   observability, data retention and physical-device end-to-end tests.

## First completion gate

The first vertical slice is done when a seeded customer can authenticate, create
and publish a persisted request, another unrelated user cannot read its private
addresses, and the customer can reload the app and see the request.

