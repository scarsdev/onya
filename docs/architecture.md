# Architecture

## Runtime boundaries

### Mobile application

Expo Router provides the shared iOS and Android application. It uses the
Supabase anonymous key and only calls APIs permitted by Row Level Security.
Background location is available only in an Expo development build and only
during an assigned delivery after collection.

### Administration console

Next.js provides an operations console. Browser requests use the signed-in
administrator session. Service-role operations remain server-only and every
privileged action records an audit event.

### Shared domain package

Pure TypeScript contains validation, state-transition rules, bounty estimates
and badge eligibility. Client copies improve UX, while database functions remain
authoritative for security-sensitive decisions.

### Supabase

PostgreSQL is the system of record. Auth identifies users; RLS protects records;
Storage holds private evidence; Realtime distributes authorised changes; Edge
Functions integrate Stripe and other privileged providers.

## Provider adapters

- `PaymentProvider`: Stripe Connect test implementation and deterministic
  development implementation.
- `MapProvider`: geocoding, route distance and ETA behind a server boundary.
- `PushProvider`: Expo Notifications and a development event log.

Development adapters must be visibly labelled and may never imply a provider is
live.

Stripe Checkout Sessions collect the customer payment on Stripe-hosted pages.
The accepted offer amount is loaded server-side, checkout attempts and provider
events are idempotent, and the protected-payment ledger is written only for a
paid session. Carrier onboarding and delayed transfer execution stay behind the
separate payout adapter boundary.

## Offline model

Important mobile mutations carry a client-generated UUID idempotency key.
Pending events persist locally, retry with exponential backoff and are accepted
once by the server. UI state distinguishes pending, synchronised and failed.

## Privacy boundary

Public discovery uses town-level locations. Exact addresses, contacts,
verification documents, conversations, payment records and GPS are private.
Exact delivery details become available only to assigned parties and authorised
administrators at the appropriate delivery state.
