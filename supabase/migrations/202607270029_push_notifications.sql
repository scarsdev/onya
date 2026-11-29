create table public.device_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null default 'expo' check (provider = 'expo'),
  token text not null unique check (
    token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$'
  ),
  platform text not null check (platform in ('ios', 'android')),
  device_name text,
  app_version text,
  enabled boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index device_push_tokens_user_enabled_idx
  on public.device_push_tokens (user_id, enabled, last_seen_at desc);

create table public.notification_push_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null
    references public.notifications (id) on delete cascade,
  token_id uuid not null
    references public.device_push_tokens (id) on delete cascade,
  state text not null default 'pending'
    check (state in ('pending', 'processing', 'sent', 'failed', 'cancelled')),
  attempts integer not null default 0 check (attempts between 0 and 12),
  next_attempt_at timestamptz not null default now(),
  provider_receipt_id text,
  provider_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (notification_id, token_id)
);

create index notification_push_deliveries_pending_idx
  on public.notification_push_deliveries (state, next_attempt_at, created_at)
  where state = 'pending';

create trigger device_push_tokens_set_updated_at
before update on public.device_push_tokens
for each row execute function public.set_updated_at();

create trigger notification_push_deliveries_set_updated_at
before update on public.notification_push_deliveries
for each row execute function public.set_updated_at();

alter table public.device_push_tokens enable row level security;
alter table public.notification_push_deliveries enable row level security;

revoke all on public.device_push_tokens, public.notification_push_deliveries
  from anon, authenticated;
grant select on public.device_push_tokens to authenticated;
grant select, update on public.device_push_tokens to service_role;
grant select, update on public.notification_push_deliveries to service_role;

create policy device_push_tokens_select_own
  on public.device_push_tokens for select
  to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.register_device_push_token(
  p_token text,
  p_platform text,
  p_device_name text default null,
  p_app_version text default null
)
returns public.device_push_tokens
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  registered_token public.device_push_tokens;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$' then
    raise exception 'Push token is invalid';
  end if;

  if p_platform not in ('ios', 'android') then
    raise exception 'Push platform is invalid';
  end if;

  insert into public.device_push_tokens (
    user_id,
    token,
    platform,
    device_name,
    app_version,
    enabled,
    last_seen_at
  ) values (
    current_user_id,
    p_token,
    p_platform,
    nullif(trim(p_device_name), ''),
    nullif(trim(p_app_version), ''),
    true,
    now()
  )
  on conflict (token) do update
  set user_id = excluded.user_id,
      platform = excluded.platform,
      device_name = excluded.device_name,
      app_version = excluded.app_version,
      enabled = true,
      last_seen_at = now()
  returning * into registered_token;

  return registered_token;
end;
$$;

create or replace function public.disable_device_push_token(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  disabled boolean;
begin
  update public.device_push_tokens
  set enabled = false
  where user_id = (select auth.uid())
    and token = p_token
    and enabled;

  disabled := found;
  return disabled;
end;
$$;

revoke all on function public.register_device_push_token(
  text, text, text, text
) from public;
grant execute on function public.register_device_push_token(
  text, text, text, text
) to authenticated;

revoke all on function public.disable_device_push_token(text) from public;
grant execute on function public.disable_device_push_token(text)
  to authenticated;

create or replace function public.queue_notification_push_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notification_push_deliveries (
    notification_id,
    token_id
  )
  select new.id, token.id
  from public.device_push_tokens token
  where token.user_id = new.user_id
    and token.enabled
  on conflict do nothing;

  return new;
end;
$$;

create trigger notifications_queue_push
after insert on public.notifications
for each row execute function public.queue_notification_push_delivery();

create or replace function public.claim_notification_push_deliveries(
  p_limit integer default 100
)
returns table (
  delivery_id uuid,
  token_id uuid,
  expo_token text,
  token_enabled boolean,
  title text,
  body text,
  action_path text,
  notification_type text,
  request_id uuid,
  attempts integer
)
language sql
security definer
set search_path = ''
as $$
  with claimed as (
    select delivery.id
    from public.notification_push_deliveries delivery
    where (
      delivery.state = 'pending'
      or (
        delivery.state = 'processing'
        and delivery.updated_at < now() - interval '10 minutes'
      )
    )
      and delivery.next_attempt_at <= now()
      and delivery.attempts < 12
    order by delivery.created_at
    for update skip locked
    limit least(greatest(p_limit, 1), 100)
  ),
  updated as (
    update public.notification_push_deliveries delivery
    set state = 'processing',
        attempts = delivery.attempts + 1
    from claimed
    where delivery.id = claimed.id
    returning delivery.*
  )
  select
    updated.id,
    token.id,
    token.token,
    token.enabled,
    notification.title,
    notification.body,
    notification.action_path,
    notification.notification_type,
    notification.request_id,
    updated.attempts
  from updated
  join public.notifications notification
    on notification.id = updated.notification_id
  join public.device_push_tokens token
    on token.id = updated.token_id;
$$;

revoke all on function public.claim_notification_push_deliveries(integer)
  from public;
grant execute on function public.claim_notification_push_deliveries(integer)
  to service_role;
