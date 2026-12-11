-- Consigned inventory and collaborator accounts. Ownership is frozen on each sale.
alter table public.members drop constraint if exists members_role_check;
alter table public.members add constraint members_role_check check (role in ('admin','staff','collaborator'));
alter table public.members add column consignment_fee bigint not null default 4000000 check (consignment_fee >= 0 and consignment_fee <= 1000000000);

alter table public.products add column sale_type text not null default 'shop' check (sale_type in ('shop','collaborator'));
alter table public.products add column collaborator_id uuid;
alter table public.products add constraint products_collaborator_owner foreign key (shop_id,collaborator_id) references public.members(shop_id,id);
alter table public.products add constraint products_collaborator_required check ((sale_type = 'collaborator') = (collaborator_id is not null));
create index products_collaborator on public.products(shop_id,collaborator_id) where collaborator_id is not null;

alter table public.order_items add column collaborator_id uuid;
alter table public.order_items add constraint order_items_collaborator_owner foreign key (shop_id,collaborator_id) references public.members(shop_id,id);
create index order_items_collaborator on public.order_items(shop_id,collaborator_id) where collaborator_id is not null;
create function public.snapshot_consignment_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 select p.collaborator_id into new.collaborator_id from public.products p where p.id = new.product_id and p.shop_id = new.shop_id;
 return new;
end $$;
create trigger snapshot_consignment_owner before insert on public.order_items for each row execute function public.snapshot_consignment_owner();
revoke all on function public.snapshot_consignment_owner() from public,anon,authenticated;

create table public.consignment_fees (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id),
 collaborator_id uuid not null, month date not null,
 amount bigint not null check (amount between 0 and 1000000000),
 requested_at timestamptz, paid_at timestamptz, paid_by uuid references auth.users(id),
 unique(shop_id,collaborator_id,month),
 foreign key(shop_id,collaborator_id) references public.members(shop_id,id),
 check (extract(day from month) = 1)
);
create table public.collaborator_spending (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id),
 collaborator_id uuid not null, amount bigint not null check (amount > 0 and amount <= 1000000000),
 note text not null check (length(trim(note)) between 1 and 200),
 created_at timestamptz not null default now(), recorded_by uuid not null references auth.users(id),
 foreign key(shop_id,collaborator_id) references public.members(shop_id,id)
);
create index collaborator_spending_owner on public.collaborator_spending(shop_id,collaborator_id,created_at desc);
create table public.consignment_requests (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id),
 collaborator_id uuid not null, product_id uuid not null,
 note text not null check (length(trim(note)) between 1 and 500),
 created_at timestamptz not null default now(), resolved_at timestamptz, resolved_by uuid references auth.users(id),
 foreign key(shop_id,collaborator_id) references public.members(shop_id,id),
 foreign key(shop_id,product_id) references public.products(shop_id,id)
);
create index consignment_requests_owner on public.consignment_requests(shop_id,collaborator_id,created_at desc);
alter table public.consignment_fees enable row level security;
alter table public.collaborator_spending enable row level security;
alter table public.consignment_requests enable row level security;
revoke all on public.consignment_fees,public.collaborator_spending,public.consignment_requests from public,anon,authenticated;
grant select on public.consignment_fees,public.collaborator_spending,public.consignment_requests to authenticated;
create policy consignment_fees_read on public.consignment_fees for select to authenticated
 using (shop_id = public.my_shop() and (collaborator_id = auth.uid() or public.is_admin()));
create policy collaborator_spending_read on public.collaborator_spending for select to authenticated
 using (shop_id = public.my_shop() and (collaborator_id = auth.uid() or public.is_admin()));
create policy consignment_requests_read on public.consignment_requests for select to authenticated
 using (shop_id = public.my_shop() and (collaborator_id = auth.uid() or public.is_admin()));

create function public.is_collaborator() returns boolean language sql stable security definer set search_path = '' as $$
 select coalesce((select role = 'collaborator' from public.members where id = auth.uid() and active), false);
$$;
revoke all on function public.is_collaborator() from public,anon;
grant execute on function public.is_collaborator() to authenticated;
drop policy product_read on public.products;
create policy product_read on public.products for select to authenticated
 using (shop_id = public.my_shop() and (not public.is_collaborator() or collaborator_id = auth.uid()));
drop policy order_read on public.orders;
create policy order_read on public.orders for select to authenticated
 using (shop_id = public.my_shop() and not public.is_collaborator() and
        (public.is_admin() or (user_id = auth.uid() and public.own_open_shift(shift_id))));

