import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PCTS,
  evaluateMonth,
  incomeBase,
  isInRuleRange,
  pctsForMonth,
} from './budgetRule';
import { buildHistory, goalProgress } from './ruleHistory';
import type { Bucket, CategoryWithItems, HistoryInput, LineItem } from '../types';

function item(over: Partial<LineItem> = {}): LineItem {
  return {
    id: 1, category_id: 1, name: 'x', projected: 0, actual: 0, paidOn: null, dueOn: null,
    goalId: null, currency: null, rateUnitsPerUsd: null,
    baseProjected: 0, baseActual: 0, rateResolved: true, ...over,
  };
}
function cat(bucket: Bucket | null, items: LineItem[], id = 1): CategoryWithItems {
  return { id, name: 'c', display_order: id, icon: '💵', bucket, items };
}
const income = { projected: 0, actual: 50000 };
const example = [
  cat('needs', [item({ baseActual: 27300, baseProjected: 25000 })], 1),
  cat('wants', [item({ baseActual: 9800 })], 2),
  cat('savings', [item({ baseActual: 6000 })], 3),
];

describe('evaluateMonth', () => {
  it('evaluates the design example', () => {
    const r = evaluateMonth(example, income, DEFAULT_PCTS);
    if (!r.evaluated) throw new Error('expected evaluated');
    expect(r.buckets.needs).toMatchObject({ limit: 25000, status: 'over', gap: 2300, actual: 27300 });
    expect(r.buckets.wants).toMatchObject({ limit: 15000, status: 'ok', gap: 5200 });
    expect(r.buckets.savings).toMatchObject({ limit: 10000, status: 'short', gap: 4000 });
    expect(r.buckets.needs.pctOfIncome).toBe(54.6);
    expect(r.meetsRule).toBe(false);
  });

  it('treats the limits as inclusive boundaries', () => {
    const cats = [
      cat('needs', [item({ baseActual: 25000 })], 1),
      cat('savings', [item({ baseActual: 10000 })], 2),
    ];
    const r = evaluateMonth(cats, income, DEFAULT_PCTS);
    if (!r.evaluated) throw new Error('expected evaluated');
    expect(r.buckets.needs.status).toBe('ok');
    expect(r.buckets.savings).toMatchObject({ status: 'ok', gap: 0 });
    expect(r.meetsRule).toBe(true);
  });

  it('is not evaluated when there is no income at all', () => {
    expect(evaluateMonth(example, { projected: 0, actual: 0 }, DEFAULT_PCTS)).toEqual({ evaluated: false });
  });

  it('falls back to projected income', () => {
    const r = evaluateMonth(example, { projected: 40000, actual: 0 }, DEFAULT_PCTS);
    if (!r.evaluated) throw new Error('expected evaluated');
    expect(r.income).toBe(40000);
    expect(r.buckets.needs.limit).toBe(20000);
  });

  it('sums base amounts, not native ones', () => {
    const cats = [cat('needs', [item({ actual: 100, baseActual: 2, projected: 50, baseProjected: 1 })])];
    const r = evaluateMonth(cats, income, DEFAULT_PCTS);
    if (!r.evaluated) throw new Error('expected evaluated');
    expect(r.buckets.needs.actual).toBe(2);
    expect(r.buckets.needs.planned).toBe(1);
  });

  it('counts unassigned categories and excludes them from sums', () => {
    const cats = [
      cat('needs', [item({ baseActual: 10 })], 1),
      cat(null, [item({ baseActual: 999 })], 2),
      cat(null, [], 3),
    ];
    const r = evaluateMonth(cats, income, DEFAULT_PCTS);
    if (!r.evaluated) throw new Error('expected evaluated');
    expect(r.unassignedCount).toBe(2);
    expect(r.buckets.needs.actual).toBe(10);
    expect(r.buckets.wants.actual + r.buckets.savings.actual).toBe(0);
  });

  it('rounds to cents', () => {
    const cats = [cat('needs', [item({ baseActual: 0.1 }), item({ id: 2, baseActual: 0.2 })])];
    const r = evaluateMonth(cats, { projected: 0, actual: 33.33 }, DEFAULT_PCTS);
    if (!r.evaluated) throw new Error('expected evaluated');
    expect(r.buckets.needs.actual).toBe(0.3);
    expect(r.buckets.needs.limit).toBe(16.67);
  });
});

describe('incomeBase', () => {
  it('uses actual when positive, else projected', () => {
    expect(incomeBase({ projected: 10, actual: 20 })).toBe(20);
    expect(incomeBase({ projected: 10, actual: 0 })).toBe(10);
    expect(incomeBase({ projected: 0, actual: 0 })).toBe(0);
  });
});

describe('pctsForMonth', () => {
  const rows = [
    { effectiveMonth: '2026-12-01', needs: 50, wants: 30, savings: 20 },
    { effectiveMonth: '2027-03-01', needs: 60, wants: 20, savings: 20 },
  ];
  it('picks the latest row at or before the month', () => {
    expect(pctsForMonth(rows, '2026-11-01')).toEqual(DEFAULT_PCTS);
    expect(pctsForMonth(rows, '2027-02-01')).toEqual({ needs: 50, wants: 30, savings: 20 });
    expect(pctsForMonth(rows, '2027-03-01')).toEqual({ needs: 60, wants: 20, savings: 20 });
    expect(pctsForMonth(rows, '2027-04-01')).toEqual({ needs: 60, wants: 20, savings: 20 });
  });
  it('does not depend on row order', () => {
    expect(pctsForMonth([...rows].reverse(), '2027-04-01').needs).toBe(60);
  });
});

