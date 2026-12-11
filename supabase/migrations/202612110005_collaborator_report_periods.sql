-- One filtered dataset powers totals, breakdowns and paginated history.
create function public.consignment_report(p_from date default null,p_to date default null,p_limit integer default 25,p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop(); owner uuid:=auth.uid(); result jsonb;
begin
 if s is null or owner is null or not public.is_collaborator() then raise exception 'FORBIDDEN';end if;
 if (p_from is null)<>(p_to is null) or p_from>p_to or p_limit is null or p_limit not between 1 and 50 or p_offset is null or p_offset<0 then raise exception 'Khoảng ngày hoặc trang không hợp lệ.';end if;
 with gross as (
  select i.id,i.collaborator_id,i.product_id,i.name,i.variant,i.quantity,i.price,
   o.id order_id,o.number,o.created_at,o.total,o.user_id seller_id,
   coalesce(m.name,'Nhân viên cũ') seller_name,
   (i.price*i.quantity)::numeric line_gross,
   sum(i.price*i.quantity) over(partition by o.id)::numeric order_gross
  from public.order_items i join public.orders o on o.id=i.order_id and o.shop_id=i.shop_id
   left join public.members m on m.id=o.user_id and m.shop_id=o.shop_id
  where o.shop_id=s and o.status='completed'
   and (p_from is null or o.created_at >= (p_from::timestamp at time zone 'Asia/Ho_Chi_Minh'))
   and (p_to is null or o.created_at < ((p_to+1)::timestamp at time zone 'Asia/Ho_Chi_Minh'))
 ), shares as (
  select g.*,case when order_gross>0 then floor(line_gross*total/order_gross)::bigint else 0 end base,
   case when order_gross>0 then line_gross*total/order_gross-floor(line_gross*total/order_gross) else 0 end remainder
  from gross g
 ), allocated as (
  select x.*,x.base+case when row_number() over(partition by order_id order by remainder desc,id)
   <=total-sum(base) over(partition by order_id) then 1 else 0 end net
  from shares x
 ), mine as (select * from allocated where collaborator_id=owner)
 select jsonb_build_object(
 'total',(select count(*) from mine),
 'revenue',coalesce((select sum(net) from mine),0),
 'gross',coalesce((select sum(line_gross) from mine),0),
 'discount',coalesce((select sum(line_gross-net) from mine),0),
 'units',coalesce((select sum(quantity) from mine),0),
 'orders',(select count(distinct order_id) from mine),
 'commission',coalesce((select round(sum(net)*0.05) from mine),0),
 'spending',coalesce((select sum(amount) from public.collaborator_spending where shop_id=s and collaborator_id=owner and (p_from is null or created_at>=(p_from::timestamp at time zone 'Asia/Ho_Chi_Minh')) and (p_to is null or created_at<((p_to+1)::timestamp at time zone 'Asia/Ho_Chi_Minh'))),0),
 'fees_paid',coalesce((select sum(amount) from public.consignment_fees where shop_id=s and collaborator_id=owner and paid_at is not null and (p_from is null or paid_at>=(p_from::timestamp at time zone 'Asia/Ho_Chi_Minh')) and (p_to is null or paid_at<((p_to+1)::timestamp at time zone 'Asia/Ho_Chi_Minh'))),0),
 'products',coalesce((select jsonb_agg(to_jsonb(x) order by x.revenue desc,x.name) from (select product_id,name,variant,sum(quantity) units,sum(net) revenue from mine group by product_id,name,variant) x),'[]'::jsonb),
 'sellers',coalesce((select jsonb_agg(to_jsonb(x) order by x.revenue desc,x.seller_name) from (select seller_id,seller_name,count(distinct order_id) orders,sum(quantity) units,sum(net) revenue from mine group by seller_id,seller_name) x),'[]'::jsonb),
 'days',coalesce((select jsonb_agg(to_jsonb(x) order by x.day desc) from (select (created_at at time zone 'Asia/Ho_Chi_Minh')::date as day,count(distinct order_id) orders,sum(quantity) units,sum(net) revenue from mine group by 1) x),'[]'::jsonb),
 'months',coalesce((select jsonb_agg(to_jsonb(x) order by x.month desc) from (select to_char(created_at at time zone 'Asia/Ho_Chi_Minh','YYYY-MM') as month,count(distinct order_id) orders,sum(quantity) units,sum(net) revenue from mine group by 1) x),'[]'::jsonb),
 'sales',coalesce((select jsonb_agg(jsonb_build_object('product_id',product_id,'name',name,'variant',variant,'quantity',quantity,'amount',net,'gross',line_gross,'discount',line_gross-net,'created_at',created_at,'order_number','IO-'||lpad(number::text,5,'0'),'seller_id',seller_id,'seller_name',seller_name) order by created_at desc,id desc) from (select * from mine order by created_at desc,id desc limit p_limit offset p_offset) page),'[]'::jsonb)
 ) into result;
 return result;
end $$;
revoke all on function public.consignment_report(date,date,integer,integer) from public,anon;
grant execute on function public.consignment_report(date,date,integer,integer) to authenticated;
