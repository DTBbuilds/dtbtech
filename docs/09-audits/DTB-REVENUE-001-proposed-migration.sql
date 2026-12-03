-- DTB-REVENUE-001: prospective migration; review and test on isolated DB first.
-- No historical backfill; only new consented enquiries enqueue notifications.
begin;
create table public.dtb_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiry_intake(id) on delete cascade,
  kind text not null check (kind in ('owner','customer')),
  status text not null default 'queued' check (status in ('queued','leased','accepted','failed')),
  attempts integer not null default 0 check (attempts between 0 and 6),
  created_at timestamptz not null default now(),
  first_attempt_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  lease_until timestamptz,
  lease_token uuid,
  provider_id text,
  last_error text check (last_error in ('transport','provider_retry','provider_rejected','invalid_recipient','retry_exhausted')),
  updated_at timestamptz not null default now(),
  unique (enquiry_id,kind)
);
create index dtb_notification_due_idx on public.dtb_notification_outbox(status,next_attempt_at);
alter table public.dtb_notification_outbox enable row level security;
alter table public.dtb_notification_outbox force row level security;
revoke all on public.dtb_notification_outbox from public,anon,authenticated;
grant select (id,enquiry_id,kind,status,attempts,created_at,updated_at,last_error) on public.dtb_notification_outbox to authenticated;
grant select,insert,update,delete on public.dtb_notification_outbox to service_role;
create policy dtb_notification_staff_read on public.dtb_notification_outbox
for select to authenticated using ((select public.is_active_staff()));

create function dtb_internal.enqueue_enquiry_notification()
returns trigger language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if new.consent_given is true then
    insert into public.dtb_notification_outbox(enquiry_id,kind) values(new.id,'owner')
      on conflict(enquiry_id,kind) do nothing;
    if new.preferred_contact = 'email' and nullif(trim(new.email),'') is not null then
      insert into public.dtb_notification_outbox(enquiry_id,kind) values(new.id,'customer')
        on conflict(enquiry_id,kind) do nothing;
    end if;
  end if;
  return new;
end $$;
revoke all on function dtb_internal.enqueue_enquiry_notification() from public,anon,authenticated;
grant usage on schema dtb_internal to service_role;
grant execute on function dtb_internal.enqueue_enquiry_notification() to service_role;
create trigger dtb_enqueue_enquiry_notification after insert on public.enquiry_intake
for each row execute function dtb_internal.enqueue_enquiry_notification();

-- Only server role may claim/finish. No customer email stored in the outbox.
create function public.dtb_claim_notifications(p_reference text default null,p_limit integer default 2)
returns table(job_id uuid,kind text,lease_token uuid,lead_reference text,source_page text,
  received_at timestamptz,customer_email text)
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  -- Stop ambiguous retries before the provider's 24-hour deduplication window expires.
  update public.dtb_notification_outbox o set status='failed',last_error='retry_exhausted',
    lease_token=null,lease_until=null,updated_at=now()
  where (o.status='queued' or (o.status='leased' and o.lease_until<=now()))
    and (o.attempts>=6 or o.first_attempt_at<=now()-interval '20 hours');
  return query
  with candidate as (
    select o.id from public.dtb_notification_outbox o
    join public.enquiry_intake e on e.id=o.enquiry_id
    where (p_reference is null or e.lead_reference=p_reference)
      and o.attempts<6 and (o.first_attempt_at is null or o.first_attempt_at>now()-interval '20 hours')
      and ((o.status='queued' and o.next_attempt_at<=now()) or (o.status='leased' and o.lease_until<=now()))
    order by o.next_attempt_at,o.created_at,o.kind desc
    limit greatest(1,least(coalesce(p_limit,2),5)) for update of o skip locked
  ), claimed as (
    update public.dtb_notification_outbox o set status='leased',attempts=o.attempts+1,
      first_attempt_at=coalesce(o.first_attempt_at,now()),lease_token=gen_random_uuid(),
      lease_until=now()+interval '2 minutes',updated_at=now()
    from candidate c where o.id=c.id
    returning o.id,o.enquiry_id,o.kind,o.lease_token
  )
  select c.id,c.kind,c.lease_token,e.lead_reference,e.source_page,e.created_at,
    case when c.kind='customer' then e.email else null end
  from claimed c join public.enquiry_intake e on e.id=c.enquiry_id;
end $$;
revoke all on function public.dtb_claim_notifications(text,integer) from public,anon,authenticated;
grant execute on function public.dtb_claim_notifications(text,integer) to service_role;

create function public.dtb_finish_notification(p_id uuid,p_lease uuid,p_outcome text,p_provider_id text default null,p_error text default null)
returns boolean language plpgsql security invoker set search_path = pg_catalog as $$
declare affected integer;
begin
  if p_outcome not in ('accepted','retry','failed') or p_outcome is null then raise exception 'invalid outcome'; end if;
  if p_outcome='accepted' and (p_provider_id is null or length(p_provider_id)>200) then raise exception 'invalid provider id'; end if;
  if p_outcome<>'accepted' and (p_error is null or p_error not in ('transport','provider_retry','provider_rejected','invalid_recipient')) then raise exception 'invalid error'; end if;
  update public.dtb_notification_outbox o set
    status=case when p_outcome='accepted' then 'accepted'
      when p_outcome='retry' and o.attempts<6 and o.first_attempt_at>now()-interval '20 hours' then 'queued' else 'failed' end,
    provider_id=case when p_outcome='accepted' then p_provider_id else null end,
    last_error=case when p_outcome='accepted' then null else p_error end,
    next_attempt_at=now()+make_interval(mins=>least(60, (1 << o.attempts))),
    lease_token=null,lease_until=null,updated_at=now()
  where o.id=p_id and o.lease_token=p_lease and o.status='leased';
  get diagnostics affected = row_count;
  return affected=1;
end $$;
revoke all on function public.dtb_finish_notification(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.dtb_finish_notification(uuid,uuid,text,text,text) to service_role;
commit;
