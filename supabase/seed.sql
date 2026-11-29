insert into public.feature_flags (key, enabled, configuration)
values
  ('cold_chain', true, '{"pilot": true}'::jsonb),
  ('business_alcohol', false, '{"business_to_business_only": true}'::jsonb),
  ('consumer_alcohol', false, '{"locked": true}'::jsonb),
  ('development_payment_adapter', true, '{"label": "Development only"}'::jsonb)
on conflict (key) do update
set enabled = excluded.enabled,
    configuration = excluded.configuration,
    updated_at = now();

insert into auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
) values
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-0000-0000-000000000001',
    'authenticated',
    'authenticated',
    'customer@demo.onya.local',
    crypt('OnyaDemo2026!', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"Sarah Morgan","home_town":"Murwillumbah","postcode":"2484","policies_accepted_at":"2026-07-26T00:00:00Z"}',
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-0000-0000-000000000002',
    'authenticated',
    'authenticated',
    'carrier@demo.onya.local',
    crypt('OnyaDemo2026!', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"Jade Wilson","home_town":"Lismore","postcode":"2480","policies_accepted_at":"2026-07-26T00:00:00Z"}',
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-0000-0000-000000000003',
    'authenticated',
    'authenticated',
    'restaurant@demo.onya.local',
    crypt('OnyaDemo2026!', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"Northern Table Restaurant","home_town":"Mullumbimby","postcode":"2482","policies_accepted_at":"2026-07-26T00:00:00Z"}',
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-0000-0000-000000000004',
    'authenticated',
    'authenticated',
    'vip@demo.onya.local',
    crypt('OnyaDemo2026!', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"Alex Chen","home_town":"Ballina","postcode":"2478","policies_accepted_at":"2026-07-26T00:00:00Z"}',
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-0000-0000-000000000005',
    'authenticated',
    'authenticated',
    'powercarrier@demo.onya.local',
    crypt('OnyaDemo2026!', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"Lachlan Reid","home_town":"Tweed Heads","postcode":"2485","policies_accepted_at":"2026-07-26T00:00:00Z"}',
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-0000-0000-000000000006',
    'authenticated',
    'authenticated',
    'admin@demo.onya.local',
    crypt('OnyaDemo2026!', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"ONYA Operations","home_town":"Lismore","postcode":"2480","policies_accepted_at":"2026-07-26T00:00:00Z"}',
    now(),
    now()
  )
on conflict (id) do nothing;

-- Payout operations demo: provider account readiness, a completed delivery
-- ready for release, an active dispute hold and an immutable settlement trail.
insert into public.carrier_payout_accounts (
  carrier_id,
  provider,
  provider_account_reference,
  onboarding_state,
  payouts_enabled,
  requirements_due,
  next_payout_at,
  created_at
) values
  (
    '10000000-0000-0000-0000-000000000002',
    'development',
    'dev_acct_jade',
    'enabled',
    true,
    '{}',
    now() + interval '1 day',
    now() - interval '70 days'
  ),
  (
    '10000000-0000-0000-0000-000000000005',
    'development',
    'dev_acct_lachlan',
    'enabled',
    true,
    '{}',
    now() + interval '1 day',
    now() - interval '42 days'
  )
on conflict (carrier_id) do update
set onboarding_state = excluded.onboarding_state,
    payouts_enabled = excluded.payouts_enabled,
    requirements_due = excluded.requirements_due,
    next_payout_at = excluded.next_payout_at;

insert into public.delivery_requests (
  id,
  customer_id,
  state,
  pickup_town,
  pickup_postcode,
  destination_town,
  destination_postcode,
  pickup_address,
  destination_address,
  pickup_contact,
  destination_contact,
  earliest_pickup_at,
  delivery_deadline_at,
  proposed_bounty_cents,
  allow_offers,
  required_vehicle_type,
  collection_reference,
  notes,
  declaration_accepted_at,
  published_at,
  created_at,
  updated_at
) values (
  '20000000-0000-0000-0000-000000000108',
  '10000000-0000-0000-0000-000000000003',
  'completed',
  'Brisbane',
  '4000',
  'Mullumbimby',
  '2482',
  '{"address_line":"Private wholesale pickup"}',
  '{"address_line":"Private restaurant destination"}',
  '{"name":"River City Supplies","phone":"0400 000 801"}',
  '{"name":"Northern Table Restaurant","phone":"0400 000 802"}',
  now() - interval '3 days',
  now() - interval '2 days',
  7350,
  true,
  'small_van',
  'FIN-108',
  'Completed wholesale pantry restock.',
  now() - interval '5 days',
  now() - interval '5 days',
  now() - interval '5 days',
  now() - interval '2 days'
)
on conflict (id) do nothing;

insert into public.delivery_items (
  id,
  request_id,
  name,
  description,
  category,
  quantity,
  quantity_unit,
  approximate_weight_kg,
  declared_value_cents,
  fragile,
  temperature_controlled
) values (
  '21000000-0000-0000-0000-000000000108',
  '20000000-0000-0000-0000-000000000108',
  'Restaurant pantry restock',
  'Dry goods and packaging for the weekly service run.',
  'other',
  7,
  'cartons',
  44,
  48500,
  false,
  false
)
on conflict (id) do nothing;

insert into public.offers (
  id,
  request_id,
  carrier_id,
  amount_cents,
  message,
  estimated_pickup_at,
  estimated_delivery_at,
  state,
  created_at,
  updated_at
) values (
  '40000000-0000-0000-0000-000000000108',
  '20000000-0000-0000-0000-000000000108',
  '10000000-0000-0000-0000-000000000002',
  7350,
  'Weekly supplier route completed and delivery verified.',
  now() - interval '3 days',
  now() - interval '2 days',
  'accepted',
  now() - interval '4 days',
  now() - interval '2 days'
)
on conflict (id) do nothing;

insert into public.delivery_assignments (
  request_id,
  offer_id,
  customer_id,
  carrier_id,
  assigned_at
) values (
  '20000000-0000-0000-0000-000000000108',
  '40000000-0000-0000-0000-000000000108',
  '10000000-0000-0000-0000-000000000003',
  '10000000-0000-0000-0000-000000000002',
  now() - interval '4 days'
)
on conflict (request_id) do nothing;

insert into public.protected_payments (
  request_id,
  provider,
  provider_reference,
  state,
  amount_cents,
  platform_fee_cents,
  carrier_earning_cents,
  customer_refund_cents,
  carrier_paid_cents,
  authorised_at,
  created_at,
  updated_at
) values (
  '20000000-0000-0000-0000-000000000108',
  'development',
  'seed_ready_108',
  'authorised',
  7350,
  735,
  6615,
  0,
  0,
  now() - interval '4 days',
  now() - interval '4 days',
  now() - interval '2 days'
)
on conflict (request_id) do nothing;

insert into public.payout_holds (
  id,
  payment_id,
  reason_code,
  note,
  held_by,
  held_at
)
select
  '76000000-0000-0000-0000-000000000001',
  payment.id,
  'dispute',
  'Payout is held while the temperature-condition dispute remains open.',
  '10000000-0000-0000-0000-000000000006',
  now() - interval '4 hours'
from public.protected_payments payment
where payment.request_id = '20000000-0000-0000-0000-000000000107'
on conflict (id) do nothing;

insert into public.settlement_events (
  id,
  payment_id,
  event_type,
  amount_cents,
  actor_id,
  provider_reference,
  note,
  metadata,
  created_at
)
select
  ('77000000-0000-0000-0000-' || right(payment.request_id::text, 12))::uuid,
  payment.id,
  'payment_authorised',
  payment.amount_cents,
  null,
  payment.provider_reference,
  'Customer protected payment was authorised.',
  jsonb_build_object('source', 'seeded_settlement_history'),
  payment.authorised_at
from public.protected_payments payment
on conflict (id) do nothing;

insert into public.settlement_events (
  id,
  payment_id,
  event_type,
  amount_cents,
  actor_id,
  provider_reference,
  note,
  metadata,
  created_at
)
select
  ('78000000-0000-0000-0000-' || right(payment.request_id::text, 12))::uuid,
  payment.id,
  'payout_released',
  payment.carrier_paid_cents,
  '10000000-0000-0000-0000-000000000006',
  payment.provider_reference,
  'Carrier earnings were released after verified completion.',
  jsonb_build_object('source', 'seeded_settlement_history'),
  payment.released_at
from public.protected_payments payment
where payment.state = 'released'
  and payment.released_at is not null
on conflict (id) do nothing;

insert into public.settlement_events (
  id,
  payment_id,
  event_type,
  amount_cents,
  actor_id,
  provider_reference,
  note,
  metadata,
  created_at
)
select
  '79000000-0000-0000-0000-000000000108',
  payment.id,
  'payout_ready',
  payment.carrier_earning_cents,
  null,
  payment.provider_reference,
  'Delivery completion verified; carrier payout is ready for operations review.',
  jsonb_build_object('request_id', payment.request_id),
  now() - interval '2 days'