describe('isInRuleRange', () => {
  it('is false without a start month and true from it onward', () => {
    expect(isInRuleRange('2026-12-01', null)).toBe(false);
    expect(isInRuleRange('2026-11-01', '2026-12-01')).toBe(false);
    expect(isInRuleRange('2026-12-01', '2026-12-01')).toBe(true);
    expect(isInRuleRange('2027-01-01', '2026-12-01')).toBe(true);
  });
});

// ---- history ----
const inc = (actual: number) => ({ projected: 0, actual });
/** income 1000; needs/wants/savings actuals given. 500/300/200 meets 50/30/20. */
function monthOf(month: string, n: number, w: number, s: number, income = 1000, extra: CategoryWithItems[] = []) {
  return {
    month,
    income: inc(income),
    categories: [
      cat('needs', [item({ baseActual: n })], 1),
      cat('wants', [item({ baseActual: w })], 2),
      cat('savings', [item({ baseActual: s })], 3),
      ...extra,
    ],
  };
}
const MET = [500, 300, 200] as const;
const MISS = [700, 200, 100] as const;

describe('buildHistory', () => {
  it('streak skips not-evaluated months and ignores the in-progress month', () => {
    const input: HistoryInput = {
      months: [
        monthOf('2026-12-01', ...MET),
        monthOf('2027-01-01', 0, 0, 0, 0),
        monthOf('2027-02-01', ...MET),
        monthOf('2027-03-01', ...MISS),
      ],
    };
    const h = buildHistory(input, [], '2027-03-01');
    expect(h.rows.map((r) => [r.month, r.state])).toEqual([
      ['2027-03-01', 'in-progress'],
      ['2027-02-01', 'met'],
      ['2027-01-01', 'not-evaluated'],
      ['2026-12-01', 'met'],
    ]);
    expect(h.streak).toBe(2);
  });

  it('streak stops at the first missed month', () => {
    const input: HistoryInput = {
      months: [monthOf('2026-12-01', ...MISS), monthOf('2027-01-01', ...MET), monthOf('2027-02-01', ...MET)],
    };
    const h = buildHistory(input, [], '2027-03-01');
    expect(h.rows[2].state).toBe('missed');
    expect(h.streak).toBe(2);
  });

  it('streak is 0 when the newest closed month missed', () => {
    const input: HistoryInput = { months: [monthOf('2026-12-01', ...MET), monthOf('2027-01-01', ...MISS)] };
    expect(buildHistory(input, [], '2027-02-01').streak).toBe(0);
  });

  it('excludes months after the current month', () => {
    const input: HistoryInput = {
      months: [monthOf('2027-03-01', ...MET), monthOf('2027-04-01', ...MET)],
    };
    const h = buildHistory(input, [], '2027-03-01');
    expect(h.rows.map((r) => r.month)).toEqual(['2027-03-01']);
    expect(h.totalInvested).toBe(200);
  });

  it('judges each month by its own split', () => {
    const settings = [{ needs: 60, wants: 20, savings: 20, effectiveMonth: '2027-02-01' }];
    // 600/200/200 passes 60/20/20 but fails 50/30/20 (needs over 500).
    const input: HistoryInput = {
      months: [monthOf('2027-01-01', 600, 200, 200), monthOf('2027-02-01', 600, 200, 200)],
    };
    const h = buildHistory(input, settings, '2027-03-01');
    const byMonth = Object.fromEntries(h.rows.map((r) => [r.month, r]));
    expect(byMonth['2027-01-01'].state).toBe('missed');
    expect(byMonth['2027-01-01'].pcts).toEqual(DEFAULT_PCTS);
    expect(byMonth['2027-02-01'].state).toBe('met');
    expect(byMonth['2027-02-01'].pcts).toEqual({ needs: 60, wants: 20, savings: 20 });
    expect(byMonth['2027-02-01'].actualPct).toEqual({ needs: 60, wants: 20, savings: 20 });
  });

  it('gives null actualPct but still the split for not-evaluated rows', () => {
    const h = buildHistory({ months: [monthOf('2027-01-01', 0, 0, 0, 0)] }, [], '2027-02-01');
    expect(h.rows[0]).toMatchObject({ state: 'not-evaluated', actualPct: null, pcts: DEFAULT_PCTS });
  });

  it('totalInvested sums Savings items across months, current included; moved categories drop out', () => {
    const moved = cat('needs', [item({ baseActual: 999, goalId: 1 })], 9); // was savings, now needs
    const input: HistoryInput = {
      months: [monthOf('2027-01-01', ...MET, 1000, [moved]), monthOf('2027-02-01', 500, 300, 150)],
    };
    const h = buildHistory(input, [], '2027-02-01');
    expect(h.totalInvested).toBe(350);
  });
});

describe('goalProgress', () => {
  it('sums baseActual of the goal items in Savings categories only', () => {
    const input: HistoryInput = {
      months: [
        {
          month: '2027-01-01',
          income: inc(1000),
          categories: [
            cat('savings', [item({ baseActual: 100, goalId: 1 }), item({ baseActual: 50, goalId: 2 })], 1),
            cat('needs', [item({ baseActual: 999, goalId: 1 })], 2),
          ],
        },
        {
          month: '2027-02-01',
          income: inc(1000),
          categories: [cat('savings', [item({ baseActual: 25, goalId: 1 })], 1)],
        },
      ],
    };
    expect(goalProgress(input, 1)).toBe(125);
    expect(goalProgress(input, 2)).toBe(50);
    expect(goalProgress(input, 3)).toBe(0);
  });
});
