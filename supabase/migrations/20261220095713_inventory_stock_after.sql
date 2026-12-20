-- Freeze the balance at the time of each movement, after its stock update.
alter table public.inventory_movements add column stock_after integer;

-- Older rows have no snapshot. Reverse the complete ledger from current stock;
-- leave ambiguous same-timestamp rows unknown rather than inventing an order.
with balances as (
 select m.id,
  p.stock-coalesce(sum(m.quantity) over(partition by m.shop_id,m.product_id order by m.created_at desc,m.id desc rows between unbounded preceding and 1 preceding),0) as balance,
  count(*) over(partition by m.shop_id,m.product_id,m.created_at) as simultaneous
 from public.inventory_movements m
 join public.products p on p.shop_id=m.shop_id and p.id=m.product_id
)
update public.inventory_movements m set stock_after=b.balance::integer
from balances b where m.id=b.id and b.simultaneous=1;

create function public.capture_inventory_stock_after() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 select stock into new.stock_after from public.products
  where id=new.product_id and shop_id=new.shop_id;
 if not found then raise exception 'Không tìm thấy sản phẩm của biến động kho.';end if;
 new.created_at:=clock_timestamp();
 return new;
end $$;
revoke all on function public.capture_inventory_stock_after() from public,anon,authenticated;
create trigger inventory_stock_after before insert on public.inventory_movements
for each row execute function public.capture_inventory_stock_after();