from public.protected_payments payment
where payment.request_id = '20000000-0000-0000-0000-000000000108'
on conflict (id) do nothing;

insert into public.settlement_events (
  id,
  payment_id,
  event_type,
  amount_cents,
  actor_id,
  provider_reference,
  note,
  metadata,
  created_at
)
select
  '79000000-0000-0000-0000-000000000107',
  payment.id,
  'hold_placed',
  0,
  '10000000-0000-0000-0000-000000000006',
  payment.provider_reference,
  'Payout is held while the temperature-condition dispute remains open.',
  '{"reason_code":"dispute","source":"seeded_settlement_history"}',
  now() - interval '4 hours'
from public.protected_payments payment
where payment.request_id = '20000000-0000-0000-0000-000000000107'
on conflict (id) do nothing;

-- A recently completed delivery with no reviews yet powers the live
-- two-sided review demo for both Sarah (customer) and Jade (carrier).
insert into public.delivery_requests (
  id,
  customer_id,
  state,
  pickup_town,
  pickup_postcode,
  destination_town,
  destination_postcode,
  pickup_address,
  destination_address,
  pickup_contact,
  destination_contact,
  earliest_pickup_at,
  delivery_deadline_at,
  proposed_bounty_cents,
  allow_offers,
  required_vehicle_type,
  collection_reference,
  notes,
  declaration_accepted_at,
  published_at,
  created_at,
  updated_at
) values (
  '20000000-0000-0000-0000-000000000105',
  '10000000-0000-0000-0000-000000000001',
  'completed',
  'Byron Bay',
  '2481',
  'Murwillumbah',
  '2484',
  '{"address_line":"Private completed pickup"}',
  '{"address_line":"Private completed destination"}',
  '{"name":"Cape Produce Co","phone":"0400 000 501"}',
  '{"name":"Sarah Morgan","phone":"0400 000 502"}',
  now() - interval '4 days',
  now() - interval '3 days',
  6400,
  true,
  'small_van',
  'PRO-641',
  'Keep produce crates shaded.',
  now() - interval '6 days',
  now() - interval '6 days',
  now() - interval '6 days',
  now() - interval '3 days'
)
on conflict (id) do nothing;

insert into public.delivery_items (
  id,
  request_id,
  name,
  description,
  category,
  quantity,
  quantity_unit,
  approximate_weight_kg,
  declared_value_cents,
  fragile,
  temperature_controlled,
  minimum_temperature_c,
  maximum_temperature_c
) values (
  '21000000-0000-0000-0000-000000000105',
  '20000000-0000-0000-0000-000000000105',
  'Farm produce crates',
  'Four stackable crates of local produce.',
  'groceries',
  4,
  'crates',
  28,
  36000,
  false,
  false,
  null,
  null
)
on conflict (id) do nothing;

insert into public.offers (
  id,
  request_id,
  carrier_id,
  planned_trip_id,
  amount_cents,
  message,
  estimated_pickup_at,
  estimated_delivery_at,
  state,
  created_at,
  updated_at
) values (
  '40000000-0000-0000-0000-000000000105',
  '20000000-0000-0000-0000-000000000105',
  '10000000-0000-0000-0000-000000000002',
  null,
  6400,
  'Completed demo delivery awaiting both reviews.',
  now() - interval '4 days',
  now() - interval '3 days',
  'accepted',
  now() - interval '5 days',
  now() - interval '3 days'
)
on conflict (id) do nothing;

insert into public.delivery_events (
  id,
  request_id,
  actor_id,
  event_type,
  from_state,
  to_state,
  metadata,
  idempotency_key,
  created_at
) values (
  '22000000-0000-0000-0000-000000000105',
  '20000000-0000-0000-0000-000000000105',
  '10000000-0000-0000-0000-000000000001',
  'state_transition',
  'delivered_pending_confirmation',
  'completed',
  '{"source":"seeded_review_demo"}',
  gen_random_uuid(),
  now() - interval '3 days'
)
on conflict (id) do nothing;

update auth.users
set confirmation_token = coalesce(confirmation_token, ''),
    recovery_token = coalesce(recovery_token, ''),
    email_change_token_new = coalesce(email_change_token_new, ''),
    email_change = coalesce(email_change, ''),
    email_change_token_current = coalesce(email_change_token_current, ''),
    phone_change = coalesce(phone_change, ''),
    phone_change_token = coalesce(phone_change_token, ''),
    reauthentication_token = coalesce(reauthentication_token, '')
where id between
  '10000000-0000-0000-0000-000000000001'::uuid
  and '10000000-0000-0000-0000-000000000006'::uuid;

insert into auth.identities (
  provider_id,
  user_id,
  identity_data,
  provider,
  last_sign_in_at,
  created_at,
  updated_at
)
select
  user_record.email,
  user_record.id,
  jsonb_build_object(
    'sub', user_record.id::text,
    'email', user_record.email,
    'email_verified', true
  ),
  'email',
  now(),
  now(),
  now()
from auth.users user_record
where user_record.id between
  '10000000-0000-0000-0000-000000000001'::uuid
  and '10000000-0000-0000-0000-000000000006'::uuid
on conflict (provider_id, provider) do nothing;

insert into public.user_roles (user_id, role)
values
  ('10000000-0000-0000-0000-000000000002', 'carrier'),
  ('10000000-0000-0000-0000-000000000003', 'customer'),
  ('10000000-0000-0000-0000-000000000004', 'customer'),
  ('10000000-0000-0000-0000-000000000005', 'carrier'),
  ('10000000-0000-0000-0000-000000000006', 'administrator')
on conflict do nothing;

insert into public.delivery_requests (
  id,
  customer_id,
  state,
  pickup_town,
  pickup_postcode,
  destination_town,
  destination_postcode,
  pickup_address,
  destination_address,
  pickup_contact,
  destination_contact,
  earliest_pickup_at,
  delivery_deadline_at,
  proposed_bounty_cents,
  allow_offers,
  required_vehicle_type,
  collection_reference,
  notes,
  declaration_accepted_at,
  published_at,
  created_at
) values
  (
    '20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    'open',
    'Surfers Paradise',
    '4217',
    'Murwillumbah',
    '2484',
    '{"address_line":"18 Marine Parade"}',
    '{"address_line":"42 Main Street"}',
    '{"name":"Coastal Seafood Supply","phone":"0400 111 222"}',
    '{"name":"Sarah Morgan","phone":"0400 333 444"}',
    ((current_date + 1 + time '07:30') at time zone 'Australia/Sydney'),
    ((current_date + 1 + time '14:00') at time zone 'Australia/Sydney'),
    8500,
    true,
    'small_van',
    'SEA-2048',
    'Collect from the rear cold-room entrance.',
    now(),
    now(),
    now() - interval '5 minutes'
  ),
  (
    '20000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000003',
    'open',
    'Surfers Paradise',
    '4217',
    'Murwillumbah',
    '2484',
    '{"address_line":"9 Supply Lane"}',
    '{"address_line":"16 Commercial Road"}',
    '{"name":"Sunrise Wholesale Bakery","phone":"0400 555 101"}',
    '{"name":"Northern Table Restaurant","phone":"0400 555 102"}',
    ((current_date + 1 + time '08:00') at time zone 'Australia/Sydney'),
    ((current_date + 1 + time '15:30') at time zone 'Australia/Sydney'),
    4500,
    true,
    'small_van',
    'BAK-771',
    'Six dry cartons; keep upright.',
    now(),
    now(),
    now() - interval '12 minutes'
  ),
  (
    '20000000-0000-0000-0000-000000000003',
    '10000000-0000-0000-0000-000000000004',
    'open',
    'Gold Coast',
    '4217',
    'Murwillumbah',
    '2484',
    '{"address_line":"31 Market Street"}',
    '{"address_line":"5 River View"}',
    '{"name":"Coast Blooms","phone":"0400 555 201"}',
    '{"name":"Alex Chen","phone":"0400 555 202"}',
    ((current_date + 1 + time '08:30') at time zone 'Australia/Sydney'),
    ((current_date + 1 + time '16:00') at time zone 'Australia/Sydney'),
    6000,
    true,
    'small_van',
    'FLR-118',
    'Fresh flowers in water-safe crates.',
    now(),
    now(),
    now() - interval '18 minutes'
  ),
  (
    '20000000-0000-0000-0000-000000000004',
    '10000000-0000-0000-0000-000000000003',
    'open',
    'Gold Coast',
    '4217',
    'Murwillumbah',
    '2484',
    '{"address_line":"52 Distribution Drive"}',
    '{"address_line":"16 Commercial Road"}',
    '{"name":"Hinterland Meats","phone":"0400 555 301"}',
    '{"name":"Northern Table Restaurant","phone":"0400 555 302"}',
    ((current_date + 1 + time '07:00') at time zone 'Australia/Sydney'),
    ((current_date + 1 + time '13:30') at time zone 'Australia/Sydney'),
    9500,
    true,
    'small_van',
    'MEAT-402',
    'Two sealed cold boxes for kitchen service.',
    now(),
    now(),
    now() - interval '24 minutes'
  ),
  (
    '20000000-0000-0000-0000-000000000005',
    '10000000-0000-0000-0000-000000000001',
    'open',
    'Gold Coast',
    '4217',
    'Murwillumbah',
    '2484',
    '{"address_line":"7 Expo Court"}',
    '{"address_line":"88 Queensland Road"}',
    '{"name":"Coastal Event Hire","phone":"0400 555 401"}',
    '{"name":"Sarah Morgan","phone":"0400 555 402"}',
    ((current_date + 1 + time '09:00') at time zone 'Australia/Sydney'),
    ((current_date + 1 + time '17:00') at time zone 'Australia/Sydney'),
    11000,
    true,
    'small_van',
    'EVT-903',
    'Folded table linen and two lighting cases.',
    now(),
    now(),
    now() - interval '31 minutes'
  ),
  (
    '20000000-0000-0000-0000-000000000006',
    '10000000-0000-0000-0000-000000000004',
    'open',
    'Gold Coast',
    '4217',
    'Murwillumbah',
    '2484',
    '{"address_line":"110 Trade Centre Way"}',
    '{"address_line":"23 Quarry Road"}',
    '{"name":"Gold Coast Trade Supply","phone":"0400 555 501"}',
    '{"name":"Alex Chen","phone":"0400 555 502"}',
    ((current_date + 1 + time '08:00') at time zone 'Australia/Sydney'),
    ((current_date + 1 + time '18:00') at time zone 'Australia/Sydney'),
    7000,
    true,
    'small_van',
    'HDW-660',
    'Four labelled trade cartons; no dangerous goods.',
    now(),
    now(),
    now() - interval '38 minutes'
  )
