create or replace function public.notify_protected_payment_authorised()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  customer_id uuid;
begin
  if new.state <> 'authorised'
     or (tg_op = 'UPDATE' and old.state is not distinct from new.state) then
    return new;
  end if;

  select request.customer_id
    into customer_id
    from public.delivery_requests request
   where request.id = new.request_id;

  perform public.enqueue_notification(
    customer_id,
    'payment_update',
    'Payment successful',
    '$' || to_char(new.amount_cents / 100.0, 'FM999999990.00')
      || ' AUD is protected by ONYA. Your delivery workspace is ready.',
    new.request_id,
    '/requests/' || new.request_id || '/published',
    'payment-authorised:' || new.id
  );

  return new;
end;
$$;

drop trigger if exists protected_payment_authorised_notification
  on public.protected_payments;

create trigger protected_payment_authorised_notification
after insert or update of state on public.protected_payments
for each row
execute function public.notify_protected_payment_authorised();

insert into public.notifications (
  user_id,
  notification_type,
  title,
  body,
  request_id,
  action_path,
  dedupe_key
)
select
  request.customer_id,
  'payment_update',
  'Payment successful',
  '$' || to_char(payment.amount_cents / 100.0, 'FM999999990.00')
    || ' AUD is protected by ONYA. Your delivery workspace is ready.',
  payment.request_id,
  '/requests/' || payment.request_id || '/published',
  'payment-authorised:' || payment.id
from public.protected_payments payment
join public.delivery_requests request on request.id = payment.request_id
where payment.state = 'authorised'
on conflict (user_id, dedupe_key) do nothing;
