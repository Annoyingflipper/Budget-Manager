import type { Bucket, CategoryWithItems, Income } from '../types';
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

export function roundCents(value: number): number {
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
