alter table public.push_notification_jobs drop constraint push_notification_jobs_source_table_check;
alter table public.push_notification_jobs add constraint push_notification_jobs_source_table_check
 check(source_table in ('orders','expenses','shifts'));

-- Aggregate in PostgreSQL so a busy shift is not truncated by API row limits.
-- Only the delivery service can read this complete reconciliation payload.
create function public.shift_close_notification_details(p_shop uuid,p_shift uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
  'employee_name',coalesce(m.name,'Nhân viên'),
  'total_sales',coalesce((select sum(o.total) from public.orders o where o.shop_id=s.shop_id and o.shift_id=s.id and o.status='completed'),0),
  'order_count',(select count(*) from public.orders o where o.shop_id=s.shop_id and o.shift_id=s.id and o.status='completed'),
  'expected_cash',coalesce(s.expected_cash,0),'actual_cash',coalesce(s.actual_cash,0),'note',coalesce(s.note,'')
 )
 from public.shifts s left join public.members m on m.shop_id=s.shop_id and m.id=s.user_id
 where s.shop_id=p_shop and s.id=p_shift and s.status in ('submitted','approved');
$$;
revoke all on function public.shift_close_notification_details(uuid,uuid) from public,anon,authenticated;
grant execute on function public.shift_close_notification_details(uuid,uuid) to service_role;

-- The transition is emitted once, in the same transaction as closing the shift.
-- Approvals, attendance edits and reconciliation changes do not re-notify staff.
create trigger notify_push_shift_closed after update of status on public.shifts
for each row when(old.status='open' and new.status='submitted')
execute function public.enqueue_push_notification();
