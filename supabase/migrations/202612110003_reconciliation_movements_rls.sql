alter table public.reconciliation_movements enable row level security;
revoke all on function public.track_reconciliation_transaction() from public, anon, authenticated;
revoke all on function public.track_reconciliation_expense() from public, anon, authenticated;
