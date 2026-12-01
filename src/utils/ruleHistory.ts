import type { Bucket, CategoryWithItems, HistoryInput } from '../types';
import type { RulePcts, RuleSettingsRow } from '../api/budgetRule';
import { evaluateMonth, pctsForMonth, roundCents } from './budgetRule';

// Goals-page-only history maths, split from budgetRule.ts so it ships in the
// lazy Goals chunk rather than the entry.

export type HistoryRow = {
  month: string;
  state: 'met' | 'missed' | 'not-evaluated' | 'in-progress';
  /** The split in force for this month. */
  pcts: RulePcts;
  /** Actual share of income per bucket; null when the month could not be evaluated. */
  actualPct: Record<Bucket, number> | null;
};

/** Σ baseActual of items in categories that are Savings today (the API returns current buckets). */
function savingsActual(categories: CategoryWithItems[], goalId?: number): number {
  let total = 0;
  for (const c of categories) {
    if (c.bucket !== 'savings') continue;
    for (const it of c.items) {
      if (goalId === undefined || it.goalId === goalId) total += it.baseActual;
    }
  }
  return total;
}

export function buildHistory(
  input: HistoryInput,
  settings: RuleSettingsRow[],
  currentMonth: string,
): { rows: HistoryRow[]; streak: number; totalInvested: number } {
  const rows: HistoryRow[] = [];
  let totalInvested = 0;
  for (const m of input.months) {
    if (m.month > currentMonth) continue;
    const pcts = pctsForMonth(settings, m.month);
    const ev = evaluateMonth(m.categories, m.income, pcts);
    let state: HistoryRow['state'];
    if (m.month === currentMonth) state = 'in-progress';
    else if (!ev.evaluated) state = 'not-evaluated';
    else state = ev.meetsRule ? 'met' : 'missed';
    rows.push({
      month: m.month,
      state,
      pcts,
      actualPct: ev.evaluated
        ? {
            needs: ev.buckets.needs.pctOfIncome,
            wants: ev.buckets.wants.pctOfIncome,
            savings: ev.buckets.savings.pctOfIncome,
          }
        : null,
    });
    totalInvested += savingsActual(m.categories);
  }
  rows.sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : 0));

  let streak = 0;
  for (const r of rows) {
    if (r.state === 'in-progress' || r.state === 'not-evaluated') continue;
    if (r.state === 'missed') break;
    streak += 1;
  }
  return { rows, streak, totalInvested: roundCents(totalInvested) };
}

/** Σ baseActual of items linked to `goalId` that sit in currently-Savings categories. */
export function goalProgress(input: HistoryInput, goalId: number): number {
  let total = 0;
  for (const m of input.months) total += savingsActual(m.categories, goalId);
  return roundCents(total);
}
