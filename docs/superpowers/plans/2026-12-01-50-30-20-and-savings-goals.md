# v2.3 — 50/30/20 Rule + Savings Goals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user assign every category to Needs / Wants / Savings, see each month judged against their 50/30/20 split (ceilings for Needs/Wants, floor for Savings), link Savings expenses to goals, and review streak + history on a new Goals page.

**Architecture:** One migration adds `categories.bucket`, `goals`, `line_items.goal_id`, a per-month `budget_rule_settings` table and `user_preferences.rule_start_month`, and teaches `rollover_month` to copy `goal_id`. All judging is a pure util (`src/utils/budgetRule.ts`) fed by the already-converted `baseActual`/`baseProjected` fields, so the dashboard 20%, total invested and goal progress share one source. UI: bucket selector + percentages in Settings, `BudgetRulePanel` on the dashboard, a goal picker on Savings rows, and a lazy `Goals` page.

**Tech Stack:** React 19, TypeScript 6, Tailwind 4 (tokens in `src/tokens.css`/`src/themes.css`), Supabase (Postgres + RLS), Vitest 4 + RTL 16, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-50-30-20-and-savings-goals-design.md`

## Global Constraints

- Tests first (red → green), including when existing tests must change.
- Every task ends with `npm run typecheck && npm test` green; tasks touching build-relevant config or `node:` imports also run `npm run build`. A green test suite is not evidence the build works.
- Migration number: `0022`. RLS form: `(select auth.uid()) = user_id and ((select auth.jwt()) ->> 'aal') = 'aal2'`, `for all`, using + with check (copy `accounts` policy in `0018`).
- Money sums use `baseActual` / `baseProjected` only, never native `actual`/`projected`.
- Defaults: needs 50, wants 30, savings 20. Each 0–100, integers, sum exactly 100.
- Video suggestions: Emergency fund = 6 × income base, Financial freedom = 150 × income base, computed once when added (stored as `target_amount`).
- Red is never the only signal: every red state carries text — `over by $X`, `missing $X`; OK states — `$X left` (Needs/Wants) / `on track` (Savings).
- Style ratchet (`src/theme/styleRatchet.test.ts`) applies to every new `.tsx`: only `text-{display,title,heading,body,label,money,caption}`-style role steps from `src/tokens.css`, `rounded-{control,card,chip}`, `shadow-e{1,2,3}`. No arbitrary `text-[…]`, no stacked `font-*`/`leading-*`.
- New colour usage must use existing tokens (`text-negative`, `text-positive`, `text-warning`, `text-muted`); do not add tokens.
- `check:bundle` ceiling stays 135 kB; the Goals page must be `React.lazy` like Settings/Insights/Accounts.
- UI copy is English (the app's language): group labels **Needs**, **Wants**, **Savings**; page label **Goals**, icon 🎯.
- Every new feature gets a Playwright spec; month-mutating specs must not race (see `playwright.config.ts` project chain).
- Commit after each task, push to `staging` only. Never push `main`. Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Income not set (both 0)** — the panel shows "Set this month's income to see your 50/30/20" and no `NaN`/`Infinity`/`%` appears; history shows the month as "not evaluated". (Task 3 + Task 5 tests.)
2. **Percentage inputs that don't total 100, blanks, decimals, negatives** — Save is disabled with the message "Must add up to 100 (now N)"; nothing is written. (Task 4 test.)
3. **Goal deleted while expenses still point at it** — FK sets `goal_id` null; the row picker shows "No goal" and nothing crashes; history totals unchanged. (Task 9 test.)
4. **Category moved out of Savings (or merged into a non-Savings category by delete-and-move)** — its linked items stop counting in both total invested and goal progress, and the picker disappears from those rows. (Task 8 + Task 9 tests.)
5. **Rollover of a month whose Savings items carry goals** — the next month's copies keep `goal_id`. (Task 1 SQL check + Task 11 E2E.)

---

## Chunk 1 — Groups, percentages, dashboard panel

### Task 1: Migration 0022

**Files:**
- Create: `supabase/migrations/0022_budget_rule_and_goals.sql`
- Create: `supabase/checks/0022_check.sql` (verification queries, run manually against QA)

**Interfaces:**
- Produces (DB): `categories.bucket text null check (bucket in ('needs','wants','savings'))`; table `goals(id bigint identity pk, user_id uuid fk auth.users cascade, name text not null check (char_length(name) between 1 and 60), icon text not null default '🎯', target_amount numeric(16,2) not null check (target_amount > 0), display_order int not null, created_at timestamptz default now())` + index on `user_id` + RLS; `line_items.goal_id bigint null references goals on delete set null` + index; table `budget_rule_settings(user_id uuid fk cascade, effective_month date not null check (extract(day from effective_month) = 1), needs_pct smallint, wants_pct smallint, savings_pct smallint, primary key (user_id, effective_month), check each between 0 and 100, check needs_pct+wants_pct+savings_pct = 100)` + RLS; `user_preferences.rule_start_month date null`; `rollover_month(date, date)` replaced.

- [ ] **Step 1: Write the check file first** — `0022_check.sql` returns one row of booleans: `bucket_col_exists`, `goals_rls_enabled`, `goal_fk_set_null` (from `pg_constraint.confdeltype = 'n'`), `rule_settings_sum_check` (insert of 50/30/30 inside a `begin … rollback` raises), `rollover_copies_goal` (`pg_get_functiondef('public.rollover_month(date,date)'::regprocedure) like '%goal_id%'`), `rollover_copies_currency` (same, `%rate_units_per_usd%`), `rollover_carries_due_on` (same, `%due_on%`).
- [ ] **Step 2: Run it against QA** (`ovnkgwnlquislfdwaifh`) via the Supabase MCP `execute_sql`. Expected: errors / false on the new columns (red).
- [ ] **Step 3: Write `0022_budget_rule_and_goals.sql`.** `rollover_month`: copy 0021's body verbatim (AAL2 guard, already-has-data guard, income copy, currency + rate copy, `due_on` day-of-month clamp, `paid_on` not copied) and add `goal_id` to both the insert column list and the select. Comment at the top states why (v2.0's dropped-column bug).
- [ ] **Step 4: Apply to QA** with MCP `apply_migration` (name `0022_budget_rule_and_goals`), rerun the check. Expected: all `true`. Then record the function's md5: `select md5(pg_get_functiondef('public.rollover_month(date,date)'::regprocedure));` — PRD must match at release.
- [ ] **Step 5: Commit** `feat(db): 0022 budget rule groups, goals, per-month rule settings`.

### Task 2: Types + API for buckets and rule settings

**Files:**
- Modify: `src/types.ts`, `src/api/budget.ts`, `src/api/categories.ts`
- Create: `src/api/budgetRule.ts`, `src/api/budgetRule.test.ts`
- Modify tests: `src/api/budget.test.ts` (or wherever `getBudget` mapping is tested — `grep -rln "getBudget" src --include=*.test.ts`), `src/api/categories.test.ts`

**Interfaces:**
- Produces:
  - `export type Bucket = 'needs' | 'wants' | 'savings';` in `src/types.ts`
  - `Category.bucket: Bucket | null`
  - `LineItem.goalId: number | null` (mapped from `goal_id`; added to every `select(...)` column list in `budget.ts`)
  - `updateLineItem(id, patch)` accepts `goalId?: number | null` (presence-checked → `goal_id`, like `paidOn`)
  - `setCategoryBucket(id: number, bucket: Bucket | null): Promise<void>` in `categories.ts` — updates the category, then, if `user_preferences.rule_start_month` is null, sets it to `formatMonth(new Date())`.
  - `src/api/budgetRule.ts`:
    - `export type RulePcts = { needs: number; wants: number; savings: number };`
    - `export type RuleSettingsRow = RulePcts & { effectiveMonth: string };`
    - `listRuleSettings(): Promise<RuleSettingsRow[]>` (ordered by `effective_month`)
    - `saveRulePcts(p: RulePcts): Promise<void>` — upsert `(user_id, effective_month = formatMonth(new Date()))`
    - `getRuleStartMonth(): Promise<string | null>`
  - `CategoriesEditor`'s own `select('id, name, display_order, icon')` also gains `bucket`.

- [ ] **Step 1: Failing tests** (mock `supabase` the way existing `src/api/*.test.ts` do):
  - `getBudget maps bucket and goal_id` → category `{ bucket: 'savings' }`, item `{ goalId: 7 }`; null stays null.
  - `updateLineItem sends goal_id null when goalId is explicitly null` / omits it when absent.
  - `setCategoryBucket sets rule_start_month only when it is null` (two cases: null → update called with `'2026-12-01'` under `vi.setSystemTime(new Date('2026-12-15T12:00:00'))`; already `'2026-12-01'` → no prefs update).
  - `saveRulePcts upserts the current month with onConflict user_id,effective_month`.
  - `listRuleSettings maps snake_case to RuleSettingsRow`.
- [ ] **Step 2: Run** `npx vitest run --mode development src/api` → FAIL.
- [ ] **Step 3: Implement** the signatures above. Fix every compile error from the new required fields (test fixtures building `Category`/`LineItem` need `bucket: null` / `goalId: null`).
- [ ] **Step 4: Run** `npm run typecheck && npm test` → PASS.
- [ ] **Step 5: Commit** `feat(api): category buckets, goal link and per-month rule settings`.

### Task 3: Pure rule evaluation util

**Files:**
- Create: `src/utils/budgetRule.ts`, `src/utils/budgetRule.test.ts`

**Interfaces:**
- Consumes: `Bucket`, `CategoryWithItems`, `Income` (Task 2), `RulePcts`, `RuleSettingsRow`.
- Produces:
  - `DEFAULT_PCTS: RulePcts = { needs: 50, wants: 30, savings: 20 }`
  - `pctsForMonth(rows: RuleSettingsRow[], month: string): RulePcts` — latest row with `effectiveMonth <= month`, else `DEFAULT_PCTS`.
  - `incomeBase(income: Income): number` — `actual > 0 ? actual : projected`.
  - `type BucketStatus = 'ok' | 'over' | 'short';`
  - `type BucketResult = { bucket: Bucket; limit: number; actual: number; planned: number; status: BucketStatus; gap: number /* abs distance to limit when over/short, else remaining (ceilings) or 0 */ ; pctOfIncome: number /* rounded to 1 decimal */ }`
  - `type MonthEvaluation = { evaluated: false } | { evaluated: true; income: number; pcts: RulePcts; buckets: Record<Bucket, BucketResult>; meetsRule: boolean; unassignedCount: number }`
  - `evaluateMonth(categories: CategoryWithItems[], income: Income, pcts: RulePcts): MonthEvaluation` — `evaluated: false` iff `incomeBase === 0`. Needs/Wants: `over` iff `actual > limit`. Savings: `short` iff `actual < limit`. Amounts rounded to cents. Unassigned (bucket null) categories counted in `unassignedCount` and excluded from all sums.
  - `isInRuleRange(month: string, startMonth: string | null): boolean` — `startMonth !== null && month >= startMonth`.

- [ ] **Step 1: Failing tests** using the design's example — income actual 50,000; Needs items actual 27,300; Wants 9,800; Savings 6,000:
  - needs `{ limit: 25000, status: 'over', gap: 2300 }`; wants `{ limit: 15000, status: 'ok', gap: 5200 }`; savings `{ limit: 10000, status: 'short', gap: 4000 }`; `meetsRule: false`.
  - boundary: needs exactly 25,000 → `'ok'`; savings exactly 10,000 → `'ok'`.
  - `incomeBase` falls back to projected when actual is 0; both 0 → `evaluateMonth` returns `{ evaluated: false }` (Review Focus 1).
  - uses `baseActual`, not `actual`: an item with `actual: 100, baseActual: 2` contributes 2.
  - `planned` sums `baseProjected`.
  - `unassignedCount` counts categories with `bucket: null` (with or without items).
  - `pctsForMonth`: rows `[{effectiveMonth:'2026-12-01', 50/30/20}, {effectiveMonth:'2027-03-01', 60/20/20}]` → Feb 2027 gets 50/30/20, Mar and Apr get 60/20/20, Nov 2026 gets DEFAULT.
- [ ] **Step 2: Run** `npx vitest run --mode development src/utils/budgetRule.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: 50/30/20 month evaluation util`.

### Task 4: Settings — bucket selector + percentages

**Files:**
- Modify: `src/components/CategoryRow.tsx` (+ test), `src/components/CategoriesEditor.tsx` (+ test), `src/pages/Settings.tsx`
- Create: `src/components/RuleSettingsPanel.tsx`, `src/components/RuleSettingsPanel.test.tsx`

**Interfaces:**
- Consumes: `setCategoryBucket`, `listRuleSettings`, `saveRulePcts`, `pctsForMonth`, `DEFAULT_PCTS`.
- Produces: `CategoryRow` renders a `<select aria-label="Group for {name}">` with options `''` → "No group", `needs` → "Needs", `wants` → "Wants", `savings` → "Savings"; optimistic `onChange` + rollback on error exactly like `pickIcon`; `onCategoryChanged?.('group')` (extend the action union — and `App.tsx`'s `CategoryAction`/`TOAST_COPY` with `group: 'Group updated.'`). On mobile the select drops onto its own line (grid gains a second row); desktop grid becomes `'24px 32px 1fr 120px 28px'`.
- `RuleSettingsPanel` (no props): section titled "50 / 30 / 20", three labelled number inputs ("Needs %", "Wants %", "Savings %") initialised from `pctsForMonth(rows, formatMonth(new Date()))`, a Save button, helper text "Changes apply from this month on. Past months keep the split they were judged by."

- [ ] **Step 1: Failing tests:**
  - CategoryRow: selecting "Savings" calls `setCategoryBucket(id, 'savings')` and `onChange` with `bucket: 'savings'`; API rejection restores the previous value.
  - RuleSettingsPanel: loads 50/30/20 when no rows; editing to 60/20/20 and Save calls `saveRulePcts({needs:60,wants:20,savings:20})`; 50/30/30 → Save disabled and text "Must add up to 100 (now 110)"; blank, `-5`, `12.5` → Save disabled (Review Focus 2).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement;** mount `RuleSettingsPanel` in `Settings.tsx` directly above the Categories heading.
- [ ] **Step 4: Run** `npm run typecheck && npm test` → PASS (ratchet included).
- [ ] **Step 5: Commit** `feat(settings): assign categories to Needs/Wants/Savings and edit the split`.

### Task 5: Dashboard panel, invite card, red flags

**Files:**
- Create: `src/components/BudgetRulePanel.tsx` (+ test)
- Modify: `src/components/CategoryTable.tsx` (+ test), `src/components/EmptyCategoryCard.tsx`, `src/App.tsx`

**Interfaces:**
- Consumes: `evaluateMonth`, `pctsForMonth`, `isInRuleRange`, `incomeBase`, `listRuleSettings`, `getRuleStartMonth`.
- Produces:
  - `BudgetRulePanel` props `{ evaluation: MonthEvaluation; monthLabel: string; onOpenSettings: () => void }`. Heading `"{needs} / {wants} / {savings} — {monthLabel}"` + `Income {money}`. Three rows: label, `{actual} / {limit}`, status text (`over by $X` red / `$X left`; Savings `missing $X` red / `on track`), plus a muted `Plan {planned}` line. If `unassignedCount > 0`: button "{n} categories have no group — assign in Settings". Not evaluated: "Set this month's income to see your 50/30/20."
  - Invite card (inside the same file, exported `BudgetRuleInvite` `{ onOpenSettings }`): "Track the 50/30/20 rule — assign your categories to Needs, Wants or Savings." + button "Set it up".
  - `CategoryTable` new optional props `bucket?: Bucket | null; bucketStatus?: BucketStatus` → renders a chip `Needs`/`Wants`/`Savings` next to the name (`rounded-chip`, `text-caption`), and when status is `over`/`short` the chip is `text-negative` and reads `Needs · over` / `Savings · short`. `EmptyCategoryCard` gets the same two props and chip.
  - `App.tsx`: load `listRuleSettings()` + `getRuleStartMonth()` in the non-fatal effect keyed on `refreshCounter`. Render, under `IncomeSummary`: `BudgetRulePanel` when `isInRuleRange(selectedMonth, startMonth)`; else `BudgetRuleInvite` when `startMonth === null && selectedMonth === formatMonth(new Date())`; else nothing. Pass `bucket`/`bucketStatus` to each `CategoryTable` only when in range.
- [ ] **Step 1: Failing tests:** panel renders `over by $2,300.00`, `$5,200.00 left`, `missing $4,000.00` for the Task 3 fixture; not-evaluated copy with no `NaN` in the DOM; unassigned button calls `onOpenSettings`; CategoryTable chip shows `Needs · over` with `text-negative` when `bucketStatus='over'`, plain `Wants` when ok, nothing when `bucket` undefined.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run typecheck && npm test && npm run build && npm run check:bundle` → PASS, bundle ≤ 135 kB.
- [ ] **Step 5: Commit** `feat(dashboard): 50/30/20 panel with per-group red flags`.

