-- Group cleanup cascades through both memberships and financial records.
-- Validate membership references at commit, after both cascades finish.
alter table public.expenses
  alter constraint expenses_group_id_payer_id_fkey deferrable initially deferred,
  alter constraint expenses_group_id_created_by_fkey deferrable initially deferred;

alter table public.expense_splits
  alter constraint expense_splits_group_id_user_id_fkey deferrable initially deferred;

alter table public.settlements
  alter constraint settlements_group_id_from_user_id_fkey deferrable initially deferred,
  alter constraint settlements_group_id_to_user_id_fkey deferrable initially deferred,
  alter constraint settlements_group_id_created_by_fkey deferrable initially deferred;
