create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.onya_secrets (
  key text primary key,
  secret_value text not null,
  created_at timestamptz not null default now()
);

revoke all on private.onya_secrets from public, anon, authenticated;

insert into private.onya_secrets (key, secret_value)
values ('handoff_pin_key', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

alter table public.delivery_verifications
  add column if not exists pickup_pin_cipher bytea,
  add column if not exists delivery_pin_cipher bytea;

create or replace function private.random_handoff_code()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select lpad(
    (
      (
        get_byte(random_bytes.value, 0)::bigint * 16777216
        + get_byte(random_bytes.value, 1)::bigint * 65536
        + get_byte(random_bytes.value, 2)::bigint * 256
        + get_byte(random_bytes.value, 3)::bigint
      ) % 1000000
    )::text,
    6,
    '0'
  )
  from (select extensions.gen_random_bytes(4) as value) random_bytes;
$$;

revoke all on function private.random_handoff_code() from public;

create or replace function private.prepare_delivery_handoff_codes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  encryption_key text;
  pickup_code text := private.random_handoff_code();
  delivery_code text := private.random_handoff_code();
begin
  select secret.secret_value
  into encryption_key
  from private.onya_secrets secret
  where secret.key = 'handoff_pin_key';

  new.pickup_pin_digest :=
    encode(extensions.digest(pickup_code, 'sha256'), 'hex');
  new.delivery_pin_digest :=
    encode(extensions.digest(delivery_code, 'sha256'), 'hex');
  new.pickup_pin_cipher :=
    extensions.pgp_sym_encrypt(pickup_code, encryption_key, 'cipher-algo=aes256');
  new.delivery_pin_cipher :=
    extensions.pgp_sym_encrypt(delivery_code, encryption_key, 'cipher-algo=aes256');
  return new;
end;
$$;

drop trigger if exists delivery_verifications_prepare_codes
  on public.delivery_verifications;
create trigger delivery_verifications_prepare_codes
before insert on public.delivery_verifications
for each row execute function private.prepare_delivery_handoff_codes();

do $$
declare
  verification record;
  encryption_key text;
  pickup_code text;
  delivery_code text;
begin
  select secret.secret_value
  into encryption_key
  from private.onya_secrets secret
  where secret.key = 'handoff_pin_key';

  for verification in
    select request_id
    from public.delivery_verifications
    where pickup_pin_cipher is null
       or delivery_pin_cipher is null
  loop
    pickup_code := private.random_handoff_code();
    delivery_code := private.random_handoff_code();

    update public.delivery_verifications
    set pickup_pin_digest =
          encode(extensions.digest(pickup_code, 'sha256'), 'hex'),
        delivery_pin_digest =
          encode(extensions.digest(delivery_code, 'sha256'), 'hex'),
        pickup_pin_cipher =
          extensions.pgp_sym_encrypt(
            pickup_code,
            encryption_key,
            'cipher-algo=aes256'
          ),
        delivery_pin_cipher =
          extensions.pgp_sym_encrypt(
            delivery_code,
            encryption_key,
            'cipher-algo=aes256'
          )
    where request_id = verification.request_id;
  end loop;
end;
$$;

alter table public.delivery_verifications
  alter column pickup_pin_cipher set not null,
  alter column delivery_pin_cipher set not null;

revoke select on public.delivery_verifications from authenticated;
drop policy if exists verifications_select_involved
  on public.delivery_verifications;

create or replace function public.get_delivery_handoff_code(
  p_request_id uuid,
  p_stage text
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_request public.delivery_requests;
  verification public.delivery_verifications;
  encryption_key text;
begin
  if p_stage not in ('pickup', 'delivery') then
    raise exception 'Invalid handoff stage';
  end if;

  select request.*
  into current_request
  from public.delivery_requests request
  join public.delivery_assignments assignment
    on assignment.request_id = request.id
  where request.id = p_request_id
    and assignment.customer_id = current_user_id;

  if current_request.id is null then
    raise exception 'Customer delivery was not found';
  end if;

  select *
  into verification
  from public.delivery_verifications
  where request_id = p_request_id;

  select secret.secret_value
  into encryption_key
  from private.onya_secrets secret
  where secret.key = 'handoff_pin_key';

  if p_stage = 'pickup' then
    if current_request.state <> 'ready_for_pickup'
      or verification.pickup_verified_at is not null then
      return null;
    end if;
    return extensions.pgp_sym_decrypt(
      verification.pickup_pin_cipher,
      encryption_key
    );
  end if;

  if current_request.state not in ('in_transit', 'arriving')
    or verification.delivery_verified_at is not null then
    return null;
  end if;
  return extensions.pgp_sym_decrypt(
    verification.delivery_pin_cipher,
    encryption_key
  );
end;
$$;

revoke all on function public.get_delivery_handoff_code(uuid, text)
  from public;
grant execute on function public.get_delivery_handoff_code(uuid, text)
  to authenticated;

create or replace function public.require_delivery_photo_before_handoff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  required_stage text;
begin
  required_stage := case
    when new.state = 'collected' then 'pickup'
    when new.state = 'delivered_pending_confirmation' then 'delivery'
    else null
  end;

  if old.state is distinct from new.state
    and required_stage is not null
    and not exists (
      select 1
      from public.delivery_evidence evidence
      join public.delivery_assignments assignment
        on assignment.request_id = evidence.request_id
       and assignment.carrier_id = evidence.uploader_id
      where evidence.request_id = new.id
        and evidence.stage = required_stage
        and evidence.evidence_type = 'photo'
    )
  then
    raise exception '% photo proof is required before handoff',
      initcap(required_stage);
  end if;

  return new;
end;
$$;

create trigger delivery_requests_require_handoff_photo
before update of state on public.delivery_requests
for each row execute function public.require_delivery_photo_before_handoff();
