-- Existing sales predate ownership snapshots. Attribute only unassigned lines of
-- products currently marked as consigned; never rewrite an assigned owner.
update public.order_items i set collaborator_id=p.collaborator_id
from public.products p
where i.shop_id=p.shop_id and i.product_id=p.id and i.collaborator_id is null
  and p.sale_type='collaborator' and p.collaborator_id is not null;

-- Future admin conversions of an existing product receive the same one-time
-- attribution. Later owner changes keep the owner already frozen on each line.
alter function public.manager_command(text,jsonb) rename to manager_command_v5;
revoke all on function public.manager_command_v5(text,jsonb) from public,anon,authenticated;
create function public.manager_command(p_type text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop(); result jsonb;
begin
 if s is null or auth.uid() is null then raise exception 'AUTH_REQUIRED';end if;
 result:=public.manager_command_v5(p_type,p);
 if p_type='product' then
  update public.order_items i set collaborator_id=prod.collaborator_id
   from public.products prod
   where prod.id=(result->>'id')::uuid and prod.shop_id=s and prod.sale_type='collaborator'
     and prod.collaborator_id is not null and i.shop_id=s and i.product_id=prod.id
     and i.collaborator_id is null;
 end if;
 return result;
end $$;
revoke all on function public.manager_command(text,jsonb) from public,anon;
grant execute on function public.manager_command(text,jsonb) to authenticated;

create function public.consignment_save_product(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop();u uuid:=auth.uid();v_id uuid;existing public.products%rowtype;
 v_name text:=trim(coalesce(p->>'name',''));v_sku text:=trim(coalesce(p->>'sku',''));
 v_category text:=trim(coalesce(p->>'category',''));v_variant text:=trim(coalesce(p->>'variant',''));
 v_kind text:=p->>'kind';v_color text:=p->>'color';v_price bigint:=(p->>'price')::bigint;
 v_stock integer:=(p->>'stock')::integer;v_active boolean:=(p->>'active')::boolean;
begin
 if s is null or u is null or not public.is_collaborator() then raise exception 'FORBIDDEN';end if;
 if length(v_name) not between 1 and 120 or length(v_sku) not between 1 and 40
    or length(v_category) not between 1 and 100 or length(v_variant) not between 1 and 100
    or v_kind is null or v_kind not in ('tee','hoodie','pants','bag','cap')
    or v_color is null or v_color !~ '^#[0-9a-fA-F]{6}$'
    or v_price is null or v_price not between 0 and 1000000000
    or v_stock is null or v_stock not between 0 and 999999 or v_active is null then
  raise exception 'Thông tin sản phẩm không hợp lệ.';
 end if;
 if exists(select 1 from public.products where shop_id=s and sku=v_sku and id is distinct from nullif(p->>'id','')::uuid) then
  raise exception 'SKU đã tồn tại.';
 end if;
 if nullif(p->>'id','') is not null then
  v_id:=(p->>'id')::uuid;
  select * into existing from public.products where id=v_id and shop_id=s and collaborator_id=u and sale_type='collaborator' for update;
  if not found then raise exception 'Sản phẩm không thuộc tài khoản này.';end if;
  update public.products set name=v_name,sku=v_sku,category=v_category,variant=v_variant,
   kind=v_kind,color=v_color,price=v_price,active=v_active where id=v_id and shop_id=s;
 else
  v_id:=gen_random_uuid();
  insert into public.products(id,shop_id,name,sku,category,variant,price,stock,active,color,kind,sale_type,collaborator_id)
   values(v_id,s,v_name,v_sku,v_category,v_variant,v_price,v_stock,v_active,v_color,v_kind,'collaborator',u);
  insert into public.product_costs(product_id,shop_id,cost) values(v_id,s,0);
  if v_stock>0 then
   insert into public.inventory_movements(shop_id,product_id,quantity,reason,actor_id)
    values(s,v_id,v_stock,'Nhập hàng ký gửi',u);
  end if;
 end if;
 insert into public.audit_logs(shop_id,actor_id,action,detail) values(s,u,'consignment_save_product',v_id::text);
 return jsonb_build_object('id',v_id);
end $$;
revoke all on function public.consignment_save_product(jsonb) from public,anon;
grant execute on function public.consignment_save_product(jsonb) to authenticated;

create function public.consignment_adjust_stock(p_product uuid,p_quantity integer,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop();u uuid:=auth.uid();
begin
 if s is null or u is null or not public.is_collaborator() then raise exception 'FORBIDDEN';end if;
 if p_quantity is null or p_quantity=0 or abs(p_quantity)>999999 or length(trim(coalesce(p_reason,''))) not between 1 and 200 then
  raise exception 'Số lượng hoặc lý do không hợp lệ.';
 end if;
 update public.products set stock=stock+p_quantity
  where id=p_product and shop_id=s and collaborator_id=u and sale_type='collaborator'
    and stock+p_quantity between 0 and 999999;
 if not found then raise exception 'Sản phẩm không thuộc tài khoản hoặc tồn kho không đủ.';end if;
 insert into public.inventory_movements(shop_id,product_id,quantity,reason,actor_id)
  values(s,p_product,p_quantity,trim(p_reason),u);
 insert into public.audit_logs(shop_id,actor_id,action,detail)
  values(s,u,'consignment_adjust_stock',p_product::text||' '||p_quantity::text);
 return jsonb_build_object('id',p_product);
end $$;
revoke all on function public.consignment_adjust_stock(uuid,integer,text) from public,anon;
grant execute on function public.consignment_adjust_stock(uuid,integer,text) to authenticated;

-- Paginated paid-line history with the employee who completed each order.
create function public.consignment_sales(p_owner uuid default null,p_limit integer default 25,p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop();u uuid:=auth.uid();owner uuid:=coalesce(p_owner,auth.uid());result jsonb;
begin
 if s is null or u is null or (owner<>u and not public.is_admin()) then raise exception 'FORBIDDEN';end if;
 if not exists(select 1 from public.members where id=owner and shop_id=s and role='collaborator') then raise exception 'Không tìm thấy cộng tác viên.';end if;
 if p_limit is null or p_limit not between 1 and 50 or p_offset is null or p_offset<0 then raise exception 'Trang không hợp lệ.';end if;
 with gross as (
  select i.id,i.collaborator_id,i.product_id,i.name,i.variant,i.quantity,i.price,
   o.id order_id,o.number,o.created_at,o.total,o.user_id seller_id,
   coalesce(m.name,'Nhân viên cũ') seller_name,
   (i.price*i.quantity)::numeric line_gross,
   sum(i.price*i.quantity) over(partition by o.id)::numeric order_gross
  from public.order_items i join public.orders o on o.id=i.order_id and o.shop_id=i.shop_id
   left join public.members m on m.id=o.user_id and m.shop_id=o.shop_id
  where o.shop_id=s and o.status='completed'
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
  'sales',coalesce((select jsonb_agg(jsonb_build_object('product_id',product_id,'name',name,'variant',variant,
   'quantity',quantity,'amount',net,'created_at',created_at,'order_number','IO-'||lpad(number::text,5,'0'),
   'seller_id',seller_id,'seller_name',seller_name) order by created_at desc,id desc)
   from (select * from mine order by created_at desc,id desc limit p_limit offset p_offset) page),'[]'::jsonb)
 ) into result;
 return result;
end $$;
revoke all on function public.consignment_sales(uuid,integer,integer) from public,anon;
grant execute on function public.consignment_sales(uuid,integer,integer) to authenticated;