-- All writes still pass through the checked command interface. Prevent a former
-- staff account changed to collaborator from opening a shift or checking out.
alter function public.manager_command(text,jsonb) rename to manager_command_v3;
revoke all on function public.manager_command_v3(text,jsonb) from public,anon,authenticated;
create function public.manager_command(p_type text,p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s uuid := public.my_shop(); u uuid := auth.uid(); owner uuid; result jsonb;
begin
 if s is null or u is null then raise exception 'AUTH_REQUIRED'; end if;
 if public.is_collaborator() then raise exception 'FORBIDDEN'; end if;
 if p_type = 'product' then
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if coalesce(p->>'sale_type','shop') not in ('shop','collaborator') then raise exception 'Loại sản phẩm không hợp lệ.'; end if;
  owner := nullif(p->>'collaborator_id','')::uuid;
  if (coalesce(p->>'sale_type','shop') = 'collaborator') <> (owner is not null) then raise exception 'Chọn chủ sở hữu cho hàng ký gửi.'; end if;
  if owner is not null and not exists(select 1 from public.members where id=owner and shop_id=s and role='collaborator' and active) then
   raise exception 'Cộng tác viên không hợp lệ.';
  end if;
  result := public.manager_command_v3(p_type,p);
  update public.products set sale_type=coalesce(p->>'sale_type','shop'),collaborator_id=owner
   where id=(result->>'id')::uuid and shop_id=s;
  return result;
 end if;
 if p_type = 'member' then
  if p->>'role' = 'collaborator' and exists(select 1 from public.shifts where user_id=(p->>'id')::uuid and shop_id=s and status='open') then
   raise exception 'Đóng ca trước khi đổi sang cộng tác viên.';
  end if;
  if p->>'role' <> 'collaborator' and (
   exists(select 1 from public.products where collaborator_id=(p->>'id')::uuid and shop_id=s) or
   exists(select 1 from public.order_items where collaborator_id=(p->>'id')::uuid and shop_id=s) or
   exists(select 1 from public.consignment_fees where collaborator_id=(p->>'id')::uuid and shop_id=s) or
   exists(select 1 from public.collaborator_spending where collaborator_id=(p->>'id')::uuid and shop_id=s) or
   exists(select 1 from public.consignment_requests where collaborator_id=(p->>'id')::uuid and shop_id=s)) then
   raise exception 'Hồ sơ có lịch sử ký gửi. Hãy vô hiệu hóa thay vì đổi vai trò.';
  end if;
 end if;
 return public.manager_command_v3(p_type,p);
end $$;
revoke all on function public.manager_command(text,jsonb) from public,anon;
grant execute on function public.manager_command(text,jsonb) to authenticated;

-- Allocate each order's paid total to its lines, including order-level discounts.
-- The largest remainders receive the last đồng, matching the reports calculation.
create function public.consignment_state(p_owner uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s uuid := public.my_shop(); u uuid := auth.uid(); owner uuid := coalesce(p_owner,auth.uid()); result jsonb;
begin
 if s is null or u is null then raise exception 'AUTH_REQUIRED'; end if;
 if owner <> u and not public.is_admin() then raise exception 'FORBIDDEN'; end if;
 if not exists(select 1 from public.members where id=owner and shop_id=s and role='collaborator') then raise exception 'Không tìm thấy cộng tác viên.'; end if;
 with gross as (
  select i.id,i.product_id,i.name,i.variant,i.quantity,i.price,o.id order_id,o.number,o.created_at,o.total,
         (i.price * i.quantity)::numeric line_gross,
         sum(i.price * i.quantity) over(partition by o.id)::numeric order_gross
  from public.order_items i join public.orders o on o.id=i.order_id and o.shop_id=i.shop_id
  where o.shop_id=s and o.status='completed'
 ), shares as (
  select g.*,case when order_gross > 0 then floor(line_gross * total / order_gross)::bigint else 0 end base,
         case when order_gross > 0 then line_gross * total / order_gross - floor(line_gross * total / order_gross) else 0 end remainder
  from gross g
 ), allocated as (
  select x.*,x.base + case when row_number() over(partition by order_id order by remainder desc,id) <=
    total - sum(base) over(partition by order_id) then 1 else 0 end net
  from shares x
 ), mine as (
  select a.* from allocated a join public.order_items i on i.id=a.id where i.collaborator_id=owner
 )
 select jsonb_build_object(
  'owner',(select to_jsonb(m) from public.members m where m.id=owner and m.shop_id=s),
  'products',coalesce((select jsonb_agg(to_jsonb(p)-'shop_id' order by p.name) from public.products p where p.shop_id=s and p.collaborator_id=owner),'[]'::jsonb),
  'revenue',coalesce((select sum(net) from mine),0),
  'units_sold',coalesce((select sum(quantity) from mine),0),
  'product_sales',coalesce((select jsonb_agg(jsonb_build_object('product_id',product_id,'units',units,'revenue',revenue)) from (select product_id,sum(quantity) units,sum(net) revenue from mine group by product_id) totals),'[]'::jsonb),
  'sales',coalesce((select jsonb_agg(jsonb_build_object('product_id',product_id,'name',name,'variant',variant,'quantity',quantity,'amount',net,'created_at',created_at,'order_number','IO-'||lpad(number::text,5,'0')) order by created_at desc) from (select * from mine order by created_at desc limit 100) recent),'[]'::jsonb),
  'spending',coalesce((select jsonb_agg(to_jsonb(x)-'shop_id' order by created_at desc) from public.collaborator_spending x where x.shop_id=s and x.collaborator_id=owner),'[]'::jsonb),
  'fees',coalesce((select jsonb_agg(to_jsonb(f)-'shop_id' order by month desc) from public.consignment_fees f where f.shop_id=s and f.collaborator_id=owner),'[]'::jsonb)
  ,'requests',coalesce((select jsonb_agg(to_jsonb(r)-'shop_id' order by created_at desc) from public.consignment_requests r where r.shop_id=s and r.collaborator_id=owner),'[]'::jsonb)
 ) into result;
 return result;
end $$;
revoke all on function public.consignment_state(uuid) from public,anon;
grant execute on function public.consignment_state(uuid) to authenticated;

create function public.consignment_command(p_type text,p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s uuid := public.my_shop(); u uuid := auth.uid(); owner uuid := coalesce(nullif(p->>'collaborator_id','')::uuid,auth.uid());
        target_month date := coalesce(nullif(p->>'month','')::date,date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')::date);
        amount_value bigint;
begin
 if s is null or u is null then raise exception 'AUTH_REQUIRED'; end if;
 if target_month <> date_trunc('month',target_month)::date or target_month < date '2020-01-01' or target_month > (date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh') + interval '1 month')::date then raise exception 'Tháng không hợp lệ.'; end if;
 if not exists(select 1 from public.members where id=owner and shop_id=s and role='collaborator' and (active or public.is_admin())) then raise exception 'Cộng tác viên không hợp lệ.'; end if;
 if p_type = 'request_fee' then
  if owner <> u then raise exception 'FORBIDDEN'; end if;
  insert into public.consignment_fees(shop_id,collaborator_id,month,amount,requested_at)
   select s,owner,target_month,consignment_fee,now() from public.members where id=owner
   on conflict(shop_id,collaborator_id,month) do update set requested_at=coalesce(public.consignment_fees.requested_at,now());
 elsif p_type = 'set_fee' then
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  amount_value := (p->>'amount')::bigint;
  if amount_value is null or amount_value < 0 or amount_value > 1000000000 then raise exception 'Phí ký gửi không hợp lệ.'; end if;
  update public.members set consignment_fee=amount_value where id=owner and shop_id=s;
 elsif p_type = 'record_spending' then
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  amount_value := (p->>'amount')::bigint;
  if amount_value is null or amount_value <= 0 or amount_value > 1000000000 or length(trim(coalesce(p->>'note',''))) not between 1 and 200 then raise exception 'Khoản chi không hợp lệ.'; end if;
  insert into public.collaborator_spending(shop_id,collaborator_id,amount,note,recorded_by) values(s,owner,amount_value,trim(p->>'note'),u);
 elsif p_type = 'confirm_fee' then
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  insert into public.consignment_fees(shop_id,collaborator_id,month,amount,paid_at,paid_by)
   select s,owner,target_month,consignment_fee,now(),u from public.members where id=owner
   on conflict(shop_id,collaborator_id,month) do update set paid_at=coalesce(public.consignment_fees.paid_at,now()),paid_by=coalesce(public.consignment_fees.paid_by,u);
 elsif p_type = 'request_product_change' then
  if owner <> u then raise exception 'FORBIDDEN'; end if;
  if length(trim(coalesce(p->>'note',''))) not between 1 and 500 then raise exception 'Nhập nội dung cần thay đổi.'; end if;
  if not exists(select 1 from public.products where id=(p->>'product_id')::uuid and shop_id=s and collaborator_id=owner) then raise exception 'Sản phẩm không thuộc tài khoản này.'; end if;
  insert into public.consignment_requests(shop_id,collaborator_id,product_id,note) values(s,owner,(p->>'product_id')::uuid,trim(p->>'note'));
 elsif p_type = 'resolve_product_change' then
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  update public.consignment_requests set resolved_at=now(),resolved_by=u
   where id=(p->>'request_id')::uuid and shop_id=s and collaborator_id=owner and resolved_at is null;
  if not found then raise exception 'Yêu cầu không tồn tại hoặc đã xử lý.'; end if;
 else raise exception 'Thao tác không được hỗ trợ.';
 end if;
 insert into public.audit_logs(shop_id,actor_id,action,detail) values(s,u,'consignment_'||p_type,owner::text||' '||target_month::text);
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.consignment_command(text,jsonb) from public,anon;
grant execute on function public.consignment_command(text,jsonb) to authenticated;

alter function public.manager_state() rename to manager_state_v2;
revoke all on function public.manager_state_v2() from public,anon;
-- The wrapper remains an invoker so both layers enforce table RLS.
grant execute on function public.manager_state_v2() to authenticated;
create function public.manager_state() returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 result := public.manager_state_v2();
 if public.is_admin() then
  result := result || jsonb_build_object('consignment_fees',coalesce((select jsonb_agg(to_jsonb(f)-'shop_id' order by f.month desc) from public.consignment_fees f where f.shop_id=public.my_shop()),'[]'::jsonb));
 end if;
 return result;
end $$;
revoke all on function public.manager_state() from public,anon;
grant execute on function public.manager_state() to authenticated;

-- Payroll uses the same paid-line allocation as the collaborator statement.
-- Regular products keep the configured bonus; consigned products pay the seller 5%.
create function public.consignment_payroll_sales(p_shop uuid,p_seller uuid,p_from timestamptz,p_to timestamptz)
returns table(regular_sales bigint,consigned_sales bigint) language sql stable security definer set search_path = '' as $$
 with gross as (
  select i.id,i.collaborator_id,o.id order_id,o.total,
         (i.price*i.quantity)::numeric line_gross,
         sum(i.price*i.quantity) over(partition by o.id)::numeric order_gross
  from public.orders o join public.order_items i on i.order_id=o.id and i.shop_id=o.shop_id
  where o.shop_id=p_shop and o.user_id=p_seller and o.status='completed' and o.created_at>=p_from and o.created_at<p_to
 ), shares as (
  select g.*,case when order_gross>0 then floor(line_gross*total/order_gross)::bigint else 0 end base,
         case when order_gross>0 then line_gross*total/order_gross-floor(line_gross*total/order_gross) else 0 end remainder from gross g
 ), allocated as (
  select x.*,x.base+case when row_number() over(partition by order_id order by remainder desc,id)<=total-sum(base) over(partition by order_id) then 1 else 0 end net from shares x
 )
 select coalesce(sum(net) filter(where collaborator_id is null),0)::bigint,
        coalesce(sum(net) filter(where collaborator_id is not null),0)::bigint from allocated;
$$;
revoke all on function public.consignment_payroll_sales(uuid,uuid,timestamptz,timestamptz) from public,anon,authenticated;

create or replace function public.payroll_preview(p_start date,p_end date) returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop();m record;r record;from_time timestamptz;to_time timestamptz;lo timestamptz;hi timestamptz;
 seconds numeric;base_value numeric;sales_value bigint;bonus_value numeric;segment_seconds numeric;regular_value bigint;consigned_value bigint;lines jsonb:='[]'::jsonb;
begin
 if not public.is_admin() or s is null then raise exception 'FORBIDDEN';end if;
 if p_start is null or p_end is null or p_end<p_start or p_end-p_start>365 then raise exception 'Kỳ lương không hợp lệ.';end if;
 from_time:=p_start::timestamp at time zone 'Asia/Ho_Chi_Minh';to_time:=(p_end+1)::timestamp at time zone 'Asia/Ho_Chi_Minh';
 for m in select * from public.members where shop_id=s and role<>'collaborator' order by name loop
  seconds:=0;base_value:=0;sales_value:=0;bonus_value:=0;
  for r in select *,lead(effective_at,1,'infinity'::timestamptz) over(order by effective_at) next_at from public.pay_rules where user_id=m.id order by effective_at loop
   lo:=greatest(from_time,r.effective_at);hi:=least(to_time,r.next_at);
   if hi<=lo then continue;end if;
   select coalesce(sum(greatest(0,extract(epoch from least(ended_at,hi)-greatest(started_at,lo)))),0) into segment_seconds from public.shifts where user_id=m.id and shop_id=s and ended_at is not null and started_at<hi and ended_at>lo;
   select x.regular_sales,x.consigned_sales into regular_value,consigned_value from public.consignment_payroll_sales(s,m.id,lo,hi) x;
   seconds:=seconds+segment_seconds;base_value:=base_value+segment_seconds/3600*r.hourly_rate;
   sales_value:=sales_value+regular_value+consigned_value;
   bonus_value:=bonus_value+regular_value*r.bonus_percent/100+consigned_value*0.05;
  end loop;
  lines:=lines||jsonb_build_array(jsonb_build_object('user_id',m.id,'name',m.name,'minutes',seconds/60,'base',round(base_value),'sales',sales_value,'bonus',round(bonus_value),'adjustment',0,'note','','total',round(base_value)+round(bonus_value)));
 end loop;
 return lines;
end $$;
