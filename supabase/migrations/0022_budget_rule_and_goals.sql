-- v2.3: 50/30/20 budget rule groups + savings goals.
--
-- rollover_month is replaced again to copy line_items.goal_id. This is the
-- same trap as v2.0: the RPC's insert uses a fixed column list, so any column
-- added to line_items is silently dropped on rollover unless it is listed here
-- (that is how currency/rate_units_per_usd were lost between 0019 and 0021).
-- The body is 0021's verbatim except for goal_id.

alter table public.categories add column bucket text
  check (bucket in ('needs','wants','savings'));

create table public.goals (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users on delete cascade,
  name          text not null check (char_length(name) between 1 and 60),
  icon          text not null default '🎯',
  target_amount numeric(16,2) not null check (target_amount > 0),
  display_order int not null,
  created_at    timestamptz default now()
);
create index goals_user_id_idx on public.goals (user_id);
alter table public.goals enable row level security;
create policy "own goals, mfa required" on public.goals
  for all
  using (
    (select auth.uid()) = user_id
    and ((select auth.jwt()) ->> 'aal') = 'aal2'
  )
  with check (
    (select auth.uid()) = user_id
    and ((select auth.jwt()) ->> 'aal') = 'aal2'
  );

alter table public.line_items
  add column goal_id bigint references public.goals on delete set null;
create index line_items_goal_id_idx on public.line_items (goal_id);

create table public.budget_rule_settings (
  user_id         uuid not null references auth.users on delete cascade,
  effective_month date not null check (extract(day from effective_month) = 1),
  needs_pct       smallint not null check (needs_pct between 0 and 100),
  wants_pct       smallint not null check (wants_pct between 0 and 100),
  savings_pct     smallint not null check (savings_pct between 0 and 100),
  primary key (user_id, effective_month),
  check (needs_pct + wants_pct + savings_pct = 100)
);
alter table public.budget_rule_settings enable row level security;
create policy "own budget_rule_settings, mfa required" on public.budget_rule_settings
  for all
  using (
    (select auth.uid()) = user_id
    and ((select auth.jwt()) ->> 'aal') = 'aal2'
  )
  with check (
    (select auth.uid()) = user_id
    and ((select auth.jwt()) ->> 'aal') = 'aal2'
  );

alter table public.user_preferences add column rule_start_month date;

create or replace function public.rollover_month(from_month date, to_month date)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if (select auth.jwt() ->> 'aal') <> 'aal2' then
    raise exception 'mfa required';
  end if;
  if from_month is null or to_month is null then
    raise exception 'from_month and to_month required';
  end if;
  if from_month <> date_trunc('month', from_month)::date
     or to_month <> date_trunc('month', to_month)::date then
    raise exception 'months must be the first of the month';
  end if;
  if exists (select 1 from public.income where user_id = uid and period_month = to_month)
     or exists (select 1 from public.line_items where user_id = uid and period_month = to_month) then
    raise exception 'month % already has data; cannot roll over into it', to_month;
  end if;

  insert into public.income (user_id, period_month, projected, actual)
  select uid, to_month, projected, 0
  from public.income
  where user_id = uid and period_month = from_month;

  insert into public.line_items
    (user_id, category_id, name, projected, actual, period_month,
     currency, rate_units_per_usd, due_on, goal_id)
  select uid, category_id, name, projected, 0, to_month,
         currency,
         rate_units_per_usd,
         case
           when due_on is null then null
           else to_month + least(
                  extract(day from due_on)::int,
                  extract(day from (to_month + interval '1 month' - interval '1 day'))::int
                ) - 1
         end,
         goal_id
  from public.line_items
  where user_id = uid and period_month = from_month;
end;
$$;

grant execute on function public.rollover_month(date, date) to authenticated;
