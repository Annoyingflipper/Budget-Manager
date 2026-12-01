-- Verification for migration 0022. Run manually against QA via execute_sql.
-- Part 1: one row of booleans; every value must be true after the migration.
-- Persists nothing.
select
  exists (select 1 from information_schema.columns
          where table_schema='public' and table_name='categories' and column_name='bucket')
    as bucket_col_exists,
  coalesce((select relrowsecurity from pg_class
            where oid = to_regclass('public.goals')), false)
    as goals_rls_enabled,
  coalesce((select confdeltype = 'n' from pg_constraint
            where conrelid = 'public.line_items'::regclass and contype = 'f'
              and confrelid = to_regclass('public.goals')), false)
    as goal_fk_set_null,
  coalesce((select pg_get_constraintdef(oid) like '%(needs_pct + wants_pct) + savings_pct) = 100%'
            from pg_constraint
            where conrelid = to_regclass('public.budget_rule_settings') and contype = 'c'
              and pg_get_constraintdef(oid) like '%needs_pct + wants_pct%' limit 1), false)
    as rule_settings_sum_check_defined,
  pg_get_functiondef('public.rollover_month(date,date)'::regprocedure) like '%goal_id%'
    as rollover_copies_goal,
  pg_get_functiondef('public.rollover_month(date,date)'::regprocedure) like '%rate_units_per_usd%'
    as rollover_copies_currency,
  pg_get_functiondef('public.rollover_month(date,date)'::regprocedure) like '%due_on%'
    as rollover_carries_due_on;

-- Part 2 (behavioural probe, leaves no rows): inserting 50/30/30 must raise.
-- Run as its own statement; it errors if the constraint failed to fire.
do $$
declare uid uuid := (select id from auth.users limit 1); raised boolean := false;
begin
  begin
    insert into public.budget_rule_settings (user_id, effective_month, needs_pct, wants_pct, savings_pct)
    values (uid, date '2000-01-01', 50, 30, 30);
  exception when check_violation then raised := true;
  end;
  if not raised then raise exception 'rule_settings_sum_check: 50/30/30 was accepted'; end if;
  raise notice 'rule_settings_sum_check: raised as expected';
end $$;