### Task 6: E2E for chunk 1 + push

**Files:**
- Modify: `e2e/support/seed.ts` (wipe `goals`, `budget_rule_settings`; reset `rule_start_month: null` in the prefs upsert; extend `del()`'s table union), `e2e/pages/SettingsPage.ts`, `e2e/pages/DashboardPage.ts`
- Create: `e2e/specs/budget-rule.e2e.ts`

- [ ] **Step 1: Write spec** (serial — it mutates global category buckets): (a) invite card visible on current month before any assignment; (b) in Settings assign Services+Taxes→Needs, Entertainment→Wants, Savings or Investments→Savings; dashboard panel appears, assert the three rows' texts computed from the seed's current-month income/items (read seed constants, don't hard-code); (c) set percentages 60/20/20, reload, heading reads `60 / 20 / 20`; (d) unscoped axe scan (`wcag2a`,`wcag2aa`) on the dashboard with the panel visible → zero serious/critical.
- [ ] **Step 2: Run** `npm run e2e -- budget-rule` → red before seed changes / green after; then full `npm run e2e` green.
- [ ] **Step 3: Commit + push** `test(e2e): 50/30/20 panel` → `git push origin staging`. Tell the user chunk 1 is on QA.

---

## Chunk 2 — Goals, picker, history page

### Task 7: Goals + history API

**Files:**
- Create: `src/api/goals.ts`, `src/api/goals.test.ts`
- Modify: `src/types.ts`

**Interfaces:**
- Produces:
  - `export type Goal = { id: number; name: string; icon: string; targetAmount: number; displayOrder: number };`
  - `listGoals(): Promise<Goal[]>`, `addGoal(input: { name: string; icon?: string; targetAmount: number }): Promise<Goal>` (display_order = max+1), `updateGoal(id, patch: Partial<{ name: string; icon: string; targetAmount: number }>): Promise<void>`, `deleteGoal(id): Promise<void>`
  - `export type HistoryInput = { months: { month: string; income: Income; categories: CategoryWithItems[] }[] };`
  - `getRuleHistory(startMonth: string, throughMonth: string): Promise<HistoryInput>` — one `income` query and one `line_items` query bounded by `period_month between startMonth and throughMonth`, one `categories` query (with `bucket`); items normalised through the same `normalizeItem` (export it from `budget.ts` rather than duplicating).
- [ ] **Step 1: Failing tests** (mapping, ordering, bounds passed to `.gte/.lte`, months with income but no items and items but no income both appear).
- [ ] **Step 2–4: Run red → implement → green.**
- [ ] **Step 5: Commit** `feat(api): goals CRUD and rule history fetch`.

### Task 8: History util — streak, totals, goal progress

**Files:**
- Modify: `src/utils/budgetRule.ts`, `src/utils/budgetRule.test.ts`

**Interfaces:**
- Consumes: `HistoryInput`, `Goal`, `evaluateMonth`, `pctsForMonth`.
- Produces:
  - `type HistoryRow = { month: string; state: 'met' | 'missed' | 'not-evaluated' | 'in-progress'; pcts: RulePcts; actualPct: Record<Bucket, number> | null }`
  - `buildHistory(input: HistoryInput, settings: RuleSettingsRow[], currentMonth: string): { rows: HistoryRow[] /* newest first */; streak: number; totalInvested: number }` — months `> currentMonth` excluded; `currentMonth` → `'in-progress'`; `evaluated: false` → `'not-evaluated'`; streak = consecutive `'met'` walking back from the newest closed month, skipping `'not-evaluated'`, stopping at the first `'missed'`. `totalInvested` = Σ `baseActual` of items in currently-Savings categories across all included months (current month included).
  - `goalProgress(input: HistoryInput, goalId: number): number` — Σ `baseActual` of items with `goalId` whose category is currently Savings.
- [ ] **Step 1: Failing tests:** Dec met, Jan not-evaluated, Feb met, Mar in-progress → streak 2; Dec missed, Jan met, Feb met → streak 2; future Apr row excluded; category moved out of Savings drops out of both `totalInvested` and `goalProgress` (Review Focus 4); each month judged by its own `pctsForMonth` (Feb passes 60/20/20 but would fail 50/30/20).
- [ ] **Step 2–4: red → implement → green.**
- [ ] **Step 5: Commit** `feat: savings history, streak and goal progress`.

### Task 9: Goal picker on Savings rows

**Files:**
- Modify: `src/components/LineItemRow.tsx` (+ test), `src/components/CategoryTable.tsx` (+ test), `src/App.tsx`

**Interfaces:**
- Consumes: `Goal`, `listGoals`, `updateLineItem({ goalId })`.
- Produces: `LineItemRow` optional prop `goals?: Goal[]`; when provided (CategoryTable passes it only if `category.bucket === 'savings'`) renders `<select aria-label="Goal for {committed item name}">` with `''` → "No goal" and each goal `{icon} {name}`; optimistic update + rollback like the currency select. A `goalId` not present in `goals` renders as "No goal" (Review Focus 3). Desktop: render under the row in the same strip slot pattern as `currencyStrip` — do **not** add a 9th `ROW_GRID` column. App loads `listGoals()` in the non-fatal effect.
- [ ] **Step 1: Failing tests:** picker absent when `goals` undefined; choosing a goal calls `updateLineItem(id, { goalId: 3 })`; choosing "No goal" sends `null`; unknown `goalId` shows "No goal"; CategoryTable passes goals only for a Savings category.
- [ ] **Step 2–4: red → implement → green.**
- [ ] **Step 5: Commit** `feat: link Savings expenses to goals`.

### Task 10: Goals page

**Files:**
- Create: `src/pages/Goals.tsx` (+ test), `src/components/GoalCard.tsx` (+ test)
- Modify: `src/navigation.ts` (+ `SidebarNav`/`TabBarNav` tests if they assert 4 items), `src/App.tsx`

**Interfaces:**
- Consumes: `listGoals`, `addGoal`, `updateGoal`, `deleteGoal`, `getRuleHistory`, `getRuleStartMonth`, `listRuleSettings`, `buildHistory`, `goalProgress`, `incomeBase`.
- Produces: `Page` union gains `'goals'`; `NAV_ITEMS` order Budget, Goals (🎯), Accounts, Insights, Settings. `Goals` props `{ onBack: () => void; base: Currency; currentIncome: Income }`. Sections:
  1. Summary: "Invested since {Month YYYY}" `{totalInvested}` and "Months in a row on target" `{streak}`. When `startMonth` null: "Assign your categories in Settings to start tracking."
  2. Goals: `GoalCard` per goal — name, icon, `{progress} of {target}`, progress bar (`role="progressbar"`, `aria-valuenow` = percent capped at 100), edit target/name inline, delete with confirm. "Add goal" form (name + target). Suggestions shown when no goal of that name exists: "Emergency fund — 6× income ({amount})" and "Financial freedom — 150× income ({amount})" using `incomeBase(currentIncome)`; when that is 0 the suggestion button opens the add form prefilled with the name and an empty target.
  3. History table: Month · Needs % · Wants % · Savings % · Result (`On target` / `Missed` / `Not evaluated` / `In progress`), each month's own split shown as the column subheading when it differs from today's.
  - `App.tsx`: `const Goals = lazy(() => import('./pages/Goals'))`, routed like Accounts.
- [ ] **Step 1: Failing tests:** summary values from a mocked history; suggestion amounts `$300,000.00` / `$7,500,000.00` for income 50,000; zero income → prefilled form without amount; progressbar `aria-valuenow` 100 when over target; history rows render states; nav renders five items in both navs.
- [ ] **Step 2–4: red → implement → green;** then `npm run build && npm run check:bundle` (Goals must land in its own chunk).
- [ ] **Step 5: Commit** `feat: Goals page with savings history and streak`.

### Task 11: E2E chunk 2, changelog, docs, push

**Files:**
- Create: `e2e/specs/goals.e2e.ts`, `e2e/pages/GoalsPage.ts`, `src/changelog.test.ts` (if absent)
- Modify: `src/changelog.ts`, `CLAUDE.md`, `e2e/specs/app-shell.e2e.ts` (if it asserts four tabs), `playwright.config.ts` (put `goals.e2e.ts` in the `chromium-rollover` project if it rolls a month)

- [ ] **Step 1: Changelog guard test first** — `changelog.test.ts`: `LATEST_VERSION === CHANGELOG[0].version` and `CHANGELOG[0].version === '2.3'` (closes the "v2.2 almost shipped without an entry" gap). Run → red.
- [ ] **Step 2: Add the v2.3 entry** (`title: 'Your 50/30/20'`, highlights: groups per category; the dashboard tells you when Needs or Wants go over or Savings falls short; link savings to goals; Goals page with streak and history; change your split any time — past months keep theirs). Run → green.
- [ ] **Step 3: E2E spec:** add a goal via the "Emergency fund" suggestion, link a Savings item to it on the dashboard, enter an actual, Goals page shows the progress and total invested; delete the goal → row shows "No goal"; roll the month over and assert the copied item still shows the goal (Review Focus 5); 375px axe scan of the Goals page; desktop axe scan.
- [ ] **Step 4: Full verification:** `npm run typecheck && npm test && npm run build && npm run check:bundle && npm run e2e:typecheck && npm run e2e` — all green, three consecutive E2E runs.
- [ ] **Step 5: CLAUDE.md** — add the v2.3 entry under Shipped versions (marked "QA pending"), note `0022`, the rollover md5, and Liquid Glass as v2.4 under Next likely brainstorms.
- [ ] **Step 6: Commit + push** to `staging`; ask the user to smoke QA; Notion `v2.3 Smoke Tests` sub-page per the standing workflow. PRD: apply `0022` to `vouazcrsrdnaeivffwot`, compare rollover md5, then fast-forward `main` **only after the user explicitly authorises the push**.
