-- Durable notification jobs: checkout commits even when push is temporarily down.
create table public.push_notification_jobs (
 id uuid primary key default gen_random_uuid(),shop_id uuid not null references public.shops(id),
 source_table text not null check(source_table in ('orders','expenses')),record_id uuid not null,
 created_at timestamptz not null default clock_timestamp(),status text not null default 'pending' check(status in ('pending','processing','sent','skipped','failed')),
 attempts integer not null default 0,dispatch_attempts integer not null default 0,next_attempt_at timestamptz not null default clock_timestamp(),
 last_attempt_at timestamptz,completed_at timestamptz,last_error text,
 recipient_count integer not null default 0,sent_count integer not null default 0,expired_count integer not null default 0,
 delivered_subscription_ids uuid[] not null default '{}',unique(source_table,record_id)
);
alter table public.push_notification_jobs enable row level security;
revoke all on public.push_notification_jobs from public,anon,authenticated;
grant all on public.push_notification_jobs to service_role;
grant select on public.push_notification_jobs to authenticated;
create policy push_job_admin on public.push_notification_jobs for select to authenticated using(shop_id=public.my_shop() and public.is_admin());
create index push_jobs_pending on public.push_notification_jobs(next_attempt_at) where status in ('pending','processing');

create function public.dispatch_push_jobs() returns integer language plpgsql security definer set search_path='' as $$
declare job record;sent integer:=0;request_id bigint;api_url text;
begin
 if not exists(select 1 from pg_namespace where nspname='net') then return 0;end if;
 -- Derive the URL from the project's existing webhook, never from user input.
 select substring(pg_get_functiondef('public.notify_push_webhook()'::regprocedure) from 'https://[a-z0-9]+\.supabase\.co') into api_url;
 if api_url is null then return 0;end if;
 update public.push_notification_jobs set status='failed',last_error=coalesce(last_error,'Push worker did not acknowledge the job')
  where dispatch_attempts>=6 and status in ('pending','processing') and next_attempt_at<clock_timestamp() and (last_attempt_at is null or last_attempt_at<clock_timestamp()-interval '2 minutes');
 for job in select * from public.push_notification_jobs
  where attempts<5 and dispatch_attempts<6 and ((status='pending' and next_attempt_at<=clock_timestamp()) or (status='processing' and last_attempt_at<clock_timestamp()-interval '2 minutes'))
  order by created_at limit 30 for update skip locked loop
  execute 'select net.http_post(url:=$1,body:=$2,timeout_milliseconds:=10000)'
   into request_id using api_url||'/functions/v1/notify_push',jsonb_build_object('job_id',job.id,'table',job.source_table,'record',jsonb_build_object('id',job.record_id,'shop_id',job.shop_id));
  update public.push_notification_jobs set dispatch_attempts=dispatch_attempts+1,next_attempt_at=clock_timestamp()+interval '2 minutes' where id=job.id;
  sent:=sent+1;
 end loop;
 return sent;
end $$;
revoke all on function public.dispatch_push_jobs() from public,anon,authenticated;
grant execute on function public.dispatch_push_jobs() to service_role;

create function public.claim_push_job(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare job public.push_notification_jobs%rowtype;
begin
 select * into job from public.push_notification_jobs where id=p_id for update;
 if not found or job.attempts>=5 or job.status in ('sent','skipped','failed') or
  (job.status='processing' and job.last_attempt_at>clock_timestamp()-interval '2 minutes') then return null;end if;
 update public.push_notification_jobs set status='processing',attempts=attempts+1,last_attempt_at=clock_timestamp() where id=p_id returning * into job;
 return to_jsonb(job);
end $$;
revoke all on function public.claim_push_job(uuid) from public,anon,authenticated;
grant execute on function public.claim_push_job(uuid) to service_role;

-- Keep the old webhook for URL configuration; replace its triggers with jobs.
create function public.enqueue_push_notification() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.push_notification_jobs(shop_id,source_table,record_id) values(new.shop_id,tg_table_name,new.id) on conflict do nothing;
 perform public.dispatch_push_jobs();
 return new;
end $$;
revoke all on function public.enqueue_push_notification() from public,anon,authenticated;
drop trigger if exists notify_push_orders on public.orders;
drop trigger if exists notify_push_expenses on public.expenses;
create trigger notify_push_orders after insert on public.orders for each row execute function public.enqueue_push_notification();
create trigger notify_push_expenses after insert on public.expenses for each row execute function public.enqueue_push_notification();

-- Production pg_cron is installed before this migration. Local SQL tests do not require it.
do $$ begin
 if exists(select 1 from pg_namespace where nspname='cron') then
  perform cron.schedule('insideout-push-retry','* * * * *','select public.dispatch_push_jobs()');
 end if;
end $$;
