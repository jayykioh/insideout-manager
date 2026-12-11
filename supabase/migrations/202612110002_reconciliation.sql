-- Admin cash / tech balance checkpoints. Existing sales and expenses keep their meaning.
alter table public.expenses add column payment_method text check (payment_method in ('cash','bank_transfer','card'));

-- Immutable deltas survive later payment edits, which delete and reinsert sale rows.
-- The shop lock gives a checkpoint a clean boundary around concurrent writes.
create table public.reconciliation_movements (
 id bigint generated always as identity primary key,
 shop_id uuid not null references public.shops(id),
 occurred_at timestamptz not null default clock_timestamp(),
 kind text not null check(kind in ('sale','expense')),
 transaction_id uuid,expense_id uuid,
 method text,amount bigint not null
);
create index reconciliation_movements_period on public.reconciliation_movements(shop_id,occurred_at,id);
revoke all on public.reconciliation_movements from public,anon,authenticated;

create function public.track_reconciliation_transaction() returns trigger language plpgsql security definer set search_path='' as $$
declare row_value public.transactions%rowtype;
begin
 row_value:=case when tg_op='DELETE' then old else new end;
 if row_value.kind in ('sale','reversal') then
  perform pg_advisory_xact_lock(hashtextextended(row_value.shop_id::text,77));
  insert into public.reconciliation_movements(shop_id,kind,transaction_id,method,amount)
   values(row_value.shop_id,'sale',row_value.id,row_value.method,case when tg_op='DELETE' then -row_value.amount else row_value.amount end);
 end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
create trigger track_reconciliation_transaction before insert or delete on public.transactions
 for each row execute function public.track_reconciliation_transaction();

create function public.track_reconciliation_expense() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.shop_id::text,77));
 insert into public.reconciliation_movements(shop_id,kind,expense_id,amount)
  values(new.shop_id,'expense',new.id,new.amount);
 return new;
end $$;
create trigger track_reconciliation_expense before insert on public.expenses
 for each row execute function public.track_reconciliation_expense();

alter function public.manager_command(text,jsonb) rename to manager_command_v4;
revoke all on function public.manager_command_v4(text,jsonb) from public,anon,authenticated;
create function public.manager_command(p_type text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop();u uuid:=auth.uid();v_id uuid;v_amount bigint;v_note text;v_method text;
begin
 if s is null or u is null then raise exception 'AUTH_REQUIRED';end if;
 if p_type='expense' and p ? 'payment_method' then
  if not public.is_admin() then raise exception 'FORBIDDEN';end if;
  v_amount:=(p->>'amount')::bigint;v_note:=trim(coalesce(p->>'note',''));v_method:=p->>'payment_method';
  if v_amount is null or v_amount<=0 or v_amount>1000000000 or v_note='' or v_method is null or v_method not in ('cash','bank_transfer','card') then raise exception 'Khoản chi hoặc nguồn tiền không hợp lệ.';end if;
  insert into public.expenses(shop_id,amount,category,note,actor_id,payment_method)
   values(s,v_amount,p->>'category',v_note,u,v_method) returning id into v_id;
  insert into public.transactions(shop_id,method,amount,kind) values(s,'expense',-v_amount,'expense');
  insert into public.audit_logs(shop_id,actor_id,action,detail) values(s,u,'expense',v_note);
  return jsonb_build_object('ok',true,'id',v_id);
 end if;
 return public.manager_command_v4(p_type,p);
end $$;
revoke all on function public.manager_command(text,jsonb) from public,anon;
grant execute on function public.manager_command(text,jsonb) to authenticated;

create table public.reconciliation_checkpoints (
 id uuid primary key default gen_random_uuid(),shop_id uuid not null references public.shops(id),
 previous_id uuid references public.reconciliation_checkpoints(id),
 created_at timestamptz not null default now(),created_by uuid not null references auth.users(id),
 actual_cash bigint not null check(actual_cash>=0),actual_tech bigint not null check(actual_tech>=0),
 card_fee_percent numeric(5,2) not null default 4 check(card_fee_percent between 0 and 100),
 sales_cash bigint,sales_transfer bigint,sales_card bigint,
 expense_cash bigint,expense_transfer bigint,expense_card bigint,card_fee bigint,
 expected_cash_delta bigint,expected_tech_gross_delta bigint,expected_tech_net_delta bigint,
 actual_cash_delta bigint,actual_tech_delta bigint,
 cash_variance bigint,tech_variance_gross bigint,tech_variance_net bigint,
 note text not null default '' check(length(note)<=1000)
);
create index reconciliation_checkpoint_latest on public.reconciliation_checkpoints(shop_id,created_at desc,id desc);
alter table public.reconciliation_checkpoints enable row level security;
revoke all on public.reconciliation_checkpoints from public,anon,authenticated;
grant select on public.reconciliation_checkpoints to authenticated;
create policy reconciliation_admin_read on public.reconciliation_checkpoints for select to authenticated
 using(shop_id=public.my_shop() and public.is_admin());

create function public.reconciliation_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop();
begin
 if s is null or not public.is_admin() then raise exception 'FORBIDDEN';end if;
 return jsonb_build_object(
  'checkpoints',coalesce((select jsonb_agg(to_jsonb(c)-'shop_id' order by c.created_at desc,c.id desc) from public.reconciliation_checkpoints c where c.shop_id=s),'[]'::jsonb),
  'unclassified_expenses',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'amount',e.amount,'note',e.note,'created_at',e.created_at) order by m.occurred_at desc) from public.reconciliation_movements m join public.expenses e on e.id=m.expense_id where m.shop_id=s and m.kind='expense' and e.payment_method is null and m.occurred_at>(select max(created_at) from public.reconciliation_checkpoints where shop_id=s)),'[]'::jsonb)
 );
