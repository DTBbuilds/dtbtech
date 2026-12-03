-- Isolated synthetic PostgreSQL 17 test. NEVER execute on a hosted DTB database.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema dtb_internal;
revoke all on schema dtb_internal from public;
create function public.is_active_staff() returns boolean language sql stable
as $$select coalesce(current_setting('dtb_test.staff',true),'')='yes'$$;
revoke all on function public.is_active_staff() from public;
grant execute on function public.is_active_staff() to authenticated;
create table public.enquiry_intake (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 contact_name text not null, service_required text not null,
 project_description text not null, email text, phone text, preferred_contact text,
 source_page text, consent_given boolean not null check(consent_given),
 lead_reference text, idempotency_key text,
 check(email is not null or nullif(trim(phone),'') is not null)
);
create unique index enquiry_intake_reference_uq on public.enquiry_intake(lead_reference) where lead_reference is not null;
create unique index enquiry_intake_idempotency_uq on public.enquiry_intake(idempotency_key) where idempotency_key is not null;
alter table public.enquiry_intake enable row level security;
alter table public.enquiry_intake force row level security;
grant select,insert on public.enquiry_intake to service_role;
insert into public.enquiry_intake(contact_name,service_required,project_description,email,preferred_contact,source_page,consent_given,lead_reference,idempotency_key)
values('Historical fixture','Test','Synthetic only','historical@example.invalid','email','contact',true,'DTB-20261203-0000','historical');
\ir ../docs/09-audits/DTB-REVENUE-001-proposed-migration.sql
do $$begin
 if exists(select 1 from public.dtb_notification_outbox) then raise exception 'Historical backfill';end if;
 raise notice 'PASS: no historical notification backfill';
end$$;
set role service_role;
insert into public.enquiry_intake(contact_name,service_required,project_description,email,phone,preferred_contact,source_page,consent_given,lead_reference,idempotency_key)
values
('Fixture 1','Test','Synthetic only','one@example.invalid',null,'email','contact',true,'DTB-20261203-0001','fixture1'),
('Fixture 2','Test','Synthetic only',null,'0000000000','phone','tradies',true,'DTB-20261203-0002','fixture2'),
('Fixture 3','Test','Synthetic only','three@example.invalid',null,'email','estimate',true,'DTB-20261203-0003','fixture3');
insert into public.enquiry_intake(contact_name,service_required,project_description,email,preferred_contact,source_page,consent_given,lead_reference,idempotency_key)
values('Duplicate fixture','Test','Synthetic only','one@example.invalid','email','contact',true,'DTB-20261203-0001','fixture1')
on conflict (idempotency_key) where idempotency_key is not null do nothing;
do $$begin
 if (select count(*) from public.dtb_notification_outbox)<>5 then raise exception 'Unexpected job count';end if;
 if (select count(*) from public.dtb_notification_outbox where kind='owner')<>3 then raise exception 'Owner count';end if;
 if (select count(*) from public.dtb_notification_outbox where kind='customer')<>2 then raise exception 'Customer count';end if;
 raise notice 'PASS: three source paths, phone-only handling, duplicate prevention';
end$$;
begin;
insert into public.enquiry_intake(contact_name,service_required,project_description,email,preferred_contact,source_page,consent_given,lead_reference,idempotency_key)
values('Rollback fixture','Test','Synthetic only','rollback@example.invalid','email','contact',true,'DTB-20261203-0004','rollback');
rollback;
do $$begin
 if (select count(*) from public.dtb_notification_outbox)<>5 or exists(select 1 from public.enquiry_intake where idempotency_key='rollback') then raise exception 'Rollback failed';end if;
 raise notice 'PASS: intake and outbox roll back together';
end$$;
do $$
declare j record; j2 record; n integer;
begin
 select * into j from public.dtb_claim_notifications('DTB-20261203-0001',1);
 if j.job_id is null or j.lease_token is null or j.kind<>'owner' or j.customer_email is not null then raise exception 'Invalid claim or owner privacy';end if;
 if not public.dtb_finish_notification(j.job_id,j.lease_token,'retry',null,'transport') then raise exception 'Retry not recorded';end if;
 if not exists(select 1 from public.dtb_notification_outbox where id=j.job_id and status='queued' and attempts=1 and next_attempt_at>now()) then raise exception 'Retry schedule invalid';end if;
 select * into j2 from public.dtb_claim_notifications('DTB-20261203-0001',1);
 if j2.kind<>'customer' or j2.customer_email<>'one@example.invalid' then raise exception 'Customer claim invalid';end if;
 update public.dtb_notification_outbox set lease_until=now()-interval '1 second' where id=j2.job_id;
 select * into j from public.dtb_claim_notifications('DTB-20261203-0001',1);
 if j.job_id is distinct from j2.job_id or j.lease_token is not distinct from j2.lease_token then raise exception 'Lease not renewed';end if;
 if public.dtb_finish_notification(j2.job_id,j2.lease_token,'accepted','fixture-old',null) then raise exception 'Stale lease completed';end if;
 if not public.dtb_finish_notification(j.job_id,j.lease_token,'accepted','fixture-accepted',null) then raise exception 'Valid lease finish failed';end if;
 update public.dtb_notification_outbox set attempts=6,next_attempt_at=now() where enquiry_id=(select id from public.enquiry_intake where idempotency_key='fixture1') and kind='owner';
 select count(*) into n from public.dtb_claim_notifications('DTB-20261203-0001',2);
 if n<>0 or not exists(select 1 from public.dtb_notification_outbox where kind='owner' and status='failed' and last_error='retry_exhausted') then raise exception 'Retry cap failed';end if;
 raise notice 'PASS: claim, privacy, retry, lease renewal, stale token rejection, acceptance, retry exhaustion';
end$$;
reset role;
do $$begin
 if has_table_privilege('anon','public.dtb_notification_outbox','SELECT') or has_column_privilege('anon','public.dtb_notification_outbox','status','SELECT') then raise exception 'Anon reads';end if;
 if has_function_privilege('anon','public.dtb_claim_notifications(text,integer)','EXECUTE') or has_function_privilege('authenticated','public.dtb_finish_notification(uuid,uuid,text,text,text)','EXECUTE') then raise exception 'RPC privilege leak';end if;
 if has_column_privilege('authenticated','public.dtb_notification_outbox','lease_token','SELECT') or has_column_privilege('authenticated','public.dtb_notification_outbox','status','UPDATE') then raise exception 'Staff excessive privileges';end if;
 raise notice 'PASS: anonymous access, RPC and sensitive column grants restricted';
end$$;
set role authenticated;
select set_config('dtb_test.staff','no',false);
do $$begin
 if (select count(status) from public.dtb_notification_outbox)<>0 then raise exception 'Nonstaff RLS leak';end if;
end$$;
select set_config('dtb_test.staff','yes',false);
do $$begin
 if (select count(status) from public.dtb_notification_outbox)<>5 then raise exception 'Staff RLS visibility';end if;
 raise notice 'PASS: synthetic staff and nonstaff row-level security';
end$$;
reset role;