on conflict (id) do update
set earliest_pickup_at = excluded.earliest_pickup_at,
    delivery_deadline_at = excluded.delivery_deadline_at
where public.delivery_requests.state = 'open';

insert into public.delivery_items (
  id,
  request_id,
  name,
  description,
  category,
  quantity,
  quantity_unit,
  approximate_weight_kg,
  declared_value_cents,
  fragile,
  temperature_controlled,
  minimum_temperature_c,
  maximum_temperature_c
) values
  (
    '21000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    'Restaurant seafood order',
    'Three sealed cartons of fresh seafood.',
    'seafood',
    3,
    'cartons',
    24,
    68000,
    false,
    true,
    0,
    5
  ),
  (
    '21000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000002',
    'Bakery supply cartons',
    'Dry bakery ingredients and paper packaging.',
    'groceries',
    6,
    'cartons',
    32,
    42000,
    false,
    false,
    null,
    null
  ),
  (
    '21000000-0000-0000-0000-000000000003',
    '20000000-0000-0000-0000-000000000003',
    'Florist stock collection',
    'Fresh flower buckets and wrapping supplies.',
    'other',
    8,
    'crates',
    18,
    54000,
    true,
    false,
    null,
    null
  ),
  (
    '21000000-0000-0000-0000-000000000004',
    '20000000-0000-0000-0000-000000000004',
    'Butcher cold-box order',
    'Sealed cartons for restaurant service.',
    'meat',
    2,
    'cold boxes',
    38,
    92000,
    false,
    true,
    0,
    5
  ),
  (
    '21000000-0000-0000-0000-000000000005',
    '20000000-0000-0000-0000-000000000005',
    'Event hire equipment',
    'Table linen and compact lighting cases.',
    'general',
    4,
    'cases',
    46,
    125000,
    true,
    false,
    null,
    null
  ),
  (
    '21000000-0000-0000-0000-000000000006',
    '20000000-0000-0000-0000-000000000006',
    'Hardware trade order',
    'Fasteners, fittings and boxed hand tools.',
    'general',
    4,
    'cartons',
    55,
    76000,
    false,
    false,
    null,
    null
  )
on conflict (id) do nothing;

insert into public.planned_trips (
  id,
  carrier_id,
  origin_town,
  origin_postcode,
  destination_town,
  destination_postcode,
  departure_window_start,
  departure_window_end,
  expected_arrival_at,
  vehicle_type,
  available_weight_kg,
  cargo_space,
  refrigerated,
  insulated,
  maximum_detour_km,
  accepted_categories
) values
  (
    '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002',
    'Surfers Paradise',
    '4217',
    'Murwillumbah',
    '2484',
    ((current_date + 1 + time '08:00') at time zone 'Australia/Sydney'),
    ((current_date + 1 + time '11:00') at time zone 'Australia/Sydney'),
    ((current_date + 1 + time '13:00') at time zone 'Australia/Sydney'),
    'small_van',
    180,
    'medium',
    true,
    true,
    15,
    array['general','groceries','meat','seafood','other']::public.item_category[]
  ),
  (
    '30000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000005',
    'Surfers Paradise',
    '4217',
    'Murwillumbah',
    '2484',
    ((current_date + 1 + time '07:30') at time zone 'Australia/Sydney'),
    ((current_date + 1 + time '10:30') at time zone 'Australia/Sydney'),
    ((current_date + 1 + time '12:30') at time zone 'Australia/Sydney'),
    'small_van',
    220,
    'large',
    true,
    true,
    20,
    array['general','groceries','meat','seafood','other']::public.item_category[]
  )
on conflict (id) do update
set departure_window_start = excluded.departure_window_start,
    departure_window_end = excluded.departure_window_end,
    expected_arrival_at = excluded.expected_arrival_at;

insert into public.offers (
  id,
  request_id,
  carrier_id,
  planned_trip_id,
  amount_cents,
  message,
  estimated_pickup_at,
  estimated_delivery_at,
  state
) values (
  '40000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  '30000000-0000-0000-0000-000000000001',
  7900,
  'I have chilled capacity and can collect before breakfast service.',
  ((current_date + 1 + time '08:00') at time zone 'Australia/Sydney'),
  ((current_date + 1 + time '12:30') at time zone 'Australia/Sydney'),
  'pending'
)
on conflict (id) do update
set estimated_pickup_at = excluded.estimated_pickup_at,
    estimated_delivery_at = excluded.estimated_delivery_at
where public.offers.state = 'pending';

-- Verified fallback carrier offer used by Operations recovery demos. It stays
-- declined until an administrator explicitly reassigns the delivery.
insert into public.offers (
  id,
  request_id,
  carrier_id,
  planned_trip_id,
  amount_cents,
  message,
  estimated_pickup_at,
  estimated_delivery_at,
  state
) values (
  '40000000-0000-0000-0000-000000000002',
  '20000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000005',
  '30000000-0000-0000-0000-000000000002',
  8200,
  'Backup refrigerated capacity available for Operations recovery.',
  ((current_date + 1 + time '08:30') at time zone 'Australia/Sydney'),
  ((current_date + 1 + time '13:00') at time zone 'Australia/Sydney'),
  'declined'
)
on conflict (id) do nothing;

delete from public.notifications
where dedupe_key = 'offer-created:40000000-0000-0000-0000-000000000002';

insert into public.delivery_events (
  id,
  request_id,
  actor_id,
  event_type,
  from_state,
  to_state,
  metadata,
  idempotency_key,
  created_at
)
select
  ('22000000-0000-0000-0000-' || lpad(row_number() over ()::text, 12, '0'))::uuid,
  request.id,
  request.customer_id,
  'state_transition',
  'draft'::public.delivery_state,
  'open'::public.delivery_state,
  '{"source":"seeded_demo"}'::jsonb,
  gen_random_uuid(),
  request.published_at
from public.delivery_requests request
where request.id between
  '20000000-0000-0000-0000-000000000001'::uuid
  and '20000000-0000-0000-0000-000000000006'::uuid
on conflict (id) do nothing;

