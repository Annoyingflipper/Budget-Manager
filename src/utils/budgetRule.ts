import type { Bucket, CategoryWithItems, HistoryInput, Income } from '../types';
import type { RulePcts, RuleSettingsRow } from '../api/budgetRule';

export const DEFAULT_PCTS: RulePcts = { needs: 50, wants: 30, savings: 20 };

const BUCKETS: Bucket[] = ['needs', 'wants', 'savings'];

export type BucketStatus = 'ok' | 'over' | 'short';

export type BucketResult = {
  bucket: Bucket;
  limit: number;
  actual: number;
  planned: number;
  status: BucketStatus;
  /** Distance past/short of the limit when over/short; else headroom (Needs/Wants) or 0 (Savings). */
  gap: number;
  /** actual / income, in percent, rounded to 1 decimal. */
  pctOfIncome: number;
};

export type MonthEvaluation =
  | { evaluated: false }
  | {
      evaluated: true;
      income: number;
      pcts: RulePcts;
      buckets: Record<Bucket, BucketResult>;
      meetsRule: boolean;
      unassignedCount: number;
    };

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The split in force for `month`: the latest row at or before it, else the defaults. */
export function pctsForMonth(rows: RuleSettingsRow[], month: string): RulePcts {
  let best: RuleSettingsRow | null = null;
  for (const r of rows) {
    if (r.effectiveMonth <= month && (!best || r.effectiveMonth > best.effectiveMonth)) best = r;
  }
  return best ? { needs: best.needs, wants: best.wants, savings: best.savings } : DEFAULT_PCTS;
}

export function incomeBase(income: Income): number {
  return income.actual > 0 ? income.actual : income.projected;
}

export function isInRuleRange(month: string, startMonth: string | null): boolean {
  return startMonth !== null && month >= startMonth;
}

export function evaluateMonth(
  categories: CategoryWithItems[],
  income: Income,
  pcts: RulePcts,
): MonthEvaluation {
  const base = incomeBase(income);
  if (base === 0) return { evaluated: false };

  const sums: Record<Bucket, { actual: number; planned: number }> = {
    needs: { actual: 0, planned: 0 },
    wants: { actual: 0, planned: 0 },
    savings: { actual: 0, planned: 0 },
  };
  let unassignedCount = 0;
  for (const c of categories) {
    if (c.bucket === null) {
      unassignedCount += 1;
      continue;
    }
    for (const it of c.items) {
      sums[c.bucket].actual += it.baseActual;
      sums[c.bucket].planned += it.baseProjected;
    }
  }

  const buckets = {} as Record<Bucket, BucketResult>;
  for (const bucket of BUCKETS) {
    const limit = roundCents((base * pcts[bucket]) / 100);
    const actual = roundCents(sums[bucket].actual);
    const planned = roundCents(sums[bucket].planned);
    let status: BucketStatus = 'ok';
    let gap: number;
    if (bucket === 'savings') {
      status = actual < limit ? 'short' : 'ok';
      gap = status === 'short' ? roundCents(limit - actual) : 0;
    } else {
      status = actual > limit ? 'over' : 'ok';
      gap = status === 'over' ? roundCents(actual - limit) : roundCents(limit - actual);
    }
    buckets[bucket] = {
      bucket,
      limit,
      actual,
      planned,
      status,
      gap,
      pctOfIncome: Math.round((actual / base) * 1000) / 10,
    };
  }

  return {
    evaluated: true,
    income: base,
    pcts,
    buckets,
    meetsRule: BUCKETS.every((b) => buckets[b].status === 'ok'),
    unassignedCount,
  };
}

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
