-- Collaborators use the existing checkout contract with a restricted catalog.
create function public.collaborator_checkout(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();s uuid:=public.my_shop();v_id uuid;ord public.orders%rowtype;sh public.shifts%rowtype;prod public.products%rowtype;
 l jsonb;q integer;price_value bigint;total_value bigint:=0;cash_value bigint;transfer_value bigint;card_value bigint;discount_value bigint;note_value text;item_id uuid;cost_value bigint;hash_value text;
begin
 if s is null or u is null or not public.is_collaborator() then raise exception 'FORBIDDEN';end if;
  v_id:=(p->>'id')::uuid;
  perform pg_advisory_xact_lock(hashtextextended(v_id::text,0));
  hash_value:=encode(extensions.digest(p::text,'sha256'),'hex');
  select * into ord from public.orders where id=v_id;
  if found then
   if ord.shop_id<>s or ord.user_id<>u or ord.payload_hash<>hash_value then raise exception 'Mã giao dịch đã được dùng cho dữ liệu khác.'; end if;
   return jsonb_build_object('id',ord.id,'duplicate',true);
  end if;
  if nullif(p->>'shift_id','') is not null then raise exception 'POS ký gửi không dùng ca nhân viên.';end if;
  if jsonb_typeof(p->'lines')<>'array' or jsonb_array_length(p->'lines') not between 1 and 100 then raise exception 'Giỏ hàng không hợp lệ.'; end if;
  if (select count(*) from jsonb_array_elements(p->'lines'))<>(select count(distinct x->>'product_id') from jsonb_array_elements(p->'lines') x) then raise exception 'Sản phẩm bị trùng.'; end if;
  perform 1 from public.products where shop_id=s and id in(select (x->>'product_id')::uuid from jsonb_array_elements(p->'lines') x) order by id for update;
  for l in select * from jsonb_array_elements(p->'lines') loop
   q:=(l->>'quantity')::integer;price_value:=(l->>'price')::bigint;
   if q is null or q not between 1 and 999 or price_value is null or price_value not between 0 and 1000000000 then raise exception 'Số lượng hoặc giá không hợp lệ.'; end if;
   select * into prod from public.products where id=(l->>'product_id')::uuid and shop_id=s;
   if not found or prod.sale_type<>'collaborator' or prod.collaborator_id is distinct from u or not prod.active then raise exception 'Sản phẩm không còn được bán.'; end if;
   if prod.price<>price_value or (not coalesce((p->>'offline')::boolean,false) and prod.stock<q) then raise exception 'Giá hoặc tồn kho đã thay đổi. Kiểm tra lại giỏ hàng.'; end if;
   total_value:=total_value+q*price_value;
  end loop;
  cash_value:=(p->>'cash')::bigint;
  transfer_value:=(p->>'transfer')::bigint;
  card_value:=coalesce((p->>'card')::bigint, 0);
  discount_value:=coalesce((p->>'discount')::bigint, 0);
  note_value:=coalesce(p->>'note', '');

  if discount_value>total_value then raise exception 'Giảm giá vượt quá tạm tính.';end if;
  total_value := GREATEST(0::bigint, total_value - discount_value);
  if cash_value is null or transfer_value is null or cash_value<0 or transfer_value<0 or card_value<0 or discount_value<0 or cash_value+transfer_value+card_value<>total_value then
   raise exception 'Thanh toán không khớp tổng đơn.';
  end if;
  if (p->>'occurred_at')::timestamptz>now()+interval '5 minutes' or (sh.id is not null and (p->>'occurred_at')::timestamptz<sh.started_at-interval '5 minutes') then raise exception 'Thời gian đơn không hợp lệ.'; end if;

  insert into public.orders(id,shop_id,user_id,shift_id,created_at,total,cash,transfer,card,discount,note,payload_hash)
  values(v_id,s,u,sh.id,(p->>'occurred_at')::timestamptz,total_value,cash_value,transfer_value,card_value,discount_value,note_value,hash_value);

  for l in select * from jsonb_array_elements(p->'lines') loop
   select * into prod from public.products where id=(l->>'product_id')::uuid and shop_id=s;
   q:=(l->>'quantity')::integer;price_value:=(l->>'price')::bigint;
   insert into public.order_items(shop_id,order_id,product_id,name,variant,price,quantity) values(s,v_id,prod.id,prod.name,prod.variant,price_value,q) returning id into item_id;
   select cost into cost_value from public.product_costs where product_id=prod.id;
   insert into public.order_costs values(item_id,s,coalesce(cost_value,0));
   update public.products set stock=stock-q where id=prod.id;
   insert into public.inventory_movements(shop_id,product_id,order_id,quantity,reason,actor_id) values(s,prod.id,v_id,-q,'Bán hàng',u);
   if prod.stock-q<0 then insert into public.audit_logs(shop_id,actor_id,action,detail) values(s,u,'negative_stock',prod.sku); end if;
  end loop;

  if cash_value>0 then insert into public.transactions(shop_id,order_id,shift_id,method,amount,kind) values(s,v_id,sh.id,'cash',cash_value,'sale'); end if;
  if transfer_value>0 then insert into public.transactions(shop_id,order_id,shift_id,method,amount,kind) values(s,v_id,sh.id,'bank_transfer',transfer_value,'sale'); end if;
  if card_value>0 then insert into public.transactions(shop_id,order_id,shift_id,method,amount,kind) values(s,v_id,sh.id,'card',card_value,'sale'); end if;

 insert into public.audit_logs(shop_id,actor_id,action,detail) values(s,u,'collaborator_checkout',v_id::text);
 return jsonb_build_object('id',v_id);
end $$;
revoke all on function public.collaborator_checkout(jsonb) from public,anon,authenticated;

alter function public.manager_command(text,jsonb) rename to manager_command_v6;
revoke all on function public.manager_command_v6(text,jsonb) from public,anon,authenticated;
create function public.manager_command(p_type text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if public.is_collaborator() and p_type='checkout' then return public.collaborator_checkout(p);end if;
 return public.manager_command_v6(p_type,p);
end $$;
revoke all on function public.manager_command(text,jsonb) from public,anon;
grant execute on function public.manager_command(text,jsonb) to authenticated;

-- Only orders created by this collaborator are exposed to the shared POS history.
-- Mixed orders sold by staff remain accessible only through scoped reports.
create function public.collaborator_order_visible(p_order uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.is_collaborator() and exists(select 1 from public.orders o where o.id=p_order and o.shop_id=public.my_shop() and o.user_id=auth.uid() and o.shift_id is null)
 and exists(select 1 from public.order_items i where i.order_id=p_order)
 and not exists(select 1 from public.order_items i where i.order_id=p_order and i.collaborator_id is distinct from auth.uid());
$$;
revoke all on function public.collaborator_order_visible(uuid) from public,anon;
grant execute on function public.collaborator_order_visible(uuid) to authenticated;
drop policy order_read on public.orders;
create policy order_read on public.orders for select to authenticated using(shop_id=public.my_shop() and
 (public.is_admin() or (public.is_collaborator() and public.collaborator_order_visible(id))
 or (not public.is_collaborator() and user_id=auth.uid() and public.own_open_shift(shift_id))));