insert into public.delivery_requests (
  id,
  customer_id,
  state,
  pickup_town,
  pickup_postcode,
  destination_town,
  destination_postcode,
  pickup_address,
  destination_address,
  pickup_contact,
  destination_contact,
  earliest_pickup_at,
  delivery_deadline_at,
  proposed_bounty_cents,
  allow_offers,
  required_vehicle_type,
  declaration_accepted_at,
  published_at,
  created_at,
  updated_at
) values
  (
    '20000000-0000-0000-0000-000000000101',
    '10000000-0000-0000-0000-000000000001',
    'completed',
    'Gold Coast',
    '4217',
    'Murwillumbah',
    '2484',
    '{"address_line":"Private historical pickup"}',
    '{"address_line":"Private historical destination"}',
    '{"name":"Demo supplier","phone":"0400 000 101"}',
    '{"name":"Sarah Morgan","phone":"0400 000 102"}',
    now() - interval '62 days',
    now() - interval '61 days',
    7200,
    true,
    'small_van',
    now() - interval '64 days',
    now() - interval '64 days',
    now() - interval '64 days',
    now() - interval '61 days'
  ),
  (
    '20000000-0000-0000-0000-000000000102',
    '10000000-0000-0000-0000-000000000003',
    'completed',
    'Gold Coast',
    '4217',
    'Mullumbimby',
    '2482',
    '{"address_line":"Private historical pickup"}',
    '{"address_line":"Private historical destination"}',
    '{"name":"Demo wholesaler","phone":"0400 000 201"}',
    '{"name":"Northern Table Restaurant","phone":"0400 000 202"}',
    now() - interval '48 days',
    now() - interval '47 days',
    8800,
    true,
    'small_van',
    now() - interval '50 days',
    now() - interval '50 days',
    now() - interval '50 days',
    now() - interval '47 days'
  ),
  (
    '20000000-0000-0000-0000-000000000103',
    '10000000-0000-0000-0000-000000000001',
    'completed',
    'Tweed Heads',
    '2485',
    'Murwillumbah',
    '2484',
    '{"address_line":"Private historical pickup"}',
    '{"address_line":"Private historical destination"}',
    '{"name":"Demo merchant","phone":"0400 000 301"}',
    '{"name":"Sarah Morgan","phone":"0400 000 302"}',
    now() - interval '34 days',
    now() - interval '33 days',
    5200,
    true,
    'small_van',
    now() - interval '36 days',
    now() - interval '36 days',
    now() - interval '36 days',
    now() - interval '33 days'
  ),
  (
    '20000000-0000-0000-0000-000000000104',
    '10000000-0000-0000-0000-000000000004',
    'completed',
    'Gold Coast',
    '4217',
    'Ballina',
    '2478',
    '{"address_line":"Private historical pickup"}',
    '{"address_line":"Private historical destination"}',
    '{"name":"Demo supplier","phone":"0400 000 401"}',
    '{"name":"Alex Chen","phone":"0400 000 402"}',
    now() - interval '20 days',
    now() - interval '19 days',
    9900,
    true,
    'small_van',
    now() - interval '22 days',
    now() - interval '22 days',
    now() - interval '22 days',
    now() - interval '19 days'
  )
on conflict (id) do nothing;

insert into public.offers (
  id,
  request_id,
  carrier_id,
  planned_trip_id,
  amount_cents,
  message,
  estimated_pickup_at,
  estimated_delivery_at,
  state,
  created_at,
  updated_at
) values
  (
    '40000000-0000-0000-0000-000000000101',
    '20000000-0000-0000-0000-000000000101',
    '10000000-0000-0000-0000-000000000002',
    null,
    7200,
    'Completed demo delivery.',
    now() - interval '62 days',
    now() - interval '61 days',
    'accepted',
    now() - interval '63 days',
    now() - interval '61 days'
  ),
  (
    '40000000-0000-0000-0000-000000000102',
    '20000000-0000-0000-0000-000000000102',
    '10000000-0000-0000-0000-000000000002',
    null,
    8800,
    'Completed demo delivery.',
    now() - interval '48 days',
    now() - interval '47 days',
    'accepted',
    now() - interval '49 days',
    now() - interval '47 days'
  ),
  (
    '40000000-0000-0000-0000-000000000103',
    '20000000-0000-0000-0000-000000000103',
    '10000000-0000-0000-0000-000000000005',
    null,
    5200,
    'Completed demo delivery.',
    now() - interval '34 days',
    now() - interval '33 days',
    'accepted',
    now() - interval '35 days',
    now() - interval '33 days'
  ),
  (
    '40000000-0000-0000-0000-000000000104',
    '20000000-0000-0000-0000-000000000104',
    '10000000-0000-0000-0000-000000000005',
    null,
    9900,
    'Completed demo delivery.',
    now() - interval '20 days',
    now() - interval '19 days',
    'accepted',
    now() - interval '21 days',
    now() - interval '19 days'
  )
on conflict (id) do nothing;

insert into public.delivery_events (
  id,
  request_id,
  actor_id,
  event_type,
  from_state,
  to_state,
  metadata,
  idempotency_key,
  created_at
) values
  (
    '22000000-0000-0000-0000-000000000101',
    '20000000-0000-0000-0000-000000000101',
    '10000000-0000-0000-0000-000000000001',
    'state_transition',
    'delivered_pending_confirmation',
    'completed',
    '{"source":"seeded_history"}',
    gen_random_uuid(),
    now() - interval '61 days'
  ),
  (
    '22000000-0000-0000-0000-000000000102',
    '20000000-0000-0000-0000-000000000102',
    '10000000-0000-0000-0000-000000000003',
    'state_transition',
    'delivered_pending_confirmation',
    'completed',
    '{"source":"seeded_history"}',
    gen_random_uuid(),
    now() - interval '47 days'
  ),
  (
    '22000000-0000-0000-0000-000000000103',
    '20000000-0000-0000-0000-000000000103',
    '10000000-0000-0000-0000-000000000001',
    'state_transition',
    'delivered_pending_confirmation',
    'completed',
    '{"source":"seeded_history"}',
    gen_random_uuid(),
    now() - interval '33 days'
  ),
  (
    '22000000-0000-0000-0000-000000000104',
    '20000000-0000-0000-0000-000000000104',
    '10000000-0000-0000-0000-000000000004',
    'state_transition',
    'delivered_pending_confirmation',
    'completed',
    '{"source":"seeded_history"}',
    gen_random_uuid(),
    now() - interval '19 days'
  )
on conflict (id) do nothing;

-- Imported, auditable pre-ONYA history lets the demo show how a carrier
-- crosses the 25-delivery threshold without manufacturing dozens of current
-- marketplace jobs. Live completion, dispute and review data is still included
-- by the server-side eligibility calculation.
insert into public.carrier_performance_history (
  carrier_id,
  completed_deliveries,
  eligible_delivery_attempts,
  last_completed_at,
  source_note
) values (
  '10000000-0000-0000-0000-000000000002',
  21,
  21,
  now() - interval '62 days',
  'Demo import of verified regional delivery history before ONYA onboarding.'
)
on conflict (carrier_id) do update
set completed_deliveries = excluded.completed_deliveries,
    eligible_delivery_attempts = excluded.eligible_delivery_attempts,
    last_completed_at = excluded.last_completed_at,
    source_note = excluded.source_note;

insert into public.reviews (
  id,
  request_id,
  reviewer_id,
  reviewee_id,
  subject_role,
  overall_rating,
  body,
  tags,
  publication_state,
  created_at,
  published_at
) values
  (
    '50000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000101',
    '10000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002',
    'carrier',
    5,
    'Kept me updated and handled everything carefully.',
    array['On time','Great communication','Handled carefully'],
    'published',
    now() - interval '60 days',
    now() - interval '46 days'
  ),
  (
    '50000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000101',
    '10000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000001',
    'customer',
    5,
    'Clear instructions and everything was ready at pickup.',
    array['Ready at pickup','Clear instructions'],
    'published',
    now() - interval '60 days',
    now() - interval '46 days'
  ),
  (
    '50000000-0000-0000-0000-000000000003',
    '20000000-0000-0000-0000-000000000102',
    '10000000-0000-0000-0000-000000000003',
    '10000000-0000-0000-0000-000000000002',
    'carrier',
    4,
    'Reliable run and good communication with our kitchen team.',
    array['Great communication','On time'],
    'published',
    now() - interval '46 days',
    now() - interval '32 days'
  ),
  (
    '50000000-0000-0000-0000-000000000004',
    '20000000-0000-0000-0000-000000000102',
    '10000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000003',
    'customer',
    5,
    'Staff were organised and the order details were accurate.',
    array['Ready at pickup','Item as described'],
    'published',
    now() - interval '46 days',
    now() - interval '32 days'
  ),
  (
    '50000000-0000-0000-0000-000000000005',
    '20000000-0000-0000-0000-000000000103',
    '10000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000005',
    'carrier',
    5,
    'Friendly, careful and right on time.',
    array['On time','Handled carefully'],
    'published',
    now() - interval '32 days',
    now() - interval '18 days'
  ),
  (
    '50000000-0000-0000-0000-000000000006',
    '20000000-0000-0000-0000-000000000103',
    '10000000-0000-0000-0000-000000000005',
    '10000000-0000-0000-0000-000000000001',
    'customer',
    5,
    'Quick handoff, accurate description and easy to contact.',
    array['Clear instructions','Item as described'],
    'published',
    now() - interval '32 days',
    now() - interval '18 days'
  ),
  (
    '50000000-0000-0000-0000-000000000007',
    '20000000-0000-0000-0000-000000000104',
    '10000000-0000-0000-0000-000000000004',
    '10000000-0000-0000-0000-000000000005',
    'carrier',
    5,
    'Excellent updates and a smooth delivery.',
    array['Great communication','On time'],
    'published',
    now() - interval '18 days',
    now() - interval '4 days'
  ),
  (
    '50000000-0000-0000-0000-000000000008',
    '20000000-0000-0000-0000-000000000104',
    '10000000-0000-0000-0000-000000000005',
    '10000000-0000-0000-0000-000000000004',
    'customer',
    4,
    'Helpful customer and the collection details were clear.',
    array['Clear instructions'],
    'published',
    now() - interval '18 days',
    now() - interval '4 days'
  ),
  (
    '50000000-0000-0000-0000-000000000009',
    '20000000-0000-0000-0000-000000000108',
    '10000000-0000-0000-0000-000000000003',
    '10000000-0000-0000-0000-000000000002',
    'carrier',
    5,
    'Cold-chain handoff was precise and the delivery arrived in excellent condition.',
    array['On time','Great communication','Handled carefully'],
    'published',
    now() - interval '5 days',
    now() - interval '4 days'
  )
