# v2.3 — 50/30/20 rule + savings goals (design)

Date: 2026-12-01 · Status: draft for approval (builder check done)

## Intent and why

The user wants every month's budget checked against the 50/30/20 rule from a
reel by @elsrpromotor (example salary $50,000/month):

| Video number | Meaning |
|---|---|
| 50% ($25,000) | "the maximum for your expenses": rent, water, power, internet |
| 30% ($15,000) | entertainment, restaurants |
| 20% ($10,000) | "the minimum" to invest every month |
| 6× monthly salary ($300,000) | "your first goal": emergency fund |
| 150× monthly salary ($7,500,000) | the amount needed for financial freedom |

What the user actually wants out of it, in their words: make sure the
investing happens **every month**, and don't overspend where they shouldn't.
Going over is allowed — the app warns, it never blocks. Tracking starts
**December 2026**; earlier months are ignored.

## Goals

1. The user assigns **each category** to one group: **Needs (50%)**,
   **Wants (30%)** or **Savings (20%)**. The user decides — there are no
   built-in assignments (e.g. Taxes and Services go to Needs because the
   user puts them there).
2. Dashboard panel for the selected month: spent vs. limit per group.
   - Needs and Wants are **ceilings**: red when actual spend exceeds the cap.
   - Savings is a **floor**: red when actual savings are below it.
   - The categories belonging to a red group are also flagged red on their
     dashboard cards.
3. **Savings goals fed by contributions** (approach A, chosen by the user):
   any line item in a Savings-group category can point at a goal; that
   item's `actual` is a contribution to the goal.
4. A **Goals / savings section** (its own page) showing:
   - total invested since tracking started (sum of Savings-group actuals);
   - how many months in a row the rule was met;
   - one row per month with the real percentages (e.g. 52 / 27 / 21) and
     whether it met the rule;
   - each goal with target, amount contributed, and progress.
5. The two goals from the video are offered as **suggestions** on the Goals
   page ("Add Emergency fund — 6× income", "Add Financial freedom — 150×
   income"); nothing is created until the user clicks. The user can add,
   edit and delete their own goals. *(builder's-check call: avoids touching
   the seed trigger and the E2E reseed.)*

## Non-goals

- Per-line-item group assignment. Assignment is per category, as the user
  asked; a mixed category is split using the existing category editor.
- Goal progress from account balances (rejected in favour of contributions).
- Blocking or preventing overspend.
- Retroactive analysis of months before December 2026.
- The Liquid Glass restyle — agreed as its own cycle (v2.4) right after this
  one, so a QA regression can be traced to one change or the other.

## Anti-goals (would be a failure even if it "works")

- The 20% on the dashboard, the total invested and goal progress disagreeing
  with each other. They must all be derived from the same line items.
- Repeating the v2.0 rollover bug: `rollover_month` must copy the new
  `goal_id` column, or every goal link silently disappears next month.
- Losing v2.2's accessibility: red/green must never be the only signal
  (always paired with text such as "over by $2,300" / "missing $4,000"),
  and new text colours must clear WCAG AA like the existing tokens.

## Constraints

- Stack and process per `CLAUDE.md`: Supabase migrations numbered from
  `0022`, RLS in the wrapped `(select auth.uid())` + AAL2 form, Vitest + a
  Playwright spec for every feature, tests first, `npm run build` +
  `check:bundle` (ceiling 135 kB) green, style ratchet (`styleRatchet.test.ts`)
  — new components use chunk-1 type/radius/elevation tokens only.
- All money sums use the `base*` converted fields (multi-currency rule from
  v1.9 chunk 2), never native amounts.
- The new page should be lazy-loaded like Settings/Insights/Accounts.

## Approaches considered

- **A. A Savings line item can point at a goal** *(chosen)* — one source of
  truth; the goal link is set once and carried by rollover.
- B. Separate contributions log on a Goals page — rejected: the same money is
  entered twice and drifts from the dashboard's 20%.
- C. Each goal is its own category — rejected: every goal adds a card to the
  dashboard every month.

## Decided design

### Data (migration `0022_budget_rule_and_goals.sql`)

- `categories.bucket text null check (bucket in ('needs','wants','savings'))`.
  `NULL` = not assigned yet. No backfill. Seed trigger leaves it null.
- `public.goals`: `id`, `user_id`, `name`, `icon` (default '🎯'),
  `target_amount numeric(16,2) not null check (> 0)` (base currency),
  `display_order int`, `created_at`. RLS same pattern as `accounts`.
  *(Call: targets are always a stored amount. The video suggestions compute
  6× / 150× from the current calendar month's income base **once, when
  added**, prefilled and editable — so a goal never moves backwards because
  income changed, and a month without income can't zero a target. If there
  is no income yet, the suggestion asks for an amount instead.)*
- `line_items.goal_id bigint null references goals on delete set null`.
- `user_preferences.rule_start_month date null`.
- `public.budget_rule_settings (user_id, effective_month date, needs_pct,
  wants_pct, savings_pct)`, PK `(user_id, effective_month)`, smallints with
  check each 0–100 and sum = 100, RLS like `accounts`. **Each month keeps the
  percentages it was judged by (user decision):** a month's rule is the row
  with the latest `effective_month <= period_month`; with no row at all the
  default is 50/30/20. Saving percentages in Settings upserts the row for the
  *current calendar month*, so the current and later months use the new
  split while closed months keep theirs. *(Call: a change mid-month applies
  to the whole current month.)*
- `rollover_month` replaced to also copy `goal_id` (keep everything 0021
  copies: currency, rate, due_on carry-forward; `paid_on` still not copied).

### Calculation (pure util, e.g. `src/utils/budgetRule.ts`)

- Income base for a month = `income.actual` if > 0, otherwise
  `income.projected`. If both are 0, the panel says "set your income" and
  the month is not evaluated.
- Group spend = sum of `baseActual` of items in categories of that group.
  The plan line = same with `baseProjected`.
- Limits = income base × that month's pct (from `budget_rule_settings`). Status per group: Needs/Wants `over` when
  spend > limit; Savings `short` when spend < limit.
- A month **meets the rule** when Needs and Wants are not over and Savings is
  not short. Unassigned categories are excluded from all three groups.
- History uses each category's **current** bucket (moving a category later
  recalculates past months — accepted by the user).
