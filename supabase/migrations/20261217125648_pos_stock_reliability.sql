-- Keep the existing transactional checkout, ownership, and receipt hash logic.
-- Allow price overrides only for administrators, including queued sales.
do $$
declare definition text; updated text;
begin
 select pg_get_functiondef('public.manager_command_v1(text,jsonb)'::regprocedure) into definition;
 updated:=replace(definition,
  'if not coalesce((p->>''offline'')::boolean,false) and (prod.price<>price_value or prod.stock<q) then',
  'if (not a and prod.price<>price_value) or (not coalesce((p->>''offline'')::boolean,false) and prod.stock<q) then');
 if updated=definition then raise exception 'Checkout stock/price guard not found';end if;
 definition:=updated;
 updated:=replace(definition,
  'total_value := GREATEST(0::bigint, total_value - discount_value);',
  'if discount_value>total_value then raise exception ''Giảm giá vượt quá tạm tính.'';end if;
   total_value := GREATEST(0::bigint, total_value - discount_value);');
 if updated=definition then raise exception 'Checkout discount guard not found';end if;
 execute updated;

 select pg_get_functiondef('public.manager_command_v2(text,jsonb)'::regprocedure) into definition;
 updated:=replace(definition,
  'if price is null or price<>(line->>''price'')::bigint then',
  'if price is null or (not a and price<>(line->>''price'')::bigint) then');
 -- Some deployed databases retain a full checkout implementation in v2
 -- instead of the operations wrapper. Patch its locked stock check as well.
 if updated=definition then
  updated:=replace(definition,
   'if not coalesce((p->>''offline'')::boolean,false) and (prod.price<>price_value or prod.stock<q) then',
   'if (not a and prod.price<>price_value) or (not coalesce((p->>''offline'')::boolean,false) and prod.stock<q) then');
  if updated=definition then raise exception 'Checkout wrapper price guard not found';end if;
  updated:=replace(updated,
   'total_value := GREATEST(0::bigint, total_value - discount_value);',
   'if discount_value>total_value then raise exception ''Giảm giá vượt quá tạm tính.'';end if;
    total_value := GREATEST(0::bigint, total_value - discount_value);');
 end if;
 if updated=definition then raise exception 'Checkout wrapper price guard not found';end if;
 execute updated;
end $$;

-- Stock edits and product metadata save together. Old clients, which do not
-- send expected_stock, retain their original metadata-only save behavior.
alter function public.manager_command(text,jsonb) rename to manager_command_v7;
revoke all on function public.manager_command_v7(text,jsonb) from public,anon,authenticated;
create function public.manager_command(p_type text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop();u uuid:=auth.uid();old_stock integer;new_stock integer;result jsonb;
begin
 if s is null or u is null then raise exception 'AUTH_REQUIRED';end if;
 if p_type='product' and nullif(p->>'id','') is not null and p ? 'expected_stock' then
  if not public.is_admin() then raise exception 'FORBIDDEN';end if;
  -- Match the existing manager command's lock order before taking a row lock.
  perform pg_advisory_xact_lock(hashtextextended(s::text,2));
  select stock into old_stock from public.products where id=(p->>'id')::uuid and shop_id=s for update;
  if not found then raise exception 'Không tìm thấy sản phẩm.';end if;
  new_stock:=(p->>'stock')::integer;
  if new_stock is null or new_stock not between 0 and 999999 or p->>'expected_stock' is null then
   raise exception 'Số lượng tồn kho không hợp lệ.';
  end if;
  if new_stock<>(p->>'expected_stock')::integer then
   if old_stock<>(p->>'expected_stock')::integer then
    raise exception 'Tồn kho đã thay đổi. Đóng và mở lại sản phẩm để kiểm tra số lượng mới.';
   end if;
   perform public.manager_command_v7('stock',jsonb_build_object('id',p->>'id','quantity',new_stock-old_stock,'reason','Sửa số lượng trong sản phẩm'));
  end if;
 end if;
 result:=public.manager_command_v7(p_type,p);
 return result;
end $$;
revoke all on function public.manager_command(text,jsonb) from public,anon;
grant execute on function public.manager_command(text,jsonb) to authenticated;

alter function public.consignment_save_product(jsonb) rename to consignment_save_product_v1;
revoke all on function public.consignment_save_product_v1(jsonb) from public,anon,authenticated;
create function public.consignment_save_product(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop();u uuid:=auth.uid();old_stock integer;new_stock integer;result jsonb;
begin
 if s is null or u is null or not public.is_collaborator() then raise exception 'FORBIDDEN';end if;
 if nullif(p->>'id','') is not null and p ? 'expected_stock' then
  select stock into old_stock from public.products
   where id=(p->>'id')::uuid and shop_id=s and collaborator_id=u and sale_type='collaborator' for update;
  if not found then raise exception 'Sản phẩm không thuộc tài khoản này.';end if;
  new_stock:=(p->>'stock')::integer;
  if new_stock is null or new_stock not between 0 and 999999 or p->>'expected_stock' is null then
   raise exception 'Số lượng tồn kho không hợp lệ.';
  end if;
  if new_stock<>(p->>'expected_stock')::integer then
   if old_stock<>(p->>'expected_stock')::integer then
    raise exception 'Tồn kho đã thay đổi. Đóng và mở lại sản phẩm để kiểm tra số lượng mới.';
   end if;
   perform public.consignment_adjust_stock((p->>'id')::uuid,new_stock-old_stock,'Sửa số lượng trong sản phẩm');
  end if;
 end if;
 result:=public.consignment_save_product_v1(p);
 return result;
end $$;
revoke all on function public.consignment_save_product(jsonb) from public,anon;
grant execute on function public.consignment_save_product(jsonb) to authenticated;