on conflict (id) do nothing;

insert into public.delivery_assignments (
  request_id,
  offer_id,
  customer_id,
  carrier_id,
  assigned_at
) values
  ('20000000-0000-0000-0000-000000000101', '40000000-0000-0000-0000-000000000101', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', now() - interval '63 days'),
  ('20000000-0000-0000-0000-000000000102', '40000000-0000-0000-0000-000000000102', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', now() - interval '49 days'),
  ('20000000-0000-0000-0000-000000000103', '40000000-0000-0000-0000-000000000103', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', now() - interval '35 days'),
  ('20000000-0000-0000-0000-000000000104', '40000000-0000-0000-0000-000000000104', '10000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000005', now() - interval '21 days'),
  ('20000000-0000-0000-0000-000000000105', '40000000-0000-0000-0000-000000000105', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', now() - interval '5 days')
on conflict (request_id) do nothing;

insert into public.protected_payments (
  request_id,
  provider,
  provider_reference,
  state,
  amount_cents,
  platform_fee_cents,
  carrier_earning_cents,
  authorised_at,
  released_at
) values
  ('20000000-0000-0000-0000-000000000101', 'development', 'seed_101', 'released', 7200, 720, 6480, now() - interval '63 days', now() - interval '61 days'),
  ('20000000-0000-0000-0000-000000000102', 'development', 'seed_102', 'released', 8800, 880, 7920, now() - interval '49 days', now() - interval '47 days'),
  ('20000000-0000-0000-0000-000000000103', 'development', 'seed_103', 'released', 5200, 520, 4680, now() - interval '35 days', now() - interval '33 days'),
  ('20000000-0000-0000-0000-000000000104', 'development', 'seed_104', 'released', 9900, 990, 8910, now() - interval '21 days', now() - interval '19 days'),
  ('20000000-0000-0000-0000-000000000105', 'development', 'seed_105', 'released', 6400, 640, 5760, now() - interval '5 days', now() - interval '3 days')
on conflict (request_id) do nothing;

insert into public.delivery_verifications (
  request_id,
  pickup_pin_digest,
  delivery_pin_digest,
  pickup_verified_at,
  delivery_verified_at
) values
  ('20000000-0000-0000-0000-000000000101', encode(extensions.digest('2468', 'sha256'), 'hex'), encode(extensions.digest('8642', 'sha256'), 'hex'), now() - interval '62 days', now() - interval '61 days'),
  ('20000000-0000-0000-0000-000000000102', encode(extensions.digest('2468', 'sha256'), 'hex'), encode(extensions.digest('8642', 'sha256'), 'hex'), now() - interval '48 days', now() - interval '47 days'),
  ('20000000-0000-0000-0000-000000000103', encode(extensions.digest('2468', 'sha256'), 'hex'), encode(extensions.digest('8642', 'sha256'), 'hex'), now() - interval '34 days', now() - interval '33 days'),
  ('20000000-0000-0000-0000-000000000104', encode(extensions.digest('2468', 'sha256'), 'hex'), encode(extensions.digest('8642', 'sha256'), 'hex'), now() - interval '20 days', now() - interval '19 days'),
  ('20000000-0000-0000-0000-000000000105', encode(extensions.digest('2468', 'sha256'), 'hex'), encode(extensions.digest('8642', 'sha256'), 'hex'), now() - interval '4 days', now() - interval '3 days')
on conflict (request_id) do nothing;

insert into public.delivery_messages (
  request_id,
  sender_id,
  message_type,
  body,
  created_at
) values
  ('20000000-0000-0000-0000-000000000105', null, 'system', 'Delivery completed. Both participants can now leave a blind review.', now() - interval '3 days')
on conflict (id) do nothing;

-- A live, accepted delivery powers the carrier RUN cockpit and proves the
-- workspace/navigation path independently from the six open marketplace jobs.
insert into public.delivery_requests (
  id,
  customer_id,
  state,
  pickup_town,
  pickup_postcode,
  destination_town,
  destination_postcode,
  pickup_address,
  destination_address,
  pickup_contact,
  destination_contact,
  earliest_pickup_at,
  delivery_deadline_at,
  proposed_bounty_cents,
  allow_offers,
  required_vehicle_type,
  collection_reference,
  notes,
  declaration_accepted_at,
  published_at,
  created_at,
  updated_at
) values (
  '20000000-0000-0000-0000-000000000106',
  '10000000-0000-0000-0000-000000000003',
  'accepted',
  'Gold Coast',
  '4217',
  'Murwillumbah',
  '2484',
  '{"address_line":"4 Marina Cold Store, Southport QLD 4215"}',
  '{"address_line":"16 Commercial Road, Murwillumbah NSW 2484"}',
  '{"name":"Marina Fresh Logistics","phone":"0400 000 601"}',
  '{"name":"Northern Table Restaurant","phone":"0400 000 602"}',
  ((current_date + 1 + time '08:15') at time zone 'Australia/Sydney'),
  ((current_date + 1 + time '12:40') at time zone 'Australia/Sydney'),
  7900,
  false,
  'small_van',
  'RUN-027',
  'Collect from bay three. Keep cartons between 0 and 5°C.',
  now() - interval '1 day',
  now() - interval '1 day',
  now() - interval '1 day',
  now()
)
on conflict (id) do nothing;

insert into public.delivery_items (
  id,
  request_id,
  name,
  description,
  category,
  quantity,
  quantity_unit,
  approximate_weight_kg,
  declared_value_cents,
  fragile,
  temperature_controlled,
  minimum_temperature_c,
  maximum_temperature_c
) values (
  '21000000-0000-0000-0000-000000000106',
  '20000000-0000-0000-0000-000000000106',
  'Morning seafood consignment',
  'Six sealed cartons for the restaurant lunch service.',
  'seafood',
  6,
  'cartons',
  24,
  68000,
  false,
  true,
  0,
  5
)
on conflict (id) do nothing;

insert into public.offers (
  id,
  request_id,
  carrier_id,
  planned_trip_id,
  amount_cents,
  message,
  estimated_pickup_at,
  estimated_delivery_at,
  state,
  created_at,
  updated_at
) values (
  '40000000-0000-0000-0000-000000000106',
  '20000000-0000-0000-0000-000000000106',
  '10000000-0000-0000-0000-000000000002',
  '30000000-0000-0000-0000-000000000001',
  7900,
  'Chilled space confirmed for the morning run.',
  ((current_date + 1 + time '08:15') at time zone 'Australia/Sydney'),
  ((current_date + 1 + time '12:40') at time zone 'Australia/Sydney'),
  'accepted',
  now() - interval '20 hours',
  now()
)
on conflict (id) do nothing;

insert into public.delivery_assignments (
  request_id,
  offer_id,
  customer_id,
  carrier_id,
  assigned_at
) values (
  '20000000-0000-0000-0000-000000000106',
  '40000000-0000-0000-0000-000000000106',
  '10000000-0000-0000-0000-000000000003',
  '10000000-0000-0000-0000-000000000002',
  now() - interval '19 hours'
)
on conflict (request_id) do nothing;

insert into public.protected_payments (
  request_id,
  provider,
  provider_reference,
  state,
  amount_cents,
  platform_fee_cents,
  carrier_earning_cents,
  authorised_at
) values (
  '20000000-0000-0000-0000-000000000106',
  'development',
  'seed_live_run_106',
  'authorised',
  7900,
  790,
  7110,
  now() - interval '19 hours'
)
on conflict (request_id) do nothing;

insert into public.delivery_verifications (
  request_id,
  pickup_pin_digest,
  delivery_pin_digest
) values (
  '20000000-0000-0000-0000-000000000106',
  encode(extensions.digest('2468', 'sha256'), 'hex'),
  encode(extensions.digest('8642', 'sha256'), 'hex')
)
on conflict (request_id) do nothing;

insert into public.current_delivery_locations (
  request_id,
  carrier_id,
  latitude,
  longitude,
  eta_minutes,
  updated_at
) values (
  '20000000-0000-0000-0000-000000000106',
  '10000000-0000-0000-0000-000000000002',
  -27.9726,
  153.4150,
  18,
  now()
)
on conflict (request_id) do update
set latitude = excluded.latitude,
    longitude = excluded.longitude,
    eta_minutes = excluded.eta_minutes,
    updated_at = excluded.updated_at;

insert into public.delivery_events (
  id,
  request_id,
  actor_id,
  event_type,
  from_state,
  to_state,
  metadata,
  idempotency_key,
  created_at
) values (
  '22000000-0000-0000-0000-000000000106',
  '20000000-0000-0000-0000-000000000106',
  '10000000-0000-0000-0000-000000000003',
  'state_transition',
  'payment_required',
  'accepted',
  '{"source":"seeded_live_run"}',
  '62000000-0000-0000-0000-000000000106',
  now() - interval '19 hours'
)
on conflict (id) do nothing;

insert into public.delivery_messages (
  id,
  request_id,
  sender_id,
  message_type,
  body,
  created_at
) values (
  '63000000-0000-0000-0000-000000000106',
  '20000000-0000-0000-0000-000000000106',
  null,
  'system',
  'Protected payment authorised. Pickup workspace is ready.',
  now() - interval '19 hours'
)
on conflict (id) do nothing;

insert into public.delivery_evidence (
  id,
  request_id,
  uploader_id,
  stage,
  evidence_type,
  temperature_c,
  note,
  captured_at
) values (
  '64000000-0000-0000-0000-000000000106',
  '20000000-0000-0000-0000-000000000106',
  '10000000-0000-0000-0000-000000000002',
  'pickup',
  'temperature',
  3.4,
  'Pre-cooled cargo bay checked before collection.',
  now() - interval '12 minutes'
)
on conflict (id) do nothing;

insert into public.carrier_verifications (
  carrier_id,
  status,
  verified_at
) values
  (
    '10000000-0000-0000-0000-000000000002',
    'not_started',
    null
  ),
  (
    '10000000-0000-0000-0000-000000000005',
    'verified',
    now() - interval '45 days'
  )
on conflict (carrier_id) do nothing;

-- A separate disputed delivery powers the administrator resolution console
-- without consuming the live active-run demo.
insert into public.delivery_requests (
  id,
  customer_id,
  state,
  pickup_town,
  pickup_postcode,
  destination_town,
  destination_postcode,
  pickup_address,
  destination_address,
  pickup_contact,
  destination_contact,
  earliest_pickup_at,
  delivery_deadline_at,
  proposed_bounty_cents,
  allow_offers,
  required_vehicle_type,
  collection_reference,
  notes,
  declaration_accepted_at,
  published_at,
  created_at,
  updated_at
) values (
  '20000000-0000-0000-0000-000000000107',
  '10000000-0000-0000-0000-000000000004',
  'disputed',
  'Byron Bay',
  '2481',
  'Tweed Heads',
  '2485',
  '{"address_line":"21 Sunrise Lane, Byron Bay NSW 2481"}',
  '{"address_line":"8 Wharf Street, Tweed Heads NSW 2485"}',
  '{"name":"Byron Event Kitchen","phone":"0400 000 701"}',
  '{"name":"Alex Chen","phone":"0400 000 702"}',
  now() - interval '6 hours',
  now() - interval '1 hour',
  11800,
  false,
  'small_van',
  'CASE-107',
  'Chilled catering trays. Maintain between 2 and 5°C.',
  now() - interval '2 days',
  now() - interval '2 days',
  now() - interval '2 days',
  now() - interval '45 minutes'
)
on conflict (id) do nothing;

insert into public.delivery_items (
  id,
  request_id,
  name,
  description,
  category,
  quantity,
  quantity_unit,
  approximate_weight_kg,
  declared_value_cents,
  fragile,
  temperature_controlled,
  minimum_temperature_c,
  maximum_temperature_c
) values (
  '21000000-0000-0000-0000-000000000107',
  '20000000-0000-0000-0000-000000000107',
  'Chilled catering trays',
  'Eight sealed trays for an evening event.',
  'groceries',
  8,
  'trays',
  31,
  54000,
  false,
  true,
  2,
  5
)
on conflict (id) do nothing;

insert into public.offers (
  id,
  request_id,
  carrier_id,
  planned_trip_id,
  amount_cents,
  message,
  estimated_pickup_at,
  estimated_delivery_at,
  state,
  created_at,
  updated_at
) values (
  '40000000-0000-0000-0000-000000000107',
  '20000000-0000-0000-0000-000000000107',
  '10000000-0000-0000-0000-000000000005',
  '30000000-0000-0000-0000-000000000002',
  11800,
  'Refrigerated space confirmed.',
  now() - interval '6 hours',
  now() - interval '2 hours',
  'accepted',
  now() - interval '1 day',
  now() - interval '45 minutes'
)
on conflict (id) do nothing;

insert into public.delivery_assignments (
  request_id,
  offer_id,
  customer_id,
  carrier_id,
  assigned_at
) values (
  '20000000-0000-0000-0000-000000000107',
  '40000000-0000-0000-0000-000000000107',
  '10000000-0000-0000-0000-000000000004',
  '10000000-0000-0000-0000-000000000005',
  now() - interval '1 day'
)
on conflict (request_id) do nothing;

insert into public.protected_payments (
  request_id,
  provider,
  provider_reference,
  state,
  amount_cents,
  platform_fee_cents,
  carrier_earning_cents,
  authorised_at
) values (
  '20000000-0000-0000-0000-000000000107',
  'development',
  'seed_dispute_107',
  'authorised',
  11800,
  1180,
  10620,
  now() - interval '1 day'
)
on conflict (request_id) do nothing;

insert into public.delivery_verifications (
  request_id,
  pickup_pin_digest,
  delivery_pin_digest,
  pickup_verified_at
) values (
  '20000000-0000-0000-0000-000000000107',
  encode(extensions.digest('1357', 'sha256'), 'hex'),
  encode(extensions.digest('7531', 'sha256'), 'hex'),
  now() - interval '5 hours'
)
on conflict (request_id) do nothing;

insert into public.delivery_evidence (
  id,
  request_id,
  uploader_id,
  stage,
  evidence_type,
  temperature_c,
  note,
  captured_at
) values (
  '64000000-0000-0000-0000-000000000107',
  '20000000-0000-0000-0000-000000000107',
  '10000000-0000-0000-0000-000000000005',
  'delivery',
  'temperature',
  9.6,
  'Temperature recorded after the customer reported warm trays.',
  now() - interval '55 minutes'
)
on conflict (id) do nothing;

insert into public.delivery_events (
  id,
  request_id,
  actor_id,
  event_type,
  from_state,
  to_state,
  metadata,
  idempotency_key,
  created_at
) values (
  '22000000-0000-0000-0000-000000000107',
  '20000000-0000-0000-0000-000000000107',
  '10000000-0000-0000-0000-000000000004',
  'state_transition',
  'in_transit',
  'disputed',
  '{"reason":"temperature_breach"}',
  '62000000-0000-0000-0000-000000000107',
  now() - interval '45 minutes'
)
on conflict (id) do nothing;

insert into public.delivery_messages (
  id,
  request_id,
  sender_id,
  message_type,
  body,
  created_at
) values
  (
    '63000000-0000-0000-0000-000000000107',
    '20000000-0000-0000-0000-000000000107',
    '10000000-0000-0000-0000-000000000004',
    'user',
    'The trays arrived warm and cannot be served safely.',
    now() - interval '50 minutes'
  ),
  (
    '63000000-0000-0000-0000-000000000108',
    '20000000-0000-0000-0000-000000000107',
    '10000000-0000-0000-0000-000000000005',
    'user',
    'The refrigeration alarm began near Brunswick Heads. I notified the customer immediately.',
    now() - interval '47 minutes'
  )
on conflict (id) do nothing;

insert into public.dispute_cases (
  id,
  request_id,
  opened_by,
  status,
  priority,
  reason_code,
  summary,
  customer_statement,
  carrier_statement,
  created_at,
  updated_at
) values (
  '70000000-0000-0000-0000-000000000107',
  '20000000-0000-0000-0000-000000000107',
  '10000000-0000-0000-0000-000000000004',
  'open',
  'urgent',
  'temperature_breach',
  'Customer reported unsafe product temperature on arrival. Protected payment is paused.',
  'The catering trays arrived warm. The event kitchen rejected them on food-safety grounds.',
  'The refrigeration alarm began late in the run. I contacted the customer and recorded the final temperature.',
  now() - interval '45 minutes',
  now() - interval '45 minutes'
)
on conflict (id) do nothing;

insert into public.dispute_case_events (
  id,
  case_id,
  actor_id,
  event_type,
  note,
  metadata,
  created_at
) values (
  '71000000-0000-0000-0000-000000000107',
  '70000000-0000-0000-0000-000000000107',
  '10000000-0000-0000-0000-000000000004',
  'case_opened',
  'Customer opened a temperature breach dispute.',
  '{"source":"customer_delivery_workspace"}',
  now() - interval '45 minutes'
)
on conflict (id) do nothing;

-- Durable in-app signals for the customer and carrier demo accounts.
insert into public.notifications (
  id,
  user_id,
  notification_type,
  title,
  body,
  request_id,
  action_path,
  dedupe_key,
  read_at,
  created_at
) values
  (
    '72000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002',
    'collection_reminder',
    'Pickup window approaching',
    'Northern Table Restaurant is ready in Gold Coast. Check collection details before leaving.',
    '20000000-0000-0000-0000-000000000106',
    '/deliveries/20000000-0000-0000-0000-000000000106',
    'demo:jade:pickup-106',
    null,
    now() - interval '6 minutes'
  ),
  (
    '72000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000002',
    'matching_trip',
    'A new job fits your run',
    'Gold Coast → Murwillumbah matches your route, vehicle and available capacity.',
    '20000000-0000-0000-0000-000000000001',
    '/marketplace/20000000-0000-0000-0000-000000000001',
    'demo:jade:match-001',
    null,
    now() - interval '18 minutes'
  ),
  (
    '72000000-0000-0000-0000-000000000003',
    '10000000-0000-0000-0000-000000000002',
    'offer_accepted',
    'Your offer was accepted',
    'Gold Coast → Murwillumbah is confirmed and the customer payment is protected.',
    '20000000-0000-0000-0000-000000000106',
    '/deliveries/20000000-0000-0000-0000-000000000106',
    'demo:jade:accepted-106',
    now() - interval '90 minutes',
    now() - interval '2 hours'
  ),
  (
    '72000000-0000-0000-0000-000000000004',
    '10000000-0000-0000-0000-000000000002',
    'review_available',
    'Rate your completed customer',
    'The Byron Bay → Murwillumbah run is closed. Your blind review is ready.',
    '20000000-0000-0000-0000-000000000105',
    '/reviews/20000000-0000-0000-0000-000000000105',
    'demo:jade:review-105',
    null,
    now() - interval '1 day'
  ),
  (
    '72000000-0000-0000-0000-000000000005',
    '10000000-0000-0000-0000-000000000002',
    'verification_update',
    'Cold-chain badge approved',
    'Your refrigerated vehicle evidence passed review and is now visible on eligible offers.',
    null,
    '/verification',
    'demo:jade:verification-approved',
    now() - interval '2 days',
    now() - interval '2 days'
  ),
  (
    '72000000-0000-0000-0000-000000000006',
    '10000000-0000-0000-0000-000000000002',
    'payment_update',
    'Carrier payment released',
    '$85.50 from the Byron Bay run has moved to your recorded earnings.',
    '20000000-0000-0000-0000-000000000105',
    '/deliveries/20000000-0000-0000-0000-000000000105',
    'demo:jade:payout-105',
    now() - interval '3 days',
    now() - interval '3 days'
  ),
  (
    '72000000-0000-0000-0000-000000000007',
    '10000000-0000-0000-0000-000000000001',
    'new_offer',
    'New carrier offer',
    'Jade Wilson offered on Gold Coast → Murwillumbah. Compare timing and trust signals.',
    '20000000-0000-0000-0000-000000000001',
    '/requests/20000000-0000-0000-0000-000000000001/published',
    'demo:sarah:offer-001',
    null,
    now() - interval '9 minutes'
  ),
  (
    '72000000-0000-0000-0000-000000000008',
    '10000000-0000-0000-0000-000000000001',
    'review_available',
    'How did Jade do?',
    'Your Byron Bay → Murwillumbah delivery is complete. Leave a blind review.',
    '20000000-0000-0000-0000-000000000105',
    '/reviews/20000000-0000-0000-0000-000000000105',
    'demo:sarah:review-105',
    null,
    now() - interval '1 day'
  )
on conflict (id) do nothing;

-- Resolved safety history gives the administrator console a complete audit
-- example without leaving a demo marketplace account restricted.
insert into public.account_restrictions (
  id,
  user_id,
  restriction_type,
  reason_code,
  note,
  starts_at,
  expires_at,
  created_by,
  lifted_at,
  lifted_by,
  lifted_note,
  created_at
) values (
  '73000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000005',
  'suspension',
  'verification_failure',
  'Cold-chain insurance evidence required manual confirmation.',
  now() - interval '48 days',
  now() - interval '41 days',
  '10000000-0000-0000-0000-000000000006',
  now() - interval '47 days',
  '10000000-0000-0000-0000-000000000006',
  'Insurer confirmed current cover and the restriction was lifted.',
  now() - interval '48 days'
)
on conflict (id) do nothing;

insert into public.review_moderation_actions (
  id,
  review_id,
  previous_publication_state,
  reason,
  hidden_by,
  hidden_at,
  restored_by,
  restored_at,
  restore_note
) values (
  '74000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-000000000008',
  'published',
  'Review was temporarily hidden while a report was checked.',
  '10000000-0000-0000-0000-000000000006',
  now() - interval '17 days',
  '10000000-0000-0000-0000-000000000006',
  now() - interval '16 days',
  'The report was not substantiated and the review was restored.'
)
on conflict (id) do nothing;

insert into public.audit_logs (
  id,
  administrator_id,
  action_type,
  target_user_id,
  target_review_id,
  note,
  metadata,
  created_at
) values
  (
    '75000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000006',
    'account_suspended',
    '10000000-0000-0000-0000-000000000005',
    null,
    'Cold-chain insurance evidence required manual confirmation.',
    '{"reason_code":"verification_failure","source":"seeded_safety_history"}',
    now() - interval '48 days'
  ),
  (
    '75000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000006',
    'account_restored',
    '10000000-0000-0000-0000-000000000005',
    null,
    'Insurer confirmed current cover and the restriction was lifted.',
    '{"restriction_id":"73000000-0000-0000-0000-000000000001"}',
    now() - interval '47 days'
  ),
  (
    '75000000-0000-0000-0000-000000000003',
    '10000000-0000-0000-0000-000000000006',
    'review_hidden',
    '10000000-0000-0000-0000-000000000004',
    '50000000-0000-0000-0000-000000000008',
    'Review was temporarily hidden while a report was checked.',
    '{"source":"seeded_safety_history"}',
    now() - interval '17 days'
  ),
  (
    '75000000-0000-0000-0000-000000000004',
    '10000000-0000-0000-0000-000000000006',
    'review_restored',
    '10000000-0000-0000-0000-000000000004',
    '50000000-0000-0000-0000-000000000008',
    'The report was not substantiated and the review was restored.',
    '{"publication_state":"published","source":"seeded_safety_history"}',
    now() - interval '16 days'
  )
on conflict (id) do nothing;

-- Historical deliveries are created after the payout bootstrap, so complete
-- their dependent finance records at the end of the seed.
insert into public.payout_holds (
  id,
  payment_id,
  reason_code,
  note,
  held_by,
  held_at
)
select
  '76000000-0000-0000-0000-000000000001',
  payment.id,
  'dispute',
  'Payout is held while the temperature-condition dispute remains open.',
  '10000000-0000-0000-0000-000000000006',
  now() - interval '4 hours'
from public.protected_payments payment
where payment.request_id = '20000000-0000-0000-0000-000000000107'
on conflict (id) do nothing;

insert into public.settlement_events (
  id,
  payment_id,
  event_type,
  amount_cents,
  actor_id,
  provider_reference,
  note,
  metadata,
  created_at
)
select
  ('77000000-0000-0000-0000-' || right(payment.request_id::text, 12))::uuid,
  payment.id,
  'payment_authorised',
  payment.amount_cents,
  null,
  payment.provider_reference,
  'Customer protected payment was authorised.',
  jsonb_build_object('source', 'seeded_settlement_history'),
  payment.authorised_at
from public.protected_payments payment
on conflict (id) do nothing;

insert into public.settlement_events (
  id,
  payment_id,
  event_type,
  amount_cents,
  actor_id,
  provider_reference,
  note,
  metadata,
  created_at
)
select
  ('78000000-0000-0000-0000-' || right(payment.request_id::text, 12))::uuid,
  payment.id,
  'payout_released',
  payment.carrier_paid_cents,
  '10000000-0000-0000-0000-000000000006',
  payment.provider_reference,
  'Carrier earnings were released after verified completion.',
  jsonb_build_object('source', 'seeded_settlement_history'),
  payment.released_at
from public.protected_payments payment
where payment.state = 'released'
  and payment.released_at is not null
on conflict (id) do nothing;

insert into public.settlement_events (
  id,
  payment_id,
  event_type,
  amount_cents,
  actor_id,
  provider_reference,
  note,
  metadata,
  created_at
)
select
  '79000000-0000-0000-0000-000000000107',
  payment.id,
  'hold_placed',
  0,
  '10000000-0000-0000-0000-000000000006',
  payment.provider_reference,
  'Payout is held while the temperature-condition dispute remains open.',
  '{"reason_code":"dispute","source":"seeded_settlement_history"}',
  now() - interval '4 hours'
from public.protected_payments payment
where payment.request_id = '20000000-0000-0000-0000-000000000107'
on conflict (id) do nothing;
-- Business Runs demo workspaces. The customer demo gets a realistic
-- small-business setup; the restaurant demo retains its wholesale route.
-- This must be seeded explicitly because the business-profile backfill
-- migration runs before these demo users and templates exist.
insert into public.business_profiles (owner_id, trading_name, abn) values
  (
    '10000000-0000-0000-0000-000000000001',
    'Sarah Morgan Regional Supply',
    '00000000000'
  ),
  (
    '10000000-0000-0000-0000-000000000003',
    'Northern Table Restaurant',
    '00000000000'
  )
on conflict (owner_id) do nothing;

insert into public.business_suppliers (
  id, owner_id, name, town, postcode, address_line, contact_name, contact_phone,
  category_label
) values
  (
    'b1000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    'Cape Produce Co', 'Gold Coast', '4217', '31 Market Street',
    'Mia Saunders', '0400 140 201', 'FRESH PRODUCE'
  ),
  (
    'b1000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000001',
    'River City Supplies', 'Brisbane', '4000', '88 Trade Coast Drive',
    'Owen Price', '0400 140 202', 'PACKAGING + DRY GOODS'
  ),
  (
    'b1000000-0000-0000-0000-000000000003',
    '10000000-0000-0000-0000-000000000003',
    'Sunrise Wholesale Bakery', 'Gold Coast', '4217', '9 Supply Lane',
    'Priya Shah', '0400 140 203', 'BAKERY'
  )
on conflict (id) do nothing;

insert into public.business_run_templates (
  id, owner_id, supplier_id, name, destination_town, destination_postcode,
  destination_address_line, destination_contact_name, destination_contact_phone,
  item_name, item_description, item_category, quantity, quantity_unit,
  approximate_weight_kg, declared_value_cents, fragile, temperature_controlled,
  minimum_temperature_c, maximum_temperature_c, bounty_cents,
  required_vehicle_type, notes
) values
  (
    'b2000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    'b1000000-0000-0000-0000-000000000001',
    'Mullumbimby Weekly Order', 'Murwillumbah', '2484', '42 Main Street',
    'Sarah Morgan', '0400 333 444', 'Weekly produce order',
    'Eight stackable crates of produce for weekly service.', 'groceries',
    8, 'crates', 52, 92000, false, true, 2, 6, 8400, 'small_van',
    'Use the loading bay. Keep chilled and upright.'
  ),
  (
    'b2000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000001',
    'b1000000-0000-0000-0000-000000000002',
    'Pantry + Packaging Top-up', 'Murwillumbah', '2484', '42 Main Street',
    'Sarah Morgan', '0400 333 444', 'Pantry and packaging restock',
    'Dry goods, compostable containers and service supplies.', 'other',
    6, 'cartons', 38, 64000, false, false, null, null, 11200, 'small_van',
    'Deliver to rear storeroom before afternoon service.'
  ),
  (
    'b2000000-0000-0000-0000-000000000003',
    '10000000-0000-0000-0000-000000000003',
    'b1000000-0000-0000-0000-000000000003',
    'Restaurant Bakery Restock', 'Mullumbimby', '2482', '16 Commercial Road',
    'Northern Table Restaurant', '0400 555 102', 'Restaurant bakery order',
    'Six dry cartons; keep upright.', 'groceries', 6, 'cartons', 31, 38000,
    false, false, null, null, 4500, 'small_van',
    'Collect from wholesale dispatch.'
  )
on conflict (id) do nothing;

insert into public.business_run_schedules (
  id, owner_id, template_id, weekdays, local_pickup_time, lead_time_hours, active
) values
  (
    'b3000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    'b2000000-0000-0000-0000-000000000001',
    array[1, 3, 5]::smallint[], '08:00', 24, true
  ),
  (
    'b3000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000001',
    'b2000000-0000-0000-0000-000000000002',
    array[2]::smallint[], '09:30', 36, true
  ),
  (
    'b3000000-0000-0000-0000-000000000003',
    '10000000-0000-0000-0000-000000000003',
    'b2000000-0000-0000-0000-000000000003',
    array[1, 4]::smallint[], '07:30', 24, true
  )
on conflict (id) do nothing;

-- Prepare one deterministic upcoming draft so the customer demo can exercise
-- review, reschedule and skip controls immediately after a fresh reset.
with next_slot as (
  select
    schedule.id,
    (
      (
        select min(candidate.day)::date
        from generate_series(
          (now() at time zone 'Australia/Sydney')::date + 1,
          (now() at time zone 'Australia/Sydney')::date + 7,
          interval '1 day'
        ) candidate(day)
        where extract(isodow from candidate.day)::smallint =
          any(schedule.weekdays)
      ) + schedule.local_pickup_time
    ) at time zone 'Australia/Sydney' as pickup_at
  from public.business_run_schedules schedule
  where schedule.id = 'b3000000-0000-0000-0000-000000000001'
)
select public.materialize_scheduled_business_run(id, pickup_at)
from next_slot;

-- Migrations run before this seed, so the onboarding backfill in
-- 202607270026_account_onboarding.sql cannot see these demo profiles yet.
-- Mark only the six deterministic demo accounts as complete so a fresh local
-- reset opens the usable marketplace instead of the account setup screen.
update public.profiles
set onboarding_completed_at = coalesce(onboarding_completed_at, created_at)
where id in (
  '10000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000003',
  '10000000-0000-0000-0000-000000000004',
  '10000000-0000-0000-0000-000000000005',
  '10000000-0000-0000-0000-000000000006'
);

-- Active multi-stop fixture for the runner and dispatch demos. The waypoint
-- trigger creates matching pending execution records automatically.
insert into public.delivery_route_waypoints (
  id,
  request_id,
  customer_id,
  stop_order,
  address_line,
  town,
  postcode,
  contact_name,
  contact_phone,
  instructions,
  resolution_status,
  latitude,
  longitude,
  formatted_address,
  place_id
) values
  (
    'd1000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    1,
    '11 Hutchinson Street',
    'Burleigh Heads',
    '4220',
    'Coastal Cold Chain',
    '0400 777 101',
    'Collect the insulated produce tote from loading bay two.',
    'ready',
    -28.1048,
    153.4232,
    '11 Hutchinson Street, Burleigh Heads QLD 4220, Australia',
    'development:burleigh-cold-chain'
  ),
  (
    'd1000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    2,
    '8 Wharf Street',
    'Tweed Heads',
    '2485',
    'Northern Rivers Produce',
    '0400 777 102',
    'Collect two chilled crates from the rear roller door.',
    'ready',
    -28.1727,
    153.5401,
    '8 Wharf Street, Tweed Heads NSW 2485, Australia',
    'development:tweed-produce'
  )
on conflict (id) do nothing;

-- A fresh carrier signal places the demo van on approach to stop one. The
-- waypoint-intelligence trigger calculates ETA, distance, proximity and delay.
insert into public.current_delivery_locations (
  request_id,
  carrier_id,
  latitude,
  longitude,
  eta_minutes,
  accuracy_m,
  heading_degrees,
  speed_mps,
  captured_at,
  updated_at
) values (
  '20000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  -28.1095,
  153.4180,
  null,
  18,
  132,
  8.5,
  now(),
  now()
)
on conflict (request_id) do update
set carrier_id = excluded.carrier_id,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    eta_minutes = excluded.eta_minutes,
    accuracy_m = excluded.accuracy_m,
    heading_degrees = excluded.heading_degrees,
    speed_mps = excluded.speed_mps,
    captured_at = excluded.captured_at,
    updated_at = excluded.updated_at;