- **Goal progress and "total invested" both count only items whose category
  is currently in Savings.** If a category leaves Savings its items keep
  their `goal_id` (nothing is destroyed; moving it back restores them) but
  stop counting, so the two numbers can never disagree. *(call)*
- **History months** = from `rule_start_month` through the current calendar
  month. Future months that already exist are excluded. A month with income
  base 0 is shown as "not evaluated" and is skipped by the streak (neither
  breaks nor extends it). The current month is shown "in progress" and the
  streak counts closed months only. *(calls)*

### UI

- **Settings → Categories:** each row gets a Needs / Wants / Savings
  selector. Settings also gets the three percentages (must total 100).
- **Dashboard:** a `BudgetRule` panel under `IncomeSummary`:

  ```
  50 / 30 / 20 — December 2026          Income $50,000
  Needs    $27,300 / $25,000  🔴 over by $2,300
  Wants    $ 9,800 / $15,000  ✅ $5,200 left
  Savings  $ 6,000 / $10,000  🔴 missing $4,000
  ```

  Each category card shows a small group chip (N/W/S) and turns its accent
  red when its group is red. If any category is unassigned, the panel shows
  "N categories not assigned — assign in Settings".
  Shown only for months ≥ `rule_start_month`.
- **Line item goal picker:** for items whose category is in Savings, a
  compact select of goals (or "No goal"), persisted to `goal_id`.
- **New page `Goals`** (🎯, added to `NAV_ITEMS`): summary (total invested,
  current streak), goals list with progress bars, monthly history table.
  Goal progress = sum of `baseActual` of items linked to that goal whose
  category is in Savings (see Calculation).

### `rule_start_month`

Set to the current month the first time the user saves a bucket assignment
(if still null). For this user that will be December 2026.
Until it is set, the dashboard shows a small invite card on the current
calendar month ("Track the 50/30/20 rule — assign your categories") linking
to Settings, so the feature is discoverable. *(call)*

### Rollout

v2.3, two chunks to `staging`, one PRD release (the v1.9/v2.2 pattern):
1. Migration + buckets in Settings + dashboard panel + red flags.
2. Goals table UI, goal picker on line items, Goals page with history.
Plus a `src/changelog.ts` v2.3 entry (v2.2 almost shipped without one).

## Left to the builder

Component names and file layout, exact copy text, chip visuals, where the
percentages live inside Settings, query shape for the history (one
all-months fetch is fine at this data size), how the streak treats the
in-progress current month (suggested: count closed months; show the current
one as "in progress").