end $$;
revoke all on function public.reconciliation_state() from public,anon;
grant execute on function public.reconciliation_state() to authenticated;

create function public.reconciliation_classify_expense(p_id uuid,p_method text) returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop();u uuid:=auth.uid();last_at timestamptz;
begin
 if s is null or not public.is_admin() then raise exception 'FORBIDDEN';end if;
 if p_method not in ('cash','bank_transfer','card') then raise exception 'Nguồn tiền không hợp lệ.';end if;
 select max(created_at) into last_at from public.reconciliation_checkpoints where shop_id=s;
 update public.expenses set payment_method=p_method where id=p_id and shop_id=s and payment_method is null
  and exists(select 1 from public.reconciliation_movements m where m.expense_id=p_id and m.occurred_at>coalesce(last_at,'-infinity'::timestamptz));
 if not found then raise exception 'Khoản chi đã được phân loại hoặc thuộc kỳ đã chốt.';end if;
 insert into public.audit_logs(shop_id,actor_id,action,detail) values(s,u,'expense_classify',p_id::text||' -> '||p_method);
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.reconciliation_classify_expense(uuid,text) from public,anon;
grant execute on function public.reconciliation_classify_expense(uuid,text) to authenticated;

create function public.reconciliation_checkpoint(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid:=public.my_shop();u uuid:=auth.uid();prior public.reconciliation_checkpoints%rowtype;
 at_time timestamptz;v_cash bigint;v_tech bigint;v_fee numeric;
 sold_cash bigint;sold_transfer bigint;sold_card bigint;spent_cash bigint;spent_transfer bigint;spent_card bigint;
 v_card_fee bigint;v_cash_expected bigint;v_tech_gross bigint;v_tech_net bigint;v_id uuid;
begin
 if s is null or not public.is_admin() then raise exception 'FORBIDDEN';end if;
 v_cash:=(p->>'actual_cash')::bigint;v_tech:=(p->>'actual_tech')::bigint;v_fee:=coalesce((p->>'card_fee_percent')::numeric,4);
 if v_cash is null or v_cash<0 or v_tech is null or v_tech<0 or v_fee<0 or v_fee>100 or length(coalesce(p->>'note',''))>1000 then raise exception 'Số dư, phí thẻ hoặc ghi chú không hợp lệ.';end if;
 perform pg_advisory_xact_lock(hashtextextended(s::text,77));
 at_time:=clock_timestamp();
 select * into prior from public.reconciliation_checkpoints where shop_id=s order by created_at desc,id desc limit 1 for update;
 if prior.id is not null then
  if exists(select 1 from public.reconciliation_movements m join public.expenses e on e.id=m.expense_id where m.shop_id=s and m.kind='expense' and e.payment_method is null and m.occurred_at>prior.created_at and m.occurred_at<=at_time) then raise exception 'Cần phân loại nguồn tiền của các khoản chi trước khi chốt.';end if;
  select coalesce(sum(amount) filter(where method='cash'),0),coalesce(sum(amount) filter(where method='bank_transfer'),0),coalesce(sum(amount) filter(where method='card'),0)
   into sold_cash,sold_transfer,sold_card from public.reconciliation_movements
   where shop_id=s and kind='sale' and occurred_at>prior.created_at and occurred_at<=at_time;
  select coalesce(sum(m.amount) filter(where e.payment_method='cash'),0),coalesce(sum(m.amount) filter(where e.payment_method='bank_transfer'),0),coalesce(sum(m.amount) filter(where e.payment_method='card'),0)
   into spent_cash,spent_transfer,spent_card from public.reconciliation_movements m join public.expenses e on e.id=m.expense_id
   where m.shop_id=s and m.kind='expense' and m.occurred_at>prior.created_at and m.occurred_at<=at_time;
  v_card_fee:=round(greatest(sold_card,0)*v_fee/100);
  v_cash_expected:=sold_cash-spent_cash;
  v_tech_gross:=sold_transfer+sold_card-spent_transfer-spent_card;
  v_tech_net:=v_tech_gross-v_card_fee;
 end if;
 insert into public.reconciliation_checkpoints(shop_id,previous_id,created_at,created_by,actual_cash,actual_tech,card_fee_percent,
 sales_cash,sales_transfer,sales_card,expense_cash,expense_transfer,expense_card,card_fee,
 expected_cash_delta,expected_tech_gross_delta,expected_tech_net_delta,actual_cash_delta,actual_tech_delta,
 cash_variance,tech_variance_gross,tech_variance_net,note)
 values(s,prior.id,at_time,u,v_cash,v_tech,v_fee,
 sold_cash,sold_transfer,sold_card,spent_cash,spent_transfer,spent_card,v_card_fee,
 v_cash_expected,v_tech_gross,v_tech_net,v_cash-prior.actual_cash,v_tech-prior.actual_tech,
 v_cash-prior.actual_cash-v_cash_expected,v_tech-prior.actual_tech-v_tech_gross,v_tech-prior.actual_tech-v_tech_net,coalesce(p->>'note','')) returning id into v_id;
 insert into public.audit_logs(shop_id,actor_id,action,detail) values(s,u,'reconciliation_checkpoint',v_id::text);
 return jsonb_build_object('id',v_id,'baseline',prior.id is null);
end $$;
revoke all on function public.reconciliation_checkpoint(jsonb) from public,anon;
grant execute on function public.reconciliation_checkpoint(jsonb) to authenticated;
