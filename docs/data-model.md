# Data model

## Identity and organisations

- `profiles` stores private account data; a separate safe projection will serve
  public reputation.
- `user_roles` allows one account to act as customer, carrier or administrator.
- `businesses` and `business_members` model verified teams.
- `verification_records`, `vehicles` and `carrier_capabilities` remain private.

## Marketplace

- `delivery_requests` owns timing, public town-level locations, protected exact
  addresses, bounty and lifecycle state.
- `delivery_items` owns contents, declared value and handling requirements.
- `planned_trips` and `trip_waypoints` describe carrier capacity and route.
- `trip_request_matches` stores server-calculated compatibility.
- `offers` stores fixed-bounty acceptance or counter-offers.
- `delivery_assignments` links the selected carrier and request.
- `delivery_events` is an immutable state/event ledger.

## Fulfilment

- `pickup_proofs` and `delivery_proofs` store single-use verification and
  evidence metadata.
- `current_delivery_locations` contains one replaceable live position.
- `delivery_location_history` contains a lower-frequency dispute record.
- `conversations` and `messages` provide per-delivery communication.

## Money and reputation

- `payments` and `payouts` are append-only financial ledgers driven by verified
  provider events.
- `reviews` and `review_tags` implement blind two-sided publication.
- `subscriptions` controls VIP convenience entitlements.
- `user_badges` stores server-awarded reputation badges.

## Operations

- `disputes`, `notifications`, `feature_flags` and `audit_logs` support
  administration and safety.

All primary keys are UUIDs. Mutable entities have `created_at` and `updated_at`;
immutable ledgers use `created_at` only. Foreign-key and discovery columns are
indexed according to their access paths.

