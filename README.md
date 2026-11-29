# ONYA

ONYA is a mobile-first regional Australian marketplace that connects customers
who need goods collected with carriers already travelling that way.

This repository is independent of every other product checkout.

## Workspace

- `apps/mobile` — Expo React Native customer and carrier application
- `apps/admin` — Next.js operations and administration console
- `packages/shared` — shared TypeScript domain rules, schemas and constants
- `supabase` — PostgreSQL migrations, policies, functions and seed data
- `docs` — architecture, data model, delivery plan and design system

## Local requirements

- Node.js 22 or newer
- pnpm 9
- Supabase CLI
- Docker Desktop for a local Supabase stack

## First setup

```bash
cp .env.example .env.local
pnpm install
supabase start
supabase db reset
pnpm check
```

External payment, map and push providers are not considered live until their
credentials are configured and the relevant end-to-end verification has passed.

## Stripe test marketplace payments

ONYA defaults to the clearly labelled development payment adapter. To exercise
Stripe without charging live money:

1. Put `STRIPE_SECRET_KEY=sk_test_...`, `STRIPE_WEBHOOK_SECRET=whsec_...` and a
   browser-reachable `PAYMENT_RETURN_URL` in the ignored root `.env`.
2. Set `EXPO_PUBLIC_PAYMENT_PROVIDER=stripe` in
   `apps/mobile/.env.local`.
3. Run `supabase functions serve --env-file .env`.
4. Forward Stripe test events to
   `http://127.0.0.1:54321/functions/v1/stripe-webhook`.

Checkout is Stripe-hosted. ONYA calculates the accepted-offer amount on the
server, verifies signed webhooks against the unmodified request body, and
unlocks delivery details only after the Checkout Session is paid. The carrier
transfer remains a separate payout operation after delivery completion; ONYA
does not describe the protected payment as escrow.

Carriers connect from the payout card on the **ME** screen. The
`stripe-connect` function creates an Australian Stripe recipient account,
opens Stripe-hosted onboarding, and synchronises payout readiness. Once a
delivery is completed and free of disputes and payout holds, an administrator
can release it from the Payouts desk. The `stripe-payout` function verifies the
successful PaymentIntent and creates one idempotent transfer tied to its source
charge before the local settlement ledger is released.

All Stripe functions deliberately reject live-mode keys and objects in this
MVP. Keep the development payment provider selected until the ONYA-specific
test key and webhook secret are present.

Local payment checks:

```bash
deno test supabase/functions/_shared/stripe_test.ts
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  -f supabase/tests/stripe_checkout.sql
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  -f supabase/tests/stripe_connect_payouts.sql
```
