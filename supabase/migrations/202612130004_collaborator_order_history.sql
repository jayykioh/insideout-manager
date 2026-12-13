-- Collaborator history projects only owned lines from every seller's orders.
-- Raw order table access remains restricted; mixed-order totals and notes stay private.
create function public.collaborator_order_history() returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop();owner uuid:=auth.uid();result jsonb;
begin
 if s is null or owner is null or not public.is_collaborator() then raise exception 'FORBIDDEN';end if;
 with gross as (
  select i.id,i.collaborator_id,i.product_id,i.name,i.variant,i.quantity,i.price,
   o.id order_id,o.number,o.created_at,o.total,o.user_id seller_id,o.status,o.note,
   coalesce(m.name,'Nhân viên cũ') seller_name,
   (i.price*i.quantity)::numeric line_gross,
   sum(i.price*i.quantity) over(partition by o.id)::numeric order_gross
  from public.order_items i join public.orders o on o.id=i.order_id and o.shop_id=i.shop_id
   left join public.members m on m.id=o.user_id and m.shop_id=o.shop_id
  where o.shop_id=s
 ), shares as (
  select g.*,case when order_gross>0 then floor(line_gross*total/order_gross)::bigint else 0 end base,
   case when order_gross>0 then line_gross*total/order_gross-floor(line_gross*total/order_gross) else 0 end remainder
  from gross g
 ), allocated as (
  select x.*,x.base+case when row_number() over(partition by order_id order by remainder desc,id)
   <=total-sum(base) over(partition by order_id) then 1 else 0 end net
  from shares x
 ), mine as (select * from allocated where collaborator_id=owner), grouped as (
 select order_id,number,created_at,seller_id,seller_name,status,max(note) note,
 sum(net)::bigint total,sum(line_gross-net)::bigint discount,
 jsonb_agg(jsonb_build_object('product_id',product_id,'name',name,'variant',variant,'price',price,'quantity',quantity,'collaborator_id',owner,'net_total',net) order by id) lines
 from mine group by order_id,number,created_at,seller_id,seller_name,status
), payment_shares as (
 select g.order_id,g.total,p.method,
 case when o.total>0 then floor(p.amount::numeric*g.total/o.total)::bigint else 0 end base,
 case when o.total>0 then p.amount::numeric*g.total/o.total-floor(p.amount::numeric*g.total/o.total) else 0 end remainder
 from grouped g join public.orders o on o.id=g.order_id
 cross join lateral (values ('cash',o.cash,1),('bank_transfer',o.transfer,2),('card',o.card,3)) p(method,amount,position)
), payments as (
 select x.*,base+case when row_number() over(partition by order_id order by remainder desc,method)<=total-sum(base) over(partition by order_id) then 1 else 0 end amount
 from payment_shares x
), payment_totals as (
 select order_id,sum(amount) filter(where method='cash') cash,sum(amount) filter(where method='bank_transfer') transfer,sum(amount) filter(where method='card') card
 from payments group by order_id
)
 select coalesce(jsonb_agg(jsonb_build_object('id',g.order_id,'number','IO-'||lpad(g.number::text,5,'0'),
 'created_at',g.created_at,'user_id',g.seller_id,'seller_name',g.seller_name,'status',g.status,
 'scope','collaborator','total',g.total,'discount',g.discount,'lines',g.lines,
 'cash',p.cash,'transfer',p.transfer,'card',p.card,
 'payment_method',case when p.card>0 then 'card' when p.transfer>0 then 'bank_transfer' else 'cash' end,
 'note',case when g.seller_id=owner then g.note else '' end) order by g.created_at desc,g.order_id),'[]'::jsonb)
 into result from grouped g join payment_totals p using(order_id);
 return result;
end $$;
revoke all on function public.collaborator_order_history() from public,anon;
grant execute on function public.collaborator_order_history() to authenticated;

create or replace function public.manager_state() returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 result:=public.manager_state_v2();
 if public.is_collaborator() then
  result:=jsonb_set(result,'{orders}',public.collaborator_order_history());
 elsif public.is_admin() then
  result:=result||jsonb_build_object('consignment_fees',coalesce((select jsonb_agg(to_jsonb(f)-'shop_id' order by f.month desc) from public.consignment_fees f where f.shop_id=public.my_shop()),'[]'::jsonb));
 end if;
 return result;
end $$;
