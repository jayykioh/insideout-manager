-- Dispatch only authenticated database webhooks. Secret is stored in Supabase Vault.
create or replace function public.dispatch_push_jobs() returns integer language plpgsql security definer set search_path='' as $$
declare job record;sent integer:=0;request_id bigint;api_url text;webhook_secret text;
begin
 if not exists(select 1 from pg_namespace where nspname='net') then return 0;end if;
 -- Derive the URL from the project's existing webhook, never from user input.
 select substring(pg_get_functiondef('public.notify_push_webhook()'::regprocedure) from 'https://[a-z0-9]+\.supabase\.co') into api_url;
 if api_url is null then return 0;end if;
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 limit 1' into webhook_secret using 'insideout_push_webhook_secret';
 if webhook_secret is null then raise exception 'Push webhook secret is not configured';end if;
 update public.push_notification_jobs set status='failed',last_error=coalesce(last_error,'Push worker did not acknowledge the job')
  where dispatch_attempts>=6 and status in ('pending','processing') and next_attempt_at<clock_timestamp() and (last_attempt_at is null or last_attempt_at<clock_timestamp()-interval '2 minutes');
 for job in select * from public.push_notification_jobs
  where attempts<5 and dispatch_attempts<6 and ((status='pending' and next_attempt_at<=clock_timestamp()) or (status='processing' and last_attempt_at<clock_timestamp()-interval '2 minutes'))
  order by created_at limit 30 for update skip locked loop
  execute 'select net.http_post(url:=$1,body:=$2,headers:=$3,timeout_milliseconds:=10000)'
   into request_id using api_url||'/functions/v1/notify_push',jsonb_build_object('job_id',job.id,'table',job.source_table,'record',jsonb_build_object('id',job.record_id,'shop_id',job.shop_id)),jsonb_build_object('Content-Type','application/json','x-insideout-webhook',webhook_secret);
  update public.push_notification_jobs set dispatch_attempts=dispatch_attempts+1,next_attempt_at=clock_timestamp()+interval '2 minutes' where id=job.id;
  sent:=sent+1;
 end loop;
 return sent;
end $$;
revoke all on function public.dispatch_push_jobs() from public,anon,authenticated;
grant execute on function public.dispatch_push_jobs() to service_role;
